// FYP-1 Final: smart contract deployment, fractional issuance and on-chain reads
const mongoose = require("mongoose");
const { ethers } = require("ethers");
const Property = require("../models/Property");
const User = require("../models/User");
const SmartContract = require("../models/SmartContract");
const TokenMint = require("../models/TokenMint");
const chain = require("../utils/blockchain");
const { syncUserEligibility, shouldBeEligible } = require("../utils/chainSync");

const badId = (id) => !mongoose.Types.ObjectId.isValid(id);
const SYMBOL_REGEX = /^[A-Z][A-Z0-9]{1,7}$/;
const STALE_DEPLOY_MS = 10 * 60 * 1000; // a "deploying" lock older than this can be retried

// "Downtown Office Tower" -> "DOT"
const suggestSymbol = (name) => {
  const letters = String(name || "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("");
  const base = letters.length >= 2 ? letters : String(name || "PROP").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const symbol = base.replace(/^[0-9]+/, "").slice(0, 6);
  return symbol.length >= 2 ? symbol : "PROP";
};

const sharesForSaleOf = (p) => (p.sharesForSale > 0 ? Math.min(p.sharesForSale, p.totalShares) : p.totalShares);

// Same rule as GET /api/properties/:id: unapproved listings are only for the admin and their owner
const canView = (user, property) => {
  if (!["pending", "rejected"].includes(property.verificationStatus)) return true;
  if (user?.role === "admin") return true;
  return user?.role === "user" && String(property.registeredBy?._id || property.registeredBy) === String(user._id);
};

// ─── GET /api/blockchain/status (public) ─────────────────────
const getChainStatus = async (req, res) => {
  const status = await chain.getStatus();
  // Only the admin needs the platform wallet's balance
  if (req.user?.role !== "admin") delete status.platformBalanceEth;
  res.json(status);
};

// ─── GET /api/admin/properties/:id/tokenize-preview (admin) ──
// Values the admin sees in the "Tokenize" dialog before deploying
const getTokenizePreview = async (req, res) => {
  try {
    if (badId(req.params.id)) return res.status(400).json({ message: "Invalid property ID." });
    const property = await Property.findById(req.params.id).populate(
      "registeredBy",
      "name email role walletAddress verificationStatus"
    );
    if (!property) return res.status(404).json({ message: "Property not found." });

    const forSale = sharesForSaleOf(property);
    const retained = property.totalShares - forSale;
    const ownerIsUser = property.registeredBy?.role === "user";
    const ownerWallet = ownerIsUser ? property.registeredBy.walletAddress || null : chain.getPlatformAddress();
    const priceWei = chain.usdToWei(property.pricePerShare);

    const problems = [];
    if (!chain.isEnabled()) problems.push(chain.configProblem());
    if (property.verificationStatus === "pending" || property.verificationStatus === "rejected") {
      problems.push("The property must be approved before it can be tokenized.");
    }
    if (property.tokenizationStatus === "tokenized") problems.push("This property is already tokenized.");
    if (ownerIsUser && retained > 0 && !ownerWallet) {
      problems.push(
        `The owner (${property.registeredBy.name}) keeps ${retained} shares but has not linked a MetaMask wallet yet. Ask them to link one from their profile.`
      );
    }
    if (ownerIsUser && property.registeredBy.verificationStatus !== "verified") {
      problems.push("The property owner's account is not verified.");
    }
    if (priceWei <= 0n) problems.push("Price per share is too small to convert to ETH.");

    res.json({
      tokenName: `${property.name} Shares`.slice(0, 60),
      tokenSymbol: property.tokenSymbol || suggestSymbol(property.name),
      totalShares: property.totalShares,
      sharesForSale: forSale,
      retainedShares: retained,
      pricePerShareUsd: property.pricePerShare,
      pricePerShareEth: priceWei > 0n ? ethers.formatEther(priceWei) : "0",
      ethUsdRate: chain.ethUsdRate(),
      ownerName: ownerIsUser ? property.registeredBy.name : "TokenEstate (platform wallet)",
      ownerWallet,
      network: chain.networkName(),
      problems,
      canTokenize: problems.length === 0,
    });
  } catch (error) {
    console.error("Tokenize preview error:", error);
    res.status(500).json({ message: "Could not prepare tokenization." });
  }
};

// ─── POST /api/admin/properties/:id/tokenize (admin) ─────────
// Body: { tokenSymbol, pricePerShareEth? }
// Deploys the PropertyToken contract = fractional issuance on the blockchain
const tokenizeProperty = async (req, res) => {
  if (badId(req.params.id)) return res.status(400).json({ message: "Invalid property ID." });
  if (!chain.isEnabled()) return res.status(503).json({ message: chain.configProblem() });

  let locked = false;
  try {
    const property = await Property.findById(req.params.id).populate(
      "registeredBy",
      "name email role walletAddress verificationStatus"
    );
    if (!property) return res.status(404).json({ message: "Property not found. It may have been removed." });

    if (property.verificationStatus === "pending" || property.verificationStatus === "rejected") {
      return res.status(400).json({ message: "Approve this property in the Verification Center before tokenizing it." });
    }
    if (property.tokenizationStatus === "tokenized" || property.tokenContractAddress) {
      return res.status(409).json({ message: "This property is already tokenized." });
    }

    // Token symbol
    const tokenSymbol = String(req.body.tokenSymbol || suggestSymbol(property.name)).trim().toUpperCase();
    if (!SYMBOL_REGEX.test(tokenSymbol)) {
      return res.status(400).json({
        message: "Token symbol must be 2 to 8 capital letters or numbers and start with a letter (example: DOT).",
        field: "tokenSymbol",
      });
    }

    // Price per share on-chain (ETH). Defaults to the USD price converted with ETH_USD_RATE.
    let priceWei;
    if (req.body.pricePerShareEth !== undefined && String(req.body.pricePerShareEth).trim() !== "") {
      try {
        priceWei = ethers.parseEther(String(req.body.pricePerShareEth).trim());
      } catch {
        return res.status(400).json({ message: "Price per share in ETH is not a valid number.", field: "pricePerShareEth" });
      }
    } else {
      priceWei = chain.usdToWei(property.pricePerShare);
    }
    if (priceWei <= 0n) {
      return res.status(400).json({ message: "Price per share in ETH must be greater than 0.", field: "pricePerShareEth" });
    }

    // Who keeps the retained shares
    const totalShares = property.totalShares;
    const forSale = sharesForSaleOf(property);
    const retained = totalShares - forSale;
    const ownerUser = property.registeredBy?.role === "user" ? property.registeredBy : null;

    if (ownerUser && ownerUser.verificationStatus !== "verified") {
      return res.status(400).json({ message: "The property owner's account must be verified before tokenizing." });
    }
    const ownerWallet = ownerUser ? ownerUser.walletAddress : chain.getPlatformAddress();
    if (retained > 0 && !ownerWallet) {
      return res.status(400).json({
        message: `${ownerUser.name} keeps ${retained} shares but has not linked a MetaMask wallet. Ask them to link one from their profile first.`,
      });
    }

    // Lock so two clicks cannot deploy two contracts
    const lock = await Property.findOneAndUpdate(
      {
        _id: property._id,
        $or: [
          { tokenizationStatus: { $in: ["not_tokenized", "failed", null] } },
          { tokenizationStatus: { $exists: false } },
          { tokenizationStatus: "deploying", tokenizationStartedAt: { $lt: new Date(Date.now() - STALE_DEPLOY_MS) } },
        ],
      },
      { tokenizationStatus: "deploying", tokenizationError: "", tokenizationStartedAt: new Date() },
      { new: true }
    );
    if (!lock) return res.status(409).json({ message: "This property is already being tokenized. Please wait." });
    locked = true;

    // Deploy (waits for the transaction to be mined)
    const tokenName = `${property.name} Shares`.slice(0, 60);
    const deployed = await chain.deployPropertyToken({
      tokenName,
      tokenSymbol,
      propertyId: String(property._id),
      propertyName: property.name,
      totalShares,
      sharesForSale: forSale,
      priceWei,
      ownerWallet,
    });

    // Save SmartContract + TokenMint records (ERD)
    const contractDoc = await SmartContract.create({
      property: property._id,
      contractAddress: deployed.address,
      tokenName,
      tokenSymbol,
      totalSupply: totalShares,
      sharesForSale: forSale,
      retainedShares: retained,
      pricePerShareWei: priceWei.toString(),
      pricePerShareEth: ethers.formatEther(priceWei),
      pricePerShareUsd: property.pricePerShare,
      ethUsdRate: chain.ethUsdRate(),
      ownerWallet: retained > 0 ? ownerWallet : undefined,
      registryAddress: deployed.registryAddress,
      network: deployed.network,
      chainId: deployed.chainId,
      deployerAddress: deployed.deployer,
      deployTxHash: deployed.txHash,
      blockNumber: deployed.blockNumber,
      gasUsed: deployed.gasUsed,
      deployedBy: req.user._id,
    });

    const mints = await TokenMint.insertMany(
      deployed.mints.map((m) => ({
        contract: contractDoc._id,
        property: property._id,
        mintedBy: req.user._id,
        recipientType: m.to.toLowerCase() === deployed.address.toLowerCase() ? "sale_pool" : "owner",
        recipientAddress: m.to,
        tokensMinted: m.amount,
        txHash: deployed.txHash,
        blockNumber: deployed.blockNumber,
        logIndex: m.logIndex,
      }))
    );

    const updated = await Property.findByIdAndUpdate(
      property._id,
      {
        tokenContractAddress: deployed.address,
        tokenSymbol,
        tokenizationStatus: "tokenized",
        tokenizationError: "",
        tokenizedAt: new Date(),
        smartContract: contractDoc._id,
      },
      { new: true }
    ).populate("registeredBy", "name email role");
    locked = false;

    // Make sure the owner's wallet can transfer its retained shares later
    if (ownerUser && shouldBeEligible(ownerUser)) {
      const fullOwner = await User.findById(ownerUser._id);
      if (fullOwner && !fullOwner.chainEligible) await syncUserEligibility(fullOwner);
    }

    res.status(201).json({
      message: `"${property.name}" is tokenized. ${totalShares} ${tokenSymbol} tokens were issued on ${deployed.network}.`,
      property: updated,
      contract: contractDoc,
      mints,
    });
  } catch (error) {
    const message = chain.friendlyError(error);
    console.error("Tokenize error:", error);
    if (locked) {
      await Property.findByIdAndUpdate(req.params.id, { tokenizationStatus: "failed", tokenizationError: message });
    }    res.status(502).json({ message: `Tokenization failed: ${message}` });
  }
};

// ─── GET /api/properties/:id/onchain (public) ────────────────
// Contract details from the database + live values read from the blockchain
const getPropertyOnChain = async (req, res) => {
  try {
    if (badId(req.params.id)) return res.status(400).json({ message: "Invalid property ID." });
    const property = await Property.findById(req.params.id).select(
      "name verificationStatus registeredBy tokenContractAddress tokenizationStatus tokenizationError"
    );
    if (!property || !canView(req.user, property)) {
      return res.status(404).json({ message: "Property not found." });
    }

    const base = {
      tokenized: property.tokenizationStatus === "tokenized" && Boolean(property.tokenContractAddress),
      tokenizationStatus: property.tokenizationStatus || "not_tokenized",
      tokenizationError: req.user?.role === "admin" ? property.tokenizationError : undefined,
      explorerUrl: chain.explorerUrl(),
      network: chain.networkName(),
      chainId: chain.chainId(),
    };
    if (!base.tokenized) return res.json(base);

    const [contract, mints] = await Promise.all([
      SmartContract.findOne({ property: property._id }),
      TokenMint.find({ property: property._id }).sort({ logIndex: 1 }),
    ]);

    let live = null;
    let liveError = null;
    try {
      const wallets = [contract?.ownerWallet, req.user?.walletAddress];
      live = await chain.readTokenState(property.tokenContractAddress, wallets);
    } catch (err) {
      liveError = chain.friendlyError(err);
    }

    res.json({
      ...base,
      contract,
      mints,
      live,
      liveError,
      yourBalance:
        live && req.user?.walletAddress ? live.balances[req.user.walletAddress.toLowerCase()] || 0 : null,
    });
  } catch (error) {
    console.error("On-chain read error:", error);
    res.status(500).json({ message: "Could not load blockchain data for this property." });
  }
};

// ─── POST /api/admin/users/:id/sync-chain (admin) ────────────
// Retry putting one user's wallet in (or out of) the on-chain registry
const syncUserChain = async (req, res) => {
  try {
    if (badId(req.params.id)) return res.status(400).json({ message: "Invalid user ID." });
    const user = await User.findOne({ _id: req.params.id, role: "user" });
    if (!user) return res.status(404).json({ message: "User not found." });
    if (!user.walletAddress) return res.status(400).json({ message: `${user.name} has not linked a wallet yet.` });

    const result = await syncUserEligibility(user);
    if (!result.ok) return res.status(502).json({ message: result.message, user: user.toSafeJSON() });

    res.json({
      message: result.eligible
        ? `${user.name}'s wallet is eligible on the blockchain.`
        : `${user.name}'s wallet is not eligible on the blockchain.`,
      user: user.toSafeJSON(),
    });
  } catch (error) {
    console.error("Sync user error:", error);
    res.status(500).json({ message: "Could not update the blockchain registry." });
  }
};

// ─── POST /api/admin/chain/sync-users (admin) ────────────────
// Adds every verified user's wallet to the registry in ONE transaction
// (useful after a fresh deployment of the contracts)
const syncAllUsers = async (req, res) => {
  if (!chain.isEnabled()) return res.status(503).json({ message: chain.configProblem() });
  try {
    const users = await User.find({
      role: "user",
      verificationStatus: "verified",
      walletAddress: { $exists: true, $ne: null },
    });

    // Check the real on-chain state so nothing is skipped after a node restart
    const flags = await Promise.all(users.map((u) => chain.isWalletEligible(u.walletAddress)));
    const missing = users.filter((u, i) => !flags[i]);

    const { txHash } = await chain.setManyEligible(
      missing.map((u) => u.walletAddress),
      true
    );

    const now = new Date();
    await User.updateMany(
      { _id: { $in: users.map((u) => u._id) } },
      { chainEligible: true, chainSyncError: "", chainSyncedAt: now }
    );

    res.json({
      message:
        missing.length === 0
          ? "All verified wallets are already eligible on the blockchain."
          : `${missing.length} wallet${missing.length === 1 ? "" : "s"} added to the blockchain registry.`,
      updated: missing.length,
      txHash,
    });
  } catch (error) {
    console.error("Sync all users error:", error);
    res.status(502).json({ message: chain.friendlyError(error) });
  }
};

// ═══════════════════════════════════════════════════════════
// FYP-2 Mid: investor dashboard, history and ownership records
// ═══════════════════════════════════════════════════════════

// Loads every deployed contract once, with its property
const loadContracts = () =>
  SmartContract.find().populate("property", "name location images pricePerShare totalShares propertyType tokenSymbol");

// ─── GET /api/users/me/holdings ──────────────────────────────
// Token balances of the user's linked wallet, read live from every PropertyToken
const getMyHoldings = async (req, res) => {
  try {
    const wallet = req.user.walletAddress;
    const base = {
      walletAddress: wallet || null,
      chainEligible: Boolean(req.user.chainEligible),
      network: chain.networkName(),
      chainId: chain.chainId(),
      explorerUrl: chain.explorerUrl(),
    };
    if (!wallet) return res.json({ ...base, holdings: [], message: "Link a MetaMask wallet to see your token balances." });
    if (!chain.isEnabled()) return res.json({ ...base, holdings: [], liveError: chain.configProblem() });

    const contracts = (await loadContracts()).filter((c) => c.property);
    if (contracts.length === 0) return res.json({ ...base, holdings: [] });

    let balances;
    try {
      balances = await chain.readBalances(contracts.map((c) => c.contractAddress), wallet);
    } catch (err) {
      return res.json({ ...base, holdings: [], liveError: chain.friendlyError(err) });
    }

    const holdings = contracts
      .map((c, i) => ({
        property: c.property,
        contractAddress: c.contractAddress,
        tokenSymbol: c.tokenSymbol,
        balance: balances[i],
        totalShares: c.totalSupply,
        ownershipPercent: Math.round((balances[i] / c.totalSupply) * 10000) / 100,
        valueUsd: balances[i] * (c.pricePerShareUsd || c.property.pricePerShare || 0),
        pricePerShareEth: c.pricePerShareEth,
      }))
      .filter((h) => h.balance > 0);

    res.json({ ...base, holdings });
  } catch (error) {
    console.error("Holdings error:", error);
    res.status(500).json({ message: "Could not load your token holdings." });
  }
};

// ─── GET /api/users/me/transactions ──────────────────────────
// The user's purchase and transfer history, derived from smart contract events
const getMyTransactions = async (req, res) => {
  try {
    const wallet = req.user.walletAddress;
    const base = { walletAddress: wallet || null, explorerUrl: chain.explorerUrl(), network: chain.networkName() };
    if (!wallet) return res.json({ ...base, transactions: [] });
    if (!chain.isEnabled()) return res.json({ ...base, transactions: [], liveError: chain.configProblem() });

    const contracts = (await loadContracts()).filter((c) => c.property);
    const mine = wallet.toLowerCase();
    const transactions = [];

    for (const c of contracts) {
      let events;
      try {
        events = await chain.readTokenEvents(c.contractAddress, c.blockNumber || 0);
      } catch (err) {
        return res.json({ ...base, transactions: [], liveError: chain.friendlyError(err) });
      }

      events.forEach((e) => {
        const to = e.to.toLowerCase();
        const from = e.from.toLowerCase();
        if (to !== mine && from !== mine) return;

        // What this movement means for THIS user
        let type;
        if (e.kind === "purchase" && to === mine) type = "purchase";
        else if (e.kind === "issued" && to === mine) type = "issued";
        else if (to === mine) type = "received";
        else type = "sent";

        transactions.push({
          type,
          property: { _id: c.property._id, name: c.property.name, location: c.property.location },
          contractAddress: c.contractAddress,
          tokenSymbol: c.tokenSymbol,
          amount: e.amount,
          counterparty: to === mine ? e.from : e.to,
          ethPaid: e.ethPaid,
          txHash: e.txHash,
          blockNumber: e.blockNumber,
          at: e.at,
        });
      });
    }

    transactions.sort((a, b) => b.blockNumber - a.blockNumber);

    const totals = {
      purchases: transactions.filter((t) => t.type === "purchase").length,
      received: transactions.filter((t) => t.type === "received").length,
      sent: transactions.filter((t) => t.type === "sent").length,
      investedEth: transactions
        .filter((t) => t.type === "purchase" && t.ethPaid)
        .reduce((sum, t) => sum + Number(t.ethPaid), 0),
    };

    res.json({ ...base, transactions, totals });
  } catch (error) {
    console.error("Transactions error:", error);
    res.status(500).json({ message: "Could not load your transaction history." });
  }
};

// ─── GET /api/properties/:id/holders ─────────────────────────
// Ownership records: who holds this property's tokens right now
const getPropertyHolders = async (req, res) => {
  try {
    if (badId(req.params.id)) return res.status(400).json({ message: "Invalid property ID." });
    const property = await Property.findById(req.params.id).select(
      "name verificationStatus registeredBy tokenContractAddress tokenizationStatus"
    );
    if (!property || !canView(req.user, property)) return res.status(404).json({ message: "Property not found." });

    const base = { tokenized: property.tokenizationStatus === "tokenized", explorerUrl: chain.explorerUrl() };
    if (!base.tokenized || !chain.isEnabled()) {
      return res.json({ ...base, holders: [], ledger: [], liveError: base.tokenized ? chain.configProblem() : null });
    }

    const contract = await SmartContract.findOne({ property: property._id });
    const fromBlock = contract?.blockNumber || 0;

    let holders;
    let ledger;
    try {
      [holders, ledger] = await Promise.all([
        chain.readTokenHolders(property.tokenContractAddress, fromBlock),
        chain.readTokenEvents(property.tokenContractAddress, fromBlock),
      ]);
    } catch (err) {
      return res.json({ ...base, holders: [], ledger: [], liveError: chain.friendlyError(err) });
    }

    // Put a name to the wallets we know.
    // Event args are checksummed (mixed case) but wallets are stored lower-case,
    // so everything is lower-cased before the lookup.
    const addresses = [
      ...new Set(
        [...holders.map((h) => h.wallet), ...ledger.flatMap((e) => [e.from, e.to])]
          .filter(Boolean)
          .map((a) => a.toLowerCase())
      ),
    ];
    const users = await User.find({ walletAddress: { $in: addresses } }).select("name walletAddress accountType");
    const names = {};
    users.forEach((u) => {
      names[u.walletAddress.toLowerCase()] = { name: u.name, accountType: u.accountType };
    });

    const label = (wallet) => {
      const key = (wallet || "").toLowerCase();
      if (key === property.tokenContractAddress.toLowerCase()) return { name: "Sale pool (contract)", kind: "contract" };
      if (key === "0x0000000000000000000000000000000000000000") return { name: "Newly issued", kind: "mint" };
      if (names[key]) return { name: names[key].name, kind: names[key].accountType || "user" };
      return { name: null, kind: "wallet" };
    };

    res.json({
      ...base,
      tokenSymbol: contract?.tokenSymbol || null,
      totalSupply: contract?.totalSupply || null,
      holders: holders.map((h) => ({ ...h, ...label(h.wallet) })),
      ledger: ledger.map((e) => ({ ...e, fromLabel: label(e.from), toLabel: label(e.to) })),
    });
  } catch (error) {
    console.error("Holders error:", error);
    res.status(500).json({ message: "Could not load the ownership records for this property." });
  }
};

// ─── GET /api/blockchain/activity ────────────────────────────
// Marketplace-wide feed of recent on-chain activity, for the Live On-Chain
// Activity panel on the home page.
//
// Public on purpose: the panel's own promise is that "anyone can verify
// ownership on the blockchain", and requiring a login to see it would be a
// strange way to keep that promise.
//
// Everything here comes from contract events. If the chain cannot be reached
// the response is still a 200 with an empty list, because an unreachable node
// is not an error the marketplace should shout about - the panel simply keeps
// showing its empty state.
const getRecentActivity = async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 12, 50);
  const empty = { enabled: chain.isEnabled(), events: [] };

  try {
    if (!chain.isEnabled()) return res.json({ ...empty, reason: chain.configProblem() });

    const contracts = await SmartContract.find()
      .populate("property", "name location pricePerShare")
      .sort({ deployedAt: -1 })
      .limit(10) // the ten most recently tokenized properties is plenty for a feed
      .lean();

    if (!contracts.length) return res.json(empty);

    const events = [];
    for (const c of contracts) {
      if (!c.property) continue;
      try {
        // eslint-disable-next-line no-await-in-loop
        const chainEvents = await chain.readTokenEvents(c.contractAddress);
        chainEvents.filter((e) => e.kind === "purchase").forEach((e) => {
          events.push({
            buyer: e.to,
            propertyId: String(c.property._id),
            propertyName: c.property.name,
            tokenSymbol: c.tokenSymbol,
            tokens: e.amount,
            // The feed shows money in the currency the marketplace advertises
            amount: e.amount * (c.property.pricePerShare || 0),
            ethPaid: e.ethPaid,
            txHash: e.txHash,
            blockNumber: e.blockNumber,
            logIndex: e.logIndex,
            timestamp: e.at,
          });
        });
      } catch {
        // One unreadable contract must not empty the whole feed
      }
    }

    events.sort((a, b) => b.blockNumber - a.blockNumber);
    res.json({ enabled: true, events: events.slice(0, limit), explorerUrl: chain.explorerUrl?.() || null });
  } catch (error) {
    console.error("Recent activity error:", error);
    // Still a 200: the home page should render, just without the feed
    res.json({ ...empty, reason: "The blockchain could not be read." });
  }
};

module.exports = {
  getChainStatus,
  getRecentActivity,
  getTokenizePreview,
  tokenizeProperty,
  getPropertyOnChain,
  syncUserChain,
  syncAllUsers,
  getMyHoldings,
  getMyTransactions,
  getPropertyHolders,
};
