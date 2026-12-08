const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { sendOtpEmail } = require("./mailer");

const OTP_MINUTES = 10; // code lifetime
const OTP_MAX_ATTEMPTS = 5; // wrong codes allowed before the user must log in again
const RESEND_SECONDS = 60; // wait time between "resend code" requests

const hashCode = (code) => crypto.createHash("sha256").update(String(code)).digest("hex");

const maskEmail = (email) => {
  const [local, domain] = String(email).split("@");
  if (!domain) return email;
  const visible = local.length <= 2 ? local.charAt(0) : local.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(local.length - visible.length, 3))}@${domain}`;
};

// Short-lived token that only proves "password (or wallet) was correct".
// It is NOT a login token: the auth middleware rejects it (purpose: "otp").
const createOtpToken = (userId) =>
  jwt.sign({ id: userId, purpose: "otp" }, process.env.JWT_SECRET, { expiresIn: `${OTP_MINUTES}m` });

const readOtpToken = (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (decoded.purpose !== "otp") throw new Error("Wrong token type");
  return decoded;
};

// Generates a new code, saves its hash on the user and emails it
const issueOtp = async (user) => {
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, "0");
  user.otp = {
    codeHash: hashCode(code),
    expiresAt: new Date(Date.now() + OTP_MINUTES * 60 * 1000),
    attempts: 0,
    lastSentAt: new Date(),
  };
  await user.save();
  await sendOtpEmail({ to: user.email, name: user.name, code, minutes: OTP_MINUTES });
};

// Returns null when the code is right, otherwise an error message
const checkOtp = (user, code) => {
  const otp = user.otp || {};
  if (!otp.codeHash || !otp.expiresAt) return "No active code. Please log in again.";
  if (otp.expiresAt.getTime() < Date.now()) return "This code has expired. Request a new code.";
  if (otp.attempts >= OTP_MAX_ATTEMPTS) return "Too many wrong codes. Please log in again.";

  const given = Buffer.from(hashCode(String(code).trim()));
  const stored = Buffer.from(otp.codeHash);
  if (given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
    return "WRONG";
  }
  return null;
};

const secondsUntilResend = (user) => {
  const last = user.otp?.lastSentAt;
  if (!last) return 0;
  const wait = RESEND_SECONDS - Math.floor((Date.now() - last.getTime()) / 1000);
  return wait > 0 ? wait : 0;
};

module.exports = {
  OTP_MINUTES,
  OTP_MAX_ATTEMPTS,
  RESEND_SECONDS,
  maskEmail,
  createOtpToken,
  readOtpToken,
  issueOtp,
  checkOtp,
  secondsUntilResend,
};
