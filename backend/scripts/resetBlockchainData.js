// Clears all blockchain records from MongoDB.
// Use this after restarting the Hardhat node: a restarted node starts with an
// EMPTY blockchain, so the saved contract addresses no longer exist.
//
//   npm run reset-chain-data
//
// Properties, users, images and verifications are NOT deleted. Properties go
// back to "not tokenized" so the admin can tokenize them again.
require("dotenv").config();
const mongoose = require("mongoose");
const Property = require("../models/Property");
const User = require("../models/User");
const SmartContract = require("../models/SmartContract");
const TokenMint = require("../models/TokenMint");

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const [contracts, mints] = await Promise.all([SmartContract.deleteMany({}), TokenMint.deleteMany({})]);

  const props = await Property.updateMany(
    {},
    {
      $set: { tokenContractAddress: null, tokenizationStatus: "not_tokenized", tokenizationError: "" },
      $unset: { smartContract: "", tokenizedAt: "", tokenizationStartedAt: "" },
    }
  );

  const users = await User.updateMany({ role: "user" }, { $set: { chainEligible: false, chainSyncError: "" } });

  console.log(`Removed ${contracts.deletedCount} contract records and ${mints.deletedCount} mint records.`);
  console.log(`Reset ${props.modifiedCount} properties to "not tokenized".`);
  console.log(`Reset on-chain status of ${users.modifiedCount} users.`);
  console.log("Next: deploy the contracts again, restart the backend, then click");
  console.log("\"Sync verified wallets\" in the Admin Console and tokenize your properties.");

  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error("Reset failed:", err.message);
  await mongoose.disconnect();
  process.exit(1);
});
