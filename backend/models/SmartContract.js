// ERD entity: SmartContract (one ERC-20 PropertyToken contract per property, 1:1)
const mongoose = require("mongoose");

const smartContractSchema = new mongoose.Schema(
  {
    property: { type: mongoose.Schema.Types.ObjectId, ref: "Property", required: true, unique: true },
    contractAddress: { type: String, required: true, lowercase: true, unique: true },
    contractType: { type: String, default: "ERC-20" },

    tokenName: { type: String, required: true },
    tokenSymbol: { type: String, required: true },
    decimals: { type: Number, default: 0 }, // 1 token = 1 share
    totalSupply: { type: Number, required: true }, // = property.totalShares
    sharesForSale: { type: Number, required: true },
    retainedShares: { type: Number, required: true },

    // Fixed purchase price on-chain (wei stored as a string: too big for a Number)
    pricePerShareWei: { type: String, required: true },
    pricePerShareEth: { type: String, required: true },
    pricePerShareUsd: { type: Number, required: true },
    ethUsdRate: { type: Number }, // demo conversion rate used at deployment

    ownerWallet: { type: String, lowercase: true }, // receives the retained shares
    registryAddress: { type: String, lowercase: true },

    network: { type: String },
    chainId: { type: Number },
    deployerAddress: { type: String, lowercase: true },
    deployTxHash: { type: String, required: true },
    blockNumber: { type: Number },
    gasUsed: { type: String },

    status: { type: String, enum: ["deployed"], default: "deployed" },
    deployedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    deployedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("SmartContract", smartContractSchema);
