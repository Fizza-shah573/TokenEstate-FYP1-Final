const crypto = require("crypto");
const bcrypt = require("bcryptjs");

// bcrypt only reads the first 72 bytes of its input. Pre-hashing with SHA-256
// turns a password of ANY length into a fixed 44-character string, so every
// character of a long password still counts.
const prehash = (password) => crypto.createHash("sha256").update(password, "utf8").digest("base64");

const hashPassword = async (password) => bcrypt.hash(prehash(password), 10);

const comparePassword = async (password, hash) => {
  if (!password || !hash) return false;
  return bcrypt.compare(prehash(password), hash);
};

module.exports = { hashPassword, comparePassword };
