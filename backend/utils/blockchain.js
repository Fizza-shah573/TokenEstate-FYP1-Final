// Connection between the backend and the blockchain (Hardhat local node or Sepolia).
//
// Needs:
//   backend/blockchain/contracts.json  -> created by "npm run deploy:local" in /blockchain
//   BLOCKCHAIN_RPC_URL                 -> e.g. http://127.0.0.1:8545
//   PLATFORM_PRIVATE_KEY               -> the SAME account that deployed the registry
//
// If any of these is missing, the rest of the website keeps working and
// blockchain features show a clear "not configured" message.
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const CONTRACTS_FILE = path.join(__dirname, "..", "blockchain", "contracts.json");

const KNOWN_EXPLORERS = {
  1: "https://etherscan.io",
  11155111: "https://sepolia.etherscan.io",
};

const KNOWN_NETWORK_NAMES = {
  31337: "Hardhat Local",
  11155111: "Ethereum Sepolia Testnet",
};

// ─── Deployment file (re-read automatically when it changes) ──

let deploymentCache = { mtimeMs: 0, data: null };

const loadDeployment = () => {
  try {
    if (!fs.existsSync(CONTRACTS_FILE)) return null;
    const { mtimeMs } = fs.statSync(CONTRACTS_FILE);
    if (mtimeMs !== deploymentCache.mtimeMs) {
      deploymentCache = { mtimeMs, data: JSON.parse(fs.readFileSync(CONTRACTS_FILE, "utf8")) };
      provider = null; // network may have changed
      wallet = null;
    }
    return deploymentCache.data;
  } catch (err) {
    console.error("Could not read blockchain/contracts.json:", err.message);
    return null;
  }
};

// Returns a reason string when blockchain features cannot be used, otherwise null
const configProblem = () => {
  const deployment = loadDeployment();
  if (!deployment) {
    return "Smart contracts are not deployed yet. Run \"npm run deploy:local\" in the blockchain folder.";
  }
  if (!deployment.registryAddress || !deployment.PropertyToken?.bytecode) {
    return "backend/blockchain/contracts.json is incomplete. Run the deploy script again.";
  }
  if (!process.env.PLATFORM_PRIVATE_KEY) {
    return "PLATFORM_PRIVATE_KEY is missing in backend/.env.";
  }
  return null;
};

const isEnabled = () => !configProblem();

// ─── Provider and platform wallet ─────────────────────────────

let provider = null;
let wallet = null;

const rpcUrl = () => process.env.BLOCKCHAIN_RPC_URL || "http://127.0.0.1:8545";

const getProvider = () => {
  if (provider) return provider;
  const deployment = loadDeployment();
  // A fixed network stops ethers from retrying forever when the node is offline
  const network = deployment?.chainId ? ethers.Network.from(deployment.chainId) : undefined;
  provider = new ethers.JsonRpcProvider(rpcUrl(), network, network ? { staticNetwork: network } : {});
  return provider;
};

const getWallet = () => {
  if (wallet) return wallet;
  const key = process.env.PLATFORM_PRIVATE_KEY;
  if (!key) return null;
  wallet = new ethers.Wallet(key.startsWith("0x") ? key : `0x${key}`, getProvider());
  return wallet;
};

const getPlatformAddress = () => {
  try {
    return getWallet()?.address || null;
  } catch {
    return null;
  }
};

// ─── One transaction at a time (avoids nonce clashes) ─────────
//
// Each job also has a time limit. Without one, a transaction sent just before
// the blockchain node restarts would never finish, and because the jobs run in
// a queue it would block every later job until the backend was restarted.

const TX_TIMEOUT_MS = Number(process.env.BLOCKCHAIN_TIMEOUT_MS || 60000);

const withTimeout = (promise, ms, label) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`The blockchain did not respond within ${Math.round(ms / 1000)} seconds (${label}).`)),
      ms
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });

let queue = Promise.resolve();
const runExclusive = (fn, label = "blockchain write") => {
  const result = queue.then(
    () => withTimeout(Promise.resolve().then(fn), TX_TIMEOUT_MS, label),
    () => withTimeout(Promise.resolve().then(fn), TX_TIMEOUT_MS, label)
  );
  queue = result.catch(() => {});
  return result;
};

