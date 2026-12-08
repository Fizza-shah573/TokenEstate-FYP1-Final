const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { ethers } = require("ethers");
const User = require("../models/User");
const { hashPassword, comparePassword } = require("../utils/password");
const { validateEmail, validateName, validatePassword, ACCOUNT_TYPES } = require("../utils/validators");
const {
  OTP_MAX_ATTEMPTS,
  OTP_MINUTES,
  maskEmail,
  createOtpToken,
  readOtpToken,
  issueOtp,
  checkOtp,
  secondsUntilResend,
} = require("../utils/otp");

// Full login token (only given out after the email code is verified)
const generateToken = (id, role) => jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: "7d" });

const walletLoginMessage = (nonce) => `Sign this message to log in to TokenEstate.\n\nNonce: ${nonce}`;

// Sends the email code and returns what the frontend needs for the code screen
const startTwoFactor = async (user, res) => {
  try {
    await issueOtp(user);
  } catch (err) {
    console.error("OTP email failed:", err.message);
    return res.status(502).json({
      message: "We couldn't send the verification email. Please try again in a moment.",
    });
  }
  return res.json({
    otpRequired: true,
    otpToken: createOtpToken(user._id),
    email: maskEmail(user.email),
    expiresInMinutes: OTP_MINUTES,
  });
};

// ─── SIGN UP (users only; the single admin is created by script) ─────────

// POST /api/auth/register
const register = async (req, res) => {
  try {
    const { name, email, password, accountType } = req.body;

    if (!name || !email || !password || !accountType) {
      return res.status(400).json({ message: "All fields are required: name, email, password and account type." });
    }

    const nameError = validateName(name);
    if (nameError) return res.status(400).json({ message: nameError, field: "name" });

    const emailError = validateEmail(email);
    if (emailError) return res.status(400).json({ message: emailError, field: "email" });

    const passwordErrors = validatePassword(password);
    if (passwordErrors.length > 0) {
      return res.status(400).json({ message: passwordErrors[0], errors: passwordErrors, field: "password" });
    }

    if (!ACCOUNT_TYPES.includes(accountType)) {
      return res.status(400).json({ message: "Please choose an account type: Investor or Property Owner.", field: "accountType" });
    }

    const existing = await User.findOne({ email: email.trim().toLowerCase() });
    if (existing) {
      return res.status(409).json({
        message: "This email is already registered. Please log in or use a different email.",
        field: "email",
      });
    }

    await User.create({
      role: "user",
      accountType,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password: await hashPassword(password),
      verificationStatus: "pending",
    });

    // No token here: the user is sent to the login page after signing up
    res.status(201).json({
      message: "Account created. Please log in. The admin will verify your account before you can invest or list properties.",
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "This email is already registered. Please log in or use a different email.", field: "email" });
    }
    console.error("Register error:", error);
    res.status(500).json({ message: "Something went wrong. Please try again later." });
  }
};

// ─── LOGIN STEP 1: email + password (admin and users) ─────────────────────

// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Please enter both email and password." });
    }

    const emailError = validateEmail(email);
    if (emailError) return res.status(400).json({ message: emailError, field: "email" });

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      return res.status(401).json({
        message: "No account found with this email. Please check your email or sign up.",
        field: "email",
      });
    }

    const isMatch = await comparePassword(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Incorrect password. Please try again.", field: "password" });
    }

    return startTwoFactor(user, res);
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Something went wrong. Please try again later." });
  }
};

// ─── LOGIN STEP 1 (alternative): linked MetaMask wallet ───────────────────

// POST /api/auth/wallet/nonce
const getWalletLoginNonce = async (req, res) => {
  try {
    const { walletAddress } = req.body;
    if (!walletAddress) {
      return res.status(400).json({ message: "Wallet address is required. Please connect your MetaMask wallet." });
    }
    if (!ethers.isAddress(walletAddress)) {
      return res.status(400).json({ message: "Invalid wallet address format. Please make sure MetaMask is connected properly." });
    }

    const user = await User.findOne({ walletAddress: walletAddress.toLowerCase() });
    if (!user) {
      return res.status(404).json({
        message: "This wallet is not linked to any TokenEstate account. Log in with your email and password, then link your wallet from your profile.",
      });
    }

    user.walletNonce = crypto.randomBytes(16).toString("hex");
    await user.save();

    res.json({ message: walletLoginMessage(user.walletNonce) });
  } catch (error) {
    console.error("Wallet nonce error:", error);
    res.status(500).json({ message: "Failed to start wallet login. Please try again." });
  }
};

