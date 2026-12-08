const express = require("express");
const router = express.Router();
const { protect, adminOnly } = require("../middleware/auth");
const {
  getSummary,
  listUsers,
  verifyUser,
  verifyProperty,
  reviewChangeRequest,
} = require("../controllers/adminController");
const {
  getTokenizePreview,
  tokenizeProperty,
  syncUserChain,
  syncAllUsers,
} = require("../controllers/blockchainController");

// All routes: the admin only
router.use(protect, adminOnly);

router.get("/summary", getSummary);
router.get("/users", listUsers);
router.patch("/users/:id/verification", verifyUser);
router.patch("/properties/:id/verification", verifyProperty);

// An owner's change to a live listing: the admin sees the before and after
router.patch("/properties/:id/change-request", reviewChangeRequest);

// Blockchain (FYP-1 Final)
router.get("/properties/:id/tokenize-preview", getTokenizePreview);
router.post("/properties/:id/tokenize", tokenizeProperty);
router.post("/users/:id/sync-chain", syncUserChain);
router.post("/chain/sync-users", syncAllUsers);

module.exports = router;
