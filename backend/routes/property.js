const express = require("express");
const router = express.Router();
const { protect, optionalAuth, userOnly } = require("../middleware/auth");
const upload = require("../middleware/upload");
const {
  createProperty,
  getProperties,
  getMyProperties,
  getPropertyById,
  updateProperty,
  deleteProperty,
} = require("../controllers/propertyController");
const { getPropertyOnChain, getPropertyHolders } = require("../controllers/blockchainController");

// Public (admin also sees pending/rejected listings when logged in)
router.get("/", optionalAuth, getProperties);

// Logged-in owner's own listings (must be above "/:id")
router.get("/mine", protect, userOnly, getMyProperties);

router.get("/:id", optionalAuth, getPropertyById);

// Smart contract details + live on-chain values (FYP-1 Final)
router.get("/:id/onchain", optionalAuth, getPropertyOnChain);

// Ownership records + ledger read from contract events (FYP-2 Mid)
router.get("/:id/holders", optionalAuth, getPropertyHolders);

// Admin, or a verified property owner (permission checks are inside the controller)
router.post("/", protect, upload.array("images", 5), createProperty);
router.put("/:id", protect, upload.array("images", 5), updateProperty);
router.delete("/:id", protect, deleteProperty);

module.exports = router;