// ─── Helpers ──────────────────────────────────────────────────

const explorerUrl = () => {
  if (process.env.BLOCK_EXPLORER_URL) return process.env.BLOCK_EXPLORER_URL.replace(/\/$/, "");
  const deployment = loadDeployment();
  return KNOWN_EXPLORERS[deployment?.chainId] || null;
};

const networkName = () => {
  const deployment = loadDeployment();
  if (!deployment) return null;
  return KNOWN_NETWORK_NAMES[deployment.chainId] || deployment.network || `Chain ${deployment.chainId}`;
};

const chainId = () => loadDeployment()?.chainId || null;

const ethUsdRate = () => {
  const rate = Number(process.env.ETH_USD_RATE || 3000);
  return Number.isFinite(rate) && rate > 0 ? rate : 3000;
};

// USD price -> wei, using the demo rate from ETH_USD_RATE
const usdToWei = (usd) => {
  const eth = Number(usd) / ethUsdRate();
  if (!Number.isFinite(eth) || eth <= 0) return 0n;
  return ethers.parseEther(eth.toFixed(18));
};

// Turns ethers / RPC errors into messages an admin can act on
const friendlyError = (err) => {
  const code = err?.code || err?.error?.code;
  const text = String(err?.shortMessage || err?.message || "");
  if (code === "ECONNREFUSED" || /ECONNREFUSED|failed to detect network|network is unreachable/i.test(text)) {
    return "Cannot reach the blockchain node. Start it with \"npx hardhat node\" (or check BLOCKCHAIN_RPC_URL).";
  }
  if (code === "INSUFFICIENT_FUNDS" || /insufficient funds/i.test(text)) {
    return "The platform wallet does not have enough test ETH to pay the gas fee.";
  }
  if (code === "CALL_EXCEPTION" && err.reason) return `Smart contract rejected the request: ${err.reason}`;
  if (code === "BAD_DATA" || /could not decode result data/i.test(text)) {
    return "No contract was found at the saved address. If you restarted the Hardhat node, deploy the contracts again.";
  }
  return text || "Blockchain request failed.";
};

const registryContract = (runner) => {
  const deployment = loadDeployment();
  return new ethers.Contract(deployment.registryAddress, deployment.InvestorRegistry.abi, runner);
};

const tokenContract = (address, runner) => {
  const deployment = loadDeployment();
  return new ethers.Contract(address, deployment.PropertyToken.abi, runner);
};

// ─── Status (shown in the admin console) ──────────────────────

const getStatus = async () => {
  const problem = configProblem();
  const deployment = loadDeployment();
  const base = {
    enabled: !problem,
    reason: problem,
    network: networkName(),
    chainId: deployment?.chainId || null,
    registryAddress: deployment?.registryAddress || null,
    platformAddress: getPlatformAddress(),
    explorerUrl: explorerUrl(),
    ethUsdRate: ethUsdRate(),
    nodeReachable: false,
    platformBalanceEth: null,
  };
  if (problem) return base;

  try {
    const p = getProvider();
    const code = await p.getCode(deployment.registryAddress);
    base.nodeReachable = true;
    if (code === "0x") {
      return {
        ...base,
        enabled: false,
        reason: "The registry contract is not on this network. If you restarted the Hardhat node, run the deploy script again.",
      };
    }
    const owner = await registryContract(p).owner();
    if (owner.toLowerCase() !== base.platformAddress?.toLowerCase()) {
      return {
        ...base,
        enabled: false,
        reason: `PLATFORM_PRIVATE_KEY is not the registry owner (${owner}). Use the deployer's private key.`,
      };
    }
    base.platformBalanceEth = ethers.formatEther(await p.getBalance(base.platformAddress));
    return base;
  } catch (err) {
    return { ...base, enabled: false, reason: friendlyError(err) };
  }
};

// ─── Writes (platform wallet pays gas) ────────────────────────

