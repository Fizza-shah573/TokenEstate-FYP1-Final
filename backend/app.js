// The Express application on its own: no database connection and no listen().
// server.js adds those for normal use; the integration tests import this file
// directly so they can run the API against a test database.
const express = require("express");
const path = require("path");
const multer = require("multer");
require("dotenv").config();

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/user");
const adminRoutes = require("./routes/admin");
const propertyRoutes = require("./routes/property");
const blockchainRoutes = require("./routes/blockchain");

const app = express();
const STARTED_AT = new Date().toISOString();

// Middleware
// ── CORS, written out by hand ──────────────────────────────
//
// This used to use the `cors` package. It was replaced because a preflight
// reply was reaching the browser without an Access-Control-Allow-Methods
// header, which blocks PATCH, PUT and DELETE while leaving GET and POST
// working - they are "safelisted" methods and do not need to be listed. The
// symptom is confusing: pages load fine, but approving or rejecting anything
// fails with "Cannot reach the TokenEstate server".
//
// Twelve lines of explicit headers remove the guesswork: what the browser is
// told is exactly what is written below, with no library defaults in between.
const allowedOrigins = new Set(
  [process.env.CLIENT_URL, "http://localhost:3000", "http://127.0.0.1:3000"]
    .filter(Boolean)
    .map((origin) => origin.trim().replace(/\/+$/, ""))
);

app.use((req, res, next) => {
  const origin = req.headers.origin;

  // No Origin header means it is not a browser - curl, Postman, the test
  // runner - so there is no cross-origin rule to apply.
  if (origin) {
    if (allowedOrigins.has(origin.replace(/\/+$/, ""))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        req.headers["access-control-request-headers"] || "Content-Type, Authorization"
      );
      res.setHeader("Access-Control-Max-Age", "600");
    } else {
      console.warn(`CORS: refused origin ${origin}. Allowed: ${[...allowedOrigins].join(", ")}`);
    }
  }

  // A preflight asks permission and nothing else; answer it here.
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(express.json());

// Serve uploaded images as static files
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/properties", propertyRoutes);
app.use("/api/blockchain", blockchainRoutes);

// Health check
// Open http://localhost:5000/api/health in a browser to see WHICH backend is
// answering on this port. If the phase or the corsMode below is not what you
// expect, another copy of the project is running and yours never bound to it.
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    message: "TokenEstate API is running",
    phase: "FYP-1 Final",
    corsMode: "manual-headers",
    allowedOrigins: [...allowedOrigins],
    database: (process.env.MONGO_URI || "").split("/").pop().split("?")[0] || "unknown",
    startedAt: STARTED_AT,
  });
});

// Unknown API route
app.use("/api", (req, res) => {
  res.status(404).json({ message: "API route not found." });
});

// Error handler: returns JSON instead of an HTML error page
// (e.g. wrong image type or image larger than 5 MB)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const messages = {
      LIMIT_FILE_SIZE: "Each image must be 5 MB or smaller.",
      LIMIT_UNEXPECTED_FILE: "You can upload up to 5 images at a time.",
    };
    return res.status(400).json({ message: messages[err.code] || "Image upload failed. Please try again." });
  }
  if (err?.message?.startsWith("Only JPEG")) {
    return res.status(400).json({ message: err.message });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid request data." });
  }
  console.error(err);
  res.status(500).json({ message: "Something went wrong. Please try again later." });
});

module.exports = app;
