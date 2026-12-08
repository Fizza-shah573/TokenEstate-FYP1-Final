// ERD entity: TokenMint (tokens issued by a SmartContract, 1:N)
// Each record matches one on-chain Transfer event from address(0).
const mongoose = require("mongoose");

const tokenMintSchema = new mongoose.Schema(
  {
    contract: { type: mongoose.Schema.Types.ObjectId, ref: "SmartContract", required: true },
    property: { type: mongoose.Schema.Types.ObjectId, ref: "Property", required: true },
    mintedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, // the admin who tokenized

    // "owner"     = shares kept by the property owner
    // "sale_pool" = shares held by the contract, waiting for investors
    recipientType: { type: String, enum: ["owner", "sale_pool"], required: true },
    recipientAddress: { type: String, required: true, lowercase: true },
    tokensMinted: { type: Number, required: true, min: 1 },

    txHash: { type: String, required: true },
    blockNumber: { type: Number },
    logIndex: { type: Number },
    status: { type: String, enum: ["confirmed"], default: "confirmed" },
    mintedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

tokenMintSchema.index({ txHash: 1, logIndex: 1 }, { unique: true });

module.exports = mongoose.model("TokenMint", tokenMintSchema);