// POST /api/auth/wallet/login
const walletLogin = async (req, res) => {
  try {
    const { walletAddress, signature } = req.body;
    if (!walletAddress || !signature) {
      return res.status(400).json({ message: "Wallet address and signature are required." });
    }

    const user = await User.findOne({ walletAddress: String(walletAddress).toLowerCase() });
    if (!user || !user.walletNonce) {
      return res.status(400).json({ message: "Login request expired. Please connect your wallet again." });
    }

    let recovered;
    try {
      recovered = ethers.verifyMessage(walletLoginMessage(user.walletNonce), signature);
    } catch {
      return res.status(401).json({ message: "Invalid signature. Please try again." });
    }
    if (recovered.toLowerCase() !== user.walletAddress) {
      return res.status(401).json({ message: "Signature does not match this wallet. Please try again." });
    }

    user.walletNonce = undefined; // one-time use
    // Wallet proves one factor; the email code is the second
    return startTwoFactor(user, res);
  } catch (error) {
    console.error("Wallet login error:", error);
    res.status(500).json({ message: "Wallet login failed. Please try again." });
  }
};

// ─── LOGIN STEP 2: email code ─────────────────────────────────────────────

const userFromOtpToken = async (otpToken) => {
  if (!otpToken) return { error: "Your login session is missing. Please log in again." };
  let decoded;
  try {
    decoded = readOtpToken(otpToken);
  } catch {
    return { error: "Your login session has expired. Please log in again." };
  }
  const user = await User.findById(decoded.id);
  if (!user) return { error: "Account not found. Please log in again." };
  return { user };
};

// POST /api/auth/verify-otp
const verifyOtp = async (req, res) => {
  try {
    const { otpToken, code } = req.body;

    if (!code || !/^\d{6}$/.test(String(code).trim())) {
      return res.status(400).json({ message: "Please enter the 6-digit code from your email." });
    }

    const { user, error } = await userFromOtpToken(otpToken);
    if (error) return res.status(401).json({ message: error, restart: true });

    const result = checkOtp(user, code);
    if (result === "WRONG") {
      user.otp.attempts = (user.otp.attempts || 0) + 1;
      await user.save();
      const left = OTP_MAX_ATTEMPTS - user.otp.attempts;
      if (left <= 0) {
        user.otp = undefined;
        await user.save();
        return res.status(401).json({ message: "Too many wrong codes. Please log in again.", restart: true });
      }
      return res.status(401).json({
        message: `Incorrect code. You have ${left} attempt${left === 1 ? "" : "s"} left.`,
        attemptsLeft: left,
      });
    }
    if (result) {
      return res.status(401).json({ message: result, restart: /log in again/i.test(result) });
    }

    user.otp = undefined; // code can't be reused
    await user.save();

    res.json({ user: user.toSafeJSON(), token: generateToken(user._id, user.role) });
  } catch (error) {
    console.error("Verify OTP error:", error);
    res.status(500).json({ message: "Could not verify the code. Please try again." });
  }
};

// POST /api/auth/resend-otp
const resendOtp = async (req, res) => {
  try {
    const { user, error } = await userFromOtpToken(req.body.otpToken);
    if (error) return res.status(401).json({ message: error, restart: true });

    const wait = secondsUntilResend(user);
    if (wait > 0) {
      return res.status(429).json({ message: `Please wait ${wait} seconds before requesting a new code.`, retryAfter: wait });
    }

    return startTwoFactor(user, res);
  } catch (error) {
    console.error("Resend OTP error:", error);
    res.status(500).json({ message: "Could not send a new code. Please try again." });
  }
};

// GET /api/auth/me
const getMe = async (req, res) => {
  res.json(req.user.toSafeJSON());
};

module.exports = {
  register,
  login,
  getWalletLoginNonce,
  walletLogin,
  verifyOtp,
  resendOtp,
  getMe,
};
