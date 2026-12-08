// Creates the ONE TokenEstate administrator.
// Usage: fill ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD in backend/.env, then run:
//   npm run create-admin
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const User = require("../models/User");
const { hashPassword } = require("../utils/password");
const { validateEmail, validateName, validatePassword } = require("../utils/validators");

const fail = (msg) => {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
};

(async () => {
  const name = (process.env.ADMIN_NAME || "").trim();
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";

  if (!name || !email || !password) {
    fail("Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env first.");
  }
  const nameErr = validateName(name);
  if (nameErr) fail(`ADMIN_NAME: ${nameErr}`);
  const emailErr = validateEmail(email);
  if (emailErr) fail(`ADMIN_EMAIL: ${emailErr}`);
  const pwErrors = validatePassword(password);
  if (pwErrors.length) fail(`ADMIN_PASSWORD: ${pwErrors.join(" ")}`);

  await mongoose.connect(process.env.MONGO_URI);
  await User.syncIndexes(); // makes sure the "only one admin" rule exists in the database

  const existingAdmin = await User.findOne({ role: "admin" });
  if (existingAdmin) {
    await mongoose.disconnect();
    fail(`An admin already exists (${existingAdmin.email}). TokenEstate allows only one admin.`);
  }
  if (await User.exists({ email })) {
    await mongoose.disconnect();
    fail(`${email} is already used by a user account. Choose a different ADMIN_EMAIL.`);
  }

  await User.create({
    role: "admin",
    name,
    email,
    password: await hashPassword(password),
    verificationStatus: "verified",
  });

  console.log(`\n✓ Admin created: ${name} <${email}>`);
  console.log("  You can now log in at /login. Remove ADMIN_PASSWORD from .env if you like.\n");
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
