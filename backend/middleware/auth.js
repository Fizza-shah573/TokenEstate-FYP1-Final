const jwt = require("jsonwebtoken");
const User = require("../models/User");

// Reads the logged-in user from the "Authorization: Bearer <token>" header.
// Returns null when there is no valid login token.
const userFromRequest = async (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;

  const decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
  // The temporary 2FA token (purpose: "otp") is never accepted as a login
  if (decoded.purpose) return null;

  return User.findById(decoded.id).select("-password -otp -walletNonce");
};

// Requires a logged-in user
const protect = async (req, res, next) => {
  try {
    const user = await userFromRequest(req);
    if (!user) return res.status(401).json({ message: "Please log in to continue." });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ message: "Your session has expired. Please log in again." });
  }
};

// Attaches the user if logged in, but never blocks (used for public pages)
const optionalAuth = async (req, res, next) => {
  try {
    req.user = (await userFromRequest(req)) || null;
  } catch {
    req.user = null;
  }
  next();
};

const adminOnly = (req, res, next) => {
  if (req.user?.role === "admin") return next();
  return res.status(403).json({ message: "Access denied. Admin only." });
};

const userOnly = (req, res, next) => {
  if (req.user?.role === "user") return next();
  return res.status(403).json({ message: "This action is only for investor and property owner accounts." });
};

module.exports = { protect, optionalAuth, adminOnly, userOnly };
