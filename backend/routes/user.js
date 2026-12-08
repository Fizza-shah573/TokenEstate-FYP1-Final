const express = require("express");
const router = express.Router();
const { protect, userOnly } = require("../middleware/auth");
const {
  switchAccountType,
  getWalletLinkNonce,
  linkWallet,
  unlinkWallet,
} = require("../controllers/userController");
const {
  getMyHoldings,
  getMyTransactions,
} = require("../controllers/blockchainController");

// All routes: logged-in investor / property owner
router.use(protect, userOnly);

router.patch("/me/account-type", switchAccountType);

router.post("/me/wallet/nonce", getWalletLinkNonce);
router.post("/me/wallet", linkWallet);
router.delete("/me/wallet", unlinkWallet);

// FYP-1 Final: investor dashboard, holdings and history
router.get("/me/holdings", getMyHoldings);
router.get("/me/transactions", getMyTransactions);

module.exports = router;
