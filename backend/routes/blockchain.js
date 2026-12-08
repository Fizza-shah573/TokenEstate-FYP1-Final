const express = require("express");
const router = express.Router();
const { optionalAuth } = require("../middleware/auth");
const { getChainStatus, getRecentActivity } = require("../controllers/blockchainController");

// Public: is the blockchain connected, which network, registry address
router.get("/status", optionalAuth, getChainStatus);

// Public: recent on-chain activity for the marketplace feed
router.get("/activity", getRecentActivity);

module.exports = router;