// Deploys one PropertyToken contract = fractional issuance of one property
const deployPropertyToken = ({ tokenName, tokenSymbol, propertyId, propertyName, totalShares, sharesForSale, priceWei, ownerWallet }) =>
  runExclusive(async () => {
    const deployment = loadDeployment();
    const signer = getWallet();
    const factory = new ethers.ContractFactory(deployment.PropertyToken.abi, deployment.PropertyToken.bytecode, signer);

    const contract = await factory.deploy(
      tokenName,
      tokenSymbol,
      propertyId,
      propertyName,
      BigInt(totalShares),
      BigInt(sharesForSale),
      priceWei,
      ownerWallet || ethers.ZeroAddress,
      deployment.registryAddress
    );
    const tx = contract.deploymentTransaction();
    const receipt = await tx.wait();
    const address = await contract.getAddress();

    // Read the mint Transfer events (from address 0) out of the receipt
    const mints = [];
    receipt.logs.forEach((log) => {
      if (log.address.toLowerCase() !== address.toLowerCase()) return;
      let parsed = null;
      try {
        parsed = contract.interface.parseLog(log);
      } catch {
        return;
      }
      if (parsed?.name === "Transfer" && parsed.args.from === ethers.ZeroAddress) {
        mints.push({ to: parsed.args.to, amount: Number(parsed.args.value), logIndex: log.index });
      }
    });

    return {
      address,
      txHash: tx.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
      deployer: signer.address,
      registryAddress: deployment.registryAddress,
      chainId: deployment.chainId,
      network: networkName(),
      mints,
    };
  });

// Marks a wallet as eligible / not eligible in the InvestorRegistry
const setWalletEligibility = (walletAddress, eligible) =>
  runExclusive(async () => {
    const registry = registryContract(getWallet());
    const current = await registry.isEligible(walletAddress);
    if (current === eligible) return { changed: false, txHash: null };
    const tx = await registry.setEligible(walletAddress, eligible);
    await tx.wait();
    return { changed: true, txHash: tx.hash };
  });

const setManyEligible = (walletAddresses, eligible) =>
  runExclusive(async () => {
    if (walletAddresses.length === 0) return { txHash: null };
    const registry = registryContract(getWallet());
    const tx = await registry.setEligibleBatch(walletAddresses, eligible);
    await tx.wait();
    return { txHash: tx.hash };
  });

// ─── Reads (free, no gas) ─────────────────────────────────────

const isWalletEligible = async (walletAddress) => registryContract(getProvider()).isEligible(walletAddress);

// Live data of one property token, plus balances of the given wallets
const readTokenState = async (address, wallets = []) => {
  const token = tokenContract(address, getProvider());
  const unique = [...new Set(wallets.filter(Boolean).map((w) => w.toLowerCase()))];

  const [info, name, symbol, totalSupply, contractEth, balances] = await Promise.all([
    token.getPropertyInfo(),
    token.name(),
    token.symbol(),
    token.totalSupply(),
    getProvider().getBalance(address),
    Promise.all(unique.map((w) => token.balanceOf(w))),
  ]);

  const balanceMap = {};
  unique.forEach((w, i) => {
    balanceMap[w] = Number(balances[i]);
  });

  return {
    name,
    symbol,
    totalSupply: Number(totalSupply),
    totalShares: Number(info._totalShares),
    sharesForSale: Number(info._sharesForSale),
    sharesSold: Number(info._sharesSold),
    availableShares: Number(info._availableShares),
    pricePerShareWei: info._pricePerShareWei.toString(),
    pricePerShareEth: ethers.formatEther(info._pricePerShareWei),
    propertyOwner: info._propertyOwner,
    paused: info._paused,
    contractBalanceEth: ethers.formatEther(contractEth),
    balances: balanceMap,
  };
};

// ─── Contract events (FYP-2 Mid: history & ownership records) ─

const ZERO = "0x0000000000000000000000000000000000000000";

// FYP-2 Final (performance tuning): reading every event of a contract is the
// slowest thing the API does, and the property page and the portfolio both ask
// for it. Results are cached against the current block number, so while no new
// block has been mined the answer is reused instead of re-scanning the chain.
// A new block makes the cache miss, so the data is never stale.
const eventCache = new Map();

const cached = async (key, blockNumber, produce) => {
  const hit = eventCache.get(key);
  if (hit && hit.blockNumber === blockNumber) return hit.value;
  const value = await produce();
  eventCache.set(key, { blockNumber, value });
  if (eventCache.size > 200) eventCache.delete(eventCache.keys().next().value);
  return value;
};

