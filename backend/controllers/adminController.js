const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const User = require("../models/User");
const Property = require("../models/Property");
const { syncUserEligibility, chainNote } = require("../utils/chainSync");

const USER_STATUSES = ["pending", "verified", "rejected"];
const PROPERTY_STATUSES = ["pending", "approved", "rejected"];

const badId = (id) => !mongoose.Types.ObjectId.isValid(id);

// Deletes images that were uploaded with a change request that was turned down
const removeUploadedPaths = (paths = []) => {
  paths.forEach((webPath) => {
    try {
      fs.unlinkSync(path.join(__dirname, "..", webPath.replace(/^\//, "")));
    } catch {
      // already gone, or never written: nothing to clean up
    }
  });
};


// GET /api/admin/summary -> counts for the Verification Center
const getSummary = async (req, res) => {
  try {
    const [pendingUsers, pendingProperties] = await Promise.all([
      User.countDocuments({ role: "user", verificationStatus: "pending" }),
      Property.countDocuments({ verificationStatus: "pending" }),
    ]);
    res.json({ pendingUsers, pendingProperties });
  } catch (error) {
    console.error("Admin summary error:", error);
    res.status(500).json({ message: "Could not load verification counts." });
  }
};

// GET /api/admin/users?status=pending|verified|rejected
const listUsers = async (req, res) => {
  try {
    const filter = { role: "user" };
    if (req.query.status) {
      if (!USER_STATUSES.includes(req.query.status)) {
        return res.status(400).json({ message: "Invalid status filter." });
      }
      filter.verificationStatus = req.query.status;
    }
    const users = await User.find(filter).sort({ createdAt: -1 });
    res.json(users.map((u) => u.toSafeJSON()));
  } catch (error) {
    console.error("List users error:", error);
    res.status(500).json({ message: "Could not load users." });
  }
};

// PATCH /api/admin/users/:id/verification  { decision: "verified" | "rejected", reason }
const verifyUser = async (req, res) => {
  try {
    if (badId(req.params.id)) return res.status(400).json({ message: "Invalid user ID." });
    const { decision, reason } = req.body;

    if (!["verified", "rejected"].includes(decision)) {
      return res.status(400).json({ message: "Decision must be verified or rejected." });
    }
    if (decision === "rejected" && !String(reason || "").trim()) {
      return res.status(400).json({ message: "Please give a reason for rejecting this user." });
    }

    const user = await User.findOne({ _id: req.params.id, role: "user" });
    if (!user) return res.status(404).json({ message: "User not found." });

    user.verificationStatus = decision;
    user.rejectionReason = decision === "rejected" ? String(reason).trim().slice(0, 300) : "";
    user.verifiedAt = decision === "verified" ? new Date() : undefined;
    await user.save();

    // FYP-1 Final: add (verified) or remove (rejected) the user's wallet in the on-chain registry
    const chainResult = await syncUserEligibility(user);

    res.json({
      message:
        (decision === "verified" ? `${user.name} has been verified.` : `${user.name} has been rejected.`) +
        chainNote(chainResult),
      user: user.toSafeJSON(),
      chain: chainResult,
    });
  } catch (error) {
    console.error("Verify user error:", error);
    res.status(500).json({ message: "Could not update this user." });
  }
};

// PATCH /api/admin/properties/:id/verification  { decision: "approved" | "rejected", reason }
const verifyProperty = async (req, res) => {
  try {
    if (badId(req.params.id)) return res.status(400).json({ message: "Invalid property ID." });
    const { decision, reason } = req.body;

    if (!["approved", "rejected"].includes(decision)) {
      return res.status(400).json({ message: "Decision must be approved or rejected." });
    }
    if (decision === "rejected" && !String(reason || "").trim()) {
      return res.status(400).json({ message: "Please give a reason for rejecting this property." });
    }

    const property = await Property.findById(req.params.id);
    if (!property) return res.status(404).json({ message: "Property not found. It may have been removed." });

    property.verificationStatus = decision;
    property.rejectionReason = decision === "rejected" ? String(reason).trim().slice(0, 300) : "";
    property.verifiedBy = req.user._id;
    property.verifiedAt = new Date();
    await property.save();
    await property.populate("registeredBy", "name email role");

    res.json({
      message:
        decision === "approved"
          ? `"${property.name}" is approved and now listed on the marketplace.`
          : `"${property.name}" has been rejected.`,
      property,
    });
  } catch (error) {
    console.error("Verify property error:", error);
    res.status(500).json({ message: "Could not update this property." });
  }
};


// PATCH /api/admin/properties/:id/change-request
//
// The owner of a live listing cannot change it on their own; they submit the
// change and it waits here. This is where the administrator sees exactly what
// would change, and either applies it or sends it back with a reason.
const reviewChangeRequest = async (req, res) => {
  try {
    if (badId(req.params.id)) return res.status(400).json({ message: "Invalid property ID." });
    const { decision, reason } = req.body;

    if (!["approved", "rejected"].includes(decision)) {
      return res.status(400).json({ message: "Decision must be approved or rejected." });
    }
    if (decision === "rejected" && !String(reason || "").trim()) {
      return res.status(400).json({ message: "Please tell the owner why the change was not approved." });
    }

    const property = await Property.findById(req.params.id).populate("registeredBy", "name email");
    if (!property) return res.status(404).json({ message: "Property not found." });

    const pending = property.pendingEdit;
    if (!pending || !pending.requestedAt) {
      return res.status(400).json({ message: "There is no change waiting for review on this property." });
    }

    const changes = pending.changes ? pending.changes.toObject?.() ?? { ...pending.changes } : {};
    const addImages = [...(pending.addImages || [])];

    if (decision === "approved") {
      // The tokenomics are fixed on-chain once a contract exists. A request made
      // before tokenization could still be sitting here afterwards, so check again.
      const locked = property.tokenizationStatus === "tokenized" || property.tokenizationStatus === "deploying";
      if (locked) {
        ["pricePerShare", "totalShares", "sharesForSale"].forEach((key) => delete changes[key]);
      }

      Object.entries(changes).forEach(([key, value]) => {
        if (value !== undefined && value !== null) property[key] = value;
      });
      if (addImages.length) property.images = [...property.images, ...addImages];

      property.pendingEdit = undefined;
      property.editRejectionReason = "";
      await property.save();

      return res.json({
        message: locked
          ? `Change applied to "${property.name}". The token figures were left alone because the property is already tokenized.`
          : `Change applied to "${property.name}".`,
        property,
      });
    }

    // Rejected: throw away the images that came with the request so they do not
    // sit in uploads/ forever, and tell the owner why.
    removeUploadedPaths(addImages);
    property.pendingEdit = undefined;
    property.editRejectionReason = String(reason).trim().slice(0, 300);
    await property.save();

    return res.json({
      message: `The change to "${property.name}" was not approved. The owner can see your reason and try again.`,
      property,
    });
  } catch (error) {
    console.error("Review change request error:", error);
    res.status(500).json({ message: "The change request could not be reviewed. Please try again." });
  }
};

module.exports = { getSummary, listUsers, verifyUser, verifyProperty, reviewChangeRequest, PROPERTY_STATUSES };
