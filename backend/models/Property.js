const mongoose = require("mongoose");

const propertySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
    },
    images: {
      type: [String], // Array of image file paths
      default: [],
    },
    pricePerShare: {
      type: Number,
      required: true,
      min: 0,
    },
    totalShares: {
      type: Number,
      required: true,
      min: 1,
    },
    // How many of the total shares are offered to investors.
    // The rest (totalShares - sharesForSale) stay with the property owner.
    sharesForSale: {
      type: Number,
      min: 1,
    },
    // Shares that have been sold/issued (will be used in FYP-1 Final with smart contract)
    issuedShares: {
      type: Number,
      default: 0,
      min: 0,
    },
    location: {
      type: String,
      required: true,
    },
    propertyType: {
      type: String,
      enum: ["residential", "commercial", "industrial", "land"],
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "inactive", "sold_out"],
      default: "active",
    },
    // ── Tokenization (FYP-1 Final) ──
    // Set when the admin deploys this property's ERC-20 PropertyToken contract
    tokenContractAddress: {
      type: String,
      default: null,
    },
    tokenSymbol: { type: String, default: null },
    tokenizationStatus: {
      type: String,
      enum: ["not_tokenized", "deploying", "tokenized", "failed"],
      default: "not_tokenized",
    },
    tokenizationError: { type: String, default: "" },
    tokenizationStartedAt: { type: Date },
    tokenizedAt: { type: Date },
    smartContract: { type: mongoose.Schema.Types.ObjectId, ref: "SmartContract" },
    // Who registered the property: the admin, or a verified property owner
    // A live listing cannot be edited behind the marketplace's back. When the
    // owner of an approved property submits changes, they are held here until
    // the administrator has seen exactly what is being changed and approved it.
    // Absent (null) means there is nothing waiting.
    pendingEdit: {
      requestedAt: { type: Date },
      note: { type: String, maxlength: 300 },
      // Only the fields that actually differ from what is published
      changes: {
        name: String,
        description: String,
        location: String,
        propertyType: String,
        pricePerShare: Number,
        totalShares: Number,
        sharesForSale: Number,
      },
      // Images uploaded with the request. They are already on disk but are not
      // shown on the listing until the change is approved.
      addImages: [{ type: String }],
    },

    // Why the administrator turned down the last change request, for the owner to read
    editRejectionReason: { type: String, maxlength: 300 },

    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Admin verification. Properties added by the admin are approved straight away;
    // properties submitted by owners wait as "pending" until the admin reviews them.
    // Only "approved" properties are shown on the public marketplace.
    verificationStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    rejectionReason: { type: String, default: "" },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Property", propertySchema);
