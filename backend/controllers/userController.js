const crypto = require("crypto");
const { ethers } = require("ethers");
const User = require("../models/User");
const { ACCOUNT_TYPES } = require("../utils/validators");
const { syncUserEligibility, revokeWallet, chainNote } = require("../utils/chainSync");

const walletLinkMessage = (nonce, email) =>
  `Link this wallet to your TokenEstate account (${email}).\n\nNonce: ${nonce}`;

// PATCH /api/users/me/account-type  { accountType: "investor" | "owner" }
const switchAccountType = async (req, res) => {
  try {
    const { accountType } = req.body;
    if (!ACCOUNT_TYPES.includes(accountType)) {
      return res.status(400).json({ message: "Account type must be Investor or Property Owner." });
    }
    if (req.user.accountType === accountType) {
      return res.status(400).json({
        message: `You are already ${accountType === "owner" ? "a Property Owner" : "an Investor"}.`,
      });
    }

    const user = await User.findById(req.user._id);
    user.accountType = accountType;
    await user.save();

    res.json({
      message: `Your account is now ${accountType === "owner" ? "a Property Owner" : "an Investor"} account.`,
      user: user.toSafeJSON(),
    });
  } catch (error) {
    console.error("Switch account type error:", error);
    res.status(500).json({ message: "Could not change your account type. Please try again." });
  }
};

// POST /api/users/me/wallet/nonce  -> message for MetaMask to sign
const getWalletLinkNonce = async (req, res) => {
  try {
    if (req.user.walletAddress) {
      return res.status(400).json({ message: "A wallet is already linked. Unlink it first to link a different one." });
    }
    const user = await User.findById(req.user._id);
    user.walletNonce = crypto.randomBytes(16).toString("hex");
    await user.save();
    res.json({ message: walletLinkMessage(user.walletNonce, user.email) });
  } catch (error) {
    console.error("Wallet link nonce error:", error);
    res.status(500).json({ message: "Could not start wallet linking. Please try again." });
  }
};

// POST /api/users/me/wallet  { walletAddress, signature }
const linkWallet = async (req, res) => {
  try {
    const { walletAddress, signature } = req.body;
    if (!walletAddress || !signature) {
      return res.status(400).json({ message: "Wallet address and signature are required." });
    }
    if (!ethers.isAddress(walletAddress)) {
      return res.status(400).json({ message: "Invalid wallet address format." });
    }

    const user = await User.findById(req.user._id);
    if (user.walletAddress) {
      return res.status(400).json({ message: "A wallet is already linked. Unlink it first to link a different one." });
    }
    if (!user.walletNonce) {
      return res.status(400).json({ message: "Linking request expired. Please try again." });
    }

    let recovered;
    try {
      recovered = ethers.verifyMessage(walletLinkMessage(user.walletNonce, user.email), signature);
    } catch {
      return res.status(401).json({ message: "Invalid signature. Please try again." });
    }
    if (recovered.toLowerCase() !== walletAddress.toLowerCase()) {
      return res.status(401).json({ message: "Signature does not match this wallet. Please try again." });
    }

    const address = walletAddress.toLowerCase();
    const taken = await User.findOne({ walletAddress: address, _id: { $ne: user._id } });
    if (taken) {
      return res.status(409).json({ message: "This wallet is already linked to another TokenEstate account." });
    }

    user.walletAddress = address;
    user.walletNonce = undefined;
    await user.save();

    // FYP-1 Final: a verified user's new wallet becomes eligible on-chain
    const chainResult = user.verificationStatus === "verified" ? await syncUserEligibility(user) : null;

    res.json({
      message: "Wallet linked to your account." + chainNote(chainResult),
      user: user.toSafeJSON(),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "This wallet is already linked to another TokenEstate account." });
    }
    console.error("Link wallet error:", error);
    res.status(500).json({ message: "Could not link the wallet. Please try again." });
  }
};

// DELETE /api/users/me/wallet
const unlinkWallet = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user.walletAddress) {
      return res.status(400).json({ message: "No wallet is linked to your account." });
    }
    // FYP-1 Final: the old wallet is removed from the on-chain registry first
    const chainResult = user.chainEligible ? await revokeWallet(user.walletAddress) : null;

    user.walletAddress = undefined; // removed completely so the unique index ignores it
    user.walletNonce = undefined;
    user.chainEligible = false;
    user.chainSyncError = "";
    await user.save();
    res.json({ message: "Wallet unlinked from your account." + chainNote(chainResult), user: user.toSafeJSON() });
  } catch (error) {
    console.error("Unlink wallet error:", error);
    res.status(500).json({ message: "Could not unlink the wallet. Please try again." });
  }
};

module.exports = { switchAccountType, getWalletLinkNonce, linkWallet, unlinkWallet };