const clearEventCache = () => eventCache.clear();

// Every token movement of one property, read from the blockchain itself.
// kind: "issued"   = minted at tokenization (from the zero address)
//       "purchase" = bought out of the contract's sale pool
//       "transfer" = sent from one investor wallet to another
const readTokenEvents = async (address, fromBlock = 0) => {
  const provider = getProvider();
  const head = await provider.getBlockNumber();
  return cached(`events:${address.toLowerCase()}`, head, () => loadTokenEvents(address, fromBlock));
};

const loadTokenEvents = async (address, fromBlock = 0) => {
  const provider = getProvider();
  const token = tokenContract(address, provider);
  const lower = address.toLowerCase();

  const [transfers, purchases] = await Promise.all([
    token.queryFilter(token.filters.Transfer(), fromBlock),
    token.queryFilter(token.filters.SharesPurchased(), fromBlock),
  ]);

  // SharesPurchased carries the ETH paid; match it to the Transfer in the same transaction
  const paidByTx = {};
  purchases.forEach((e) => {
    paidByTx[e.transactionHash] = e.args.totalPaid;
  });

  // One lookup per block, not per event
  const blockNumbers = [...new Set(transfers.map((e) => e.blockNumber))];
  const timestamps = {};
  await Promise.all(
    blockNumbers.map(async (n) => {
      const block = await provider.getBlock(n);
      if (block) timestamps[n] = block.timestamp;
    })
  );

  return transfers
    .map((e) => {
      const from = e.args.from;
      const to = e.args.to;
      const kind = from === ZERO ? "issued" : from.toLowerCase() === lower ? "purchase" : "transfer";
      const paid = paidByTx[e.transactionHash];
      return {
        kind,
        from,
        to,
        amount: Number(e.args.value),
        txHash: e.transactionHash,
        blockNumber: e.blockNumber,
        logIndex: e.index,
        at: timestamps[e.blockNumber] ? new Date(timestamps[e.blockNumber] * 1000) : null,
        ethPaid: kind === "purchase" && paid !== undefined ? ethers.formatEther(paid) : null,
      };
    })
    .sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex);
};

// Current holders of a property: every wallet that ever received tokens, with its live balance
const readTokenHolders = async (address, fromBlock = 0) => {
  const provider = getProvider();
  const head = await provider.getBlockNumber();
  return cached(`holders:${address.toLowerCase()}`, head, () => loadTokenHolders(address, fromBlock));
};

const loadTokenHolders = async (address, fromBlock = 0) => {
  const provider = getProvider();
  const token = tokenContract(address, provider);
  const transfers = await token.queryFilter(token.filters.Transfer(), fromBlock);

  const wallets = new Set();
  transfers.forEach((e) => {
    if (e.args.to !== ZERO) wallets.add(e.args.to.toLowerCase());
    if (e.args.from !== ZERO) wallets.add(e.args.from.toLowerCase());
  });

  const list = [...wallets];
  const [balances, totalSupply] = await Promise.all([
    Promise.all(list.map((w) => token.balanceOf(w))),
    token.totalSupply(),
  ]);

  const total = Number(totalSupply);
  return list
    .map((wallet, i) => ({
      wallet,
      balance: Number(balances[i]),
      percent: total ? Math.round((Number(balances[i]) / total) * 10000) / 100 : 0,
      isSalePool: wallet === address.toLowerCase(),
    }))
    .filter((h) => h.balance > 0)
    .sort((a, b) => b.balance - a.balance);
};

// Balance of one wallet in many property tokens
const readBalances = async (tokenAddresses, walletAddress) => {
  const p = getProvider();
  const balances = await Promise.all(tokenAddresses.map((a) => tokenContract(a, p).balanceOf(walletAddress)));
  return balances.map((b) => Number(b));
};

module.exports = {
  isEnabled,
  configProblem,
  getStatus,
  getPlatformAddress,
  explorerUrl,
  networkName,
  chainId,
  ethUsdRate,
  usdToWei,
  friendlyError,
  deployPropertyToken,
  setWalletEligibility,
  setManyEligible,
  isWalletEligible,
  readTokenState,
  readBalances,
  readTokenEvents,
  readTokenHolders,
  clearEventCache,
};
