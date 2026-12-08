// Keeps the on-chain InvestorRegistry in step with the admin's decisions.
// Rule: a wallet is eligible on-chain only if its user is VERIFIED by the admin.
const chain = require("./blockchain");

const shouldBeEligible = (user) =>
  user.role === "user" && user.verificationStatus === "verified" && Boolean(user.walletAddress);

// Updates the user's linked wallet on-chain and saves the result on the user.
// Never throws: returns { ok, skipped, message } so the main action still succeeds.
const syncUserEligibility = async (user) => {
  if (!user.walletAddress) {
    if (user.chainEligible) {
      user.chainEligible = false;
      await user.save();
    }
    return { ok: true, skipped: true };
  }
  if (!chain.isEnabled()) {
    return { ok: false, skipped: true, message: chain.configProblem() };
  }

  const eligible = shouldBeEligible(user);
  try {
    const result = await chain.setWalletEligibility(user.walletAddress, eligible);
    user.chainEligible = eligible;
    user.chainSyncError = "";
    user.chainSyncedAt = new Date();
    await user.save();
    return { ok: true, eligible, txHash: result.txHash };
  } catch (err) {
    const message = chain.friendlyError(err);
    console.error("Registry sync failed:", message);
    user.chainSyncError = message;
    await user.save();
    return { ok: false, message };
  }
};

// Removes a wallet from the registry (used before unlinking it)
const revokeWallet = async (walletAddress) => {
  if (!walletAddress || !chain.isEnabled()) return { ok: true, skipped: true };
  try {
    const result = await chain.setWalletEligibility(walletAddress, false);
    return { ok: true, txHash: result.txHash };
  } catch (err) {
    const message = chain.friendlyError(err);
    console.error("Registry revoke failed:", message);
    return { ok: false, message };
  }
};

// Short note added to API messages when the blockchain step did not work
const chainNote = (result) =>
  result && !result.ok && result.message ? ` Blockchain registry was not updated: ${result.message}` : "";

module.exports = { shouldBeEligible, syncUserEligibility, revokeWallet, chainNote };
