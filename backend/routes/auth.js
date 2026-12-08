const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/auth");
const {
  register,
  login,
  getWalletLoginNonce,
  walletLogin,
  verifyOtp,
  resendOtp,
  getMe,
} = require("../controllers/authController");

// Sign up (investors and property owners). There is no admin sign-up:
// the single admin is created once with "npm run create-admin".
router.post("/register", register);

// Login step 1: email + password, or a wallet already linked to an account
router.post("/login", login);
router.post("/wallet/nonce", getWalletLoginNonce);
router.post("/wallet/login", walletLogin);

// Login step 2: 6-digit email code (2-factor authentication)
router.post("/verify-otp", verifyOtp);
router.post("/resend-otp", resendOtp);

// Current logged-in user
router.get("/me", protect, getMe);

module.exports = router;
