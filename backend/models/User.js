const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    // "admin" = the single platform administrator (created with: npm run create-admin)
    // "user"  = everyone who signs up (investors and property owners)
    role: {
      type: String,
      enum: ["admin", "user"],
      default: "user",
      required: true,
    },

    // Only for role "user". Users can switch between these from their profile.
    accountType: {
      type: String,
      enum: ["investor", "owner"],
      required: function () {
        return this.role === "user";
      },
    },

    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, required: true },

    // Admin verifies every user. Unverified users can log in and browse,
    // but cannot invest or submit properties.
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: function () {
        return this.role === "admin" ? "verified" : "pending";
      },
    },
    rejectionReason: { type: String, default: "" },
    verifiedAt: { type: Date },

    // MetaMask wallet, linked later from the profile page (optional)
    walletAddress: {
      type: String,
      unique: true,
      sparse: true, // users without a wallet don't clash
      lowercase: true,
    },
    walletNonce: { type: String },

    // On-chain InvestorRegistry status of the linked wallet (FYP-1 Final).
    // true = this wallet can buy and receive property tokens.
    chainEligible: { type: Boolean, default: false },
    chainSyncError: { type: String, default: "" },
    chainSyncedAt: { type: Date },

    // Email 2-factor authentication (current one-time code)
    otp: {
      codeHash: { type: String },
      expiresAt: { type: Date },
      attempts: { type: Number, default: 0 },
      lastSentAt: { type: Date },
    },
  },
  { timestamps: true }
);

// Database-level guarantee: there can only ever be ONE admin
userSchema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: "admin" } });

// Never send secrets to the frontend
userSchema.methods.toSafeJSON = function () {
  return {
    _id: this._id,
    role: this.role,
    accountType: this.accountType,
    name: this.name,
    email: this.email,
    verificationStatus: this.verificationStatus,
    rejectionReason: this.rejectionReason,
    verifiedAt: this.verifiedAt,
    walletAddress: this.walletAddress || null,
    chainEligible: Boolean(this.chainEligible),
    chainSyncError: this.chainSyncError || "",
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model("User", userSchema);
