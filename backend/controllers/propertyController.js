const Property = require("../models/Property");
const fs = require("fs");
const path = require("path");

const VALID_TYPES = ["residential", "commercial", "industrial", "land"];
const VALID_STATUSES = ["active", "inactive", "sold_out"];

// Public marketplace shows approved listings only
// (older listings created before verification existed have no status and count as approved)
const PUBLIC_FILTER = { verificationStatus: { $nin: ["pending", "rejected"] } };

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Removes uploaded files (used when a request is rejected after multer saved them)
const removeUploads = (files = []) => {
  files.forEach((file) => {
    if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
  });
};

const isAdmin = (user) => user?.role === "admin";
const isOwnerOf = (user, property) =>
  user?.role === "user" && String(property.registeredBy?._id || property.registeredBy) === String(user._id);

// Returns an error message if this user may NOT submit/edit listings as an owner
const ownerBlockReason = (user) => {
  if (user.role !== "user") return "Only property owners can do this.";
  if (user.accountType !== "owner") {
    return "Only Property Owner accounts can list properties. Switch your account type to Property Owner from your profile.";
  }
  if (user.verificationStatus === "pending") {
    return "Your account is waiting for admin verification. You can list properties once the admin verifies you.";
  }
  if (user.verificationStatus === "rejected") {
    return `Your account was not verified by the admin${user.rejectionReason ? `: ${user.rejectionReason}` : "."} You cannot list properties.`;
  }
  return null;
};

// POST /api/properties: a verified property owner submits a listing.
//
// The administrator cannot create listings. On a real platform the owner is the
// one making the claim about their property - the platform's job is to check it,
// not to originate it. Letting the admin both create and approve a listing would
// mean nobody independent had ever looked at it.
const createProperty = async (req, res) => {
  try {
    if (isAdmin(req.user)) {
      removeUploads(req.files);
      return res.status(403).json({
        message:
          "Properties are submitted by their owners. As the administrator you review, approve and tokenize them, but you cannot create a listing yourself.",
      });
    }
    const blocked = ownerBlockReason(req.user);
    if (blocked) {
      removeUploads(req.files);
      return res.status(403).json({ message: blocked });
    }

    const { name, description, pricePerShare, totalShares, sharesForSale, location, propertyType } = req.body;
    const reject = (status, message) => {
      removeUploads(req.files);
      return res.status(status).json({ message });
    };

    if (!name || !description || !pricePerShare || !totalShares || !location || !propertyType) {
      return reject(400, "All fields are required. Please fill in property name, description, price per share, total shares, location, and property type.");
    }
    if (name.trim().length < 3) return reject(400, "Property name must be at least 3 characters long.");
    if (name.trim().length > 100) return reject(400, "Property name must be 100 characters or fewer.");
    if (location.trim().length < 3) return reject(400, "Location must be at least 3 characters long.");
    if (location.trim().length > 150) return reject(400, "Location must be 150 characters or fewer.");
    if (description.trim().length < 10) {
      return reject(400, "Description must be at least 10 characters long. Please provide a meaningful description.");
    }
    if (description.trim().length > 2000) return reject(400, "Description must be 2000 characters or fewer.");

    const price = Number(pricePerShare);
    if (!Number.isFinite(price) || price <= 0) return reject(400, "Price per share must be a number greater than 0.");
    if (price > 1000000) return reject(400, "Price per share cannot exceed 1,000,000.");

    const total = Number(totalShares);
    if (!Number.isInteger(total) || total < 1) return reject(400, "Total shares must be a whole number of at least 1.");
    if (total > 10000000) return reject(400, "Total shares cannot exceed 10,000,000.");

    // Tokens offered for sale: defaults to all shares if not provided
    const forSale = sharesForSale === undefined || sharesForSale === "" ? total : Number(sharesForSale);
    if (!Number.isInteger(forSale) || forSale < 1) return reject(400, "Tokens for sale must be a whole number of at least 1.");
    if (forSale > total) {
      return reject(400, `Tokens for sale (${forSale}) cannot be more than the total shares (${total}).`);
    }

    if (!VALID_TYPES.includes(propertyType)) {
      return reject(400, "Invalid property type. Must be one of: residential, commercial, industrial, or land.");
    }

    if (!req.files || req.files.length === 0) return reject(400, "Please upload at least one property image.");
    const images = req.files.map((file) => `/uploads/${file.filename}`);

    const property = await Property.create({
      name: name.trim(),
      description: description.trim(),
      pricePerShare: price,
      totalShares: total,
      sharesForSale: forSale,
      location: location.trim(),
      propertyType,
      images,
      registeredBy: req.user._id,
      // Every listing waits for the administrator to review it
      verificationStatus: "pending",
    });

    res.status(201).json(property);
  } catch (error) {
    removeUploads(req.files);
    console.error("Create property error:", error);
    res.status(500).json({ message: "Failed to register property. Please try again later." });
  }
};

// GET /api/properties: Public marketplace (admin sees every listing)
const getProperties = async (req, res) => {
  try {
    const { status, propertyType, search, verification } = req.query;

    const filter = isAdmin(req.user) ? {} : { ...PUBLIC_FILTER };
    if (isAdmin(req.user) && verification) filter.verificationStatus = verification;
    if (status) filter.status = status;
    if (propertyType) filter.propertyType = propertyType;
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: "i" };
      filter.$or = [{ name: rx }, { location: rx }];
    }

    const properties = await Property.find(filter)
      .populate("registeredBy", "name email role")
      .sort({ createdAt: -1 });

    res.json(properties);
  } catch (error) {
    console.error("Get properties error:", error);
    res.status(500).json({ message: "Failed to fetch properties. Please try again later." });
  }
};

// GET /api/properties/mine: Listings submitted by the logged-in owner
const getMyProperties = async (req, res) => {
  try {
    const properties = await Property.find({ registeredBy: req.user._id }).sort({ createdAt: -1 });
    res.json(properties);
  } catch (error) {
    console.error("Get my properties error:", error);
    res.status(500).json({ message: "Failed to fetch your properties. Please try again later." });
  }
};

// GET /api/properties/:id: Single property
// Pending/rejected listings are only visible to the admin and the owner who submitted them
const getPropertyById = async (req, res) => {
  try {
    const property = await Property.findById(req.params.id).populate("registeredBy", "name email role");

    const hidden =
      property &&
      ["pending", "rejected"].includes(property.verificationStatus) &&
      !isAdmin(req.user) &&
      !isOwnerOf(req.user, property);

    if (!property || hidden) {
      return res.status(404).json({ message: "Property not found. It may have been removed." });
    }

    res.json(property);
  } catch (error) {
    if (error.kind === "ObjectId") {
      return res.status(400).json({ message: "Invalid property ID format." });
    }
    res.status(500).json({ message: "Failed to fetch property details. Please try again later." });
  }
};

// PUT /api/properties/:id
//
// What happens depends on whether the listing is already public:
//
//   not yet approved (pending or rejected) -> the owner's edit is applied at once.
//       Nobody is looking at it yet, so there is nothing to protect.
//
//   approved and live -> the edit is NOT applied. It is recorded as a change
//       request and the administrator sees a before-and-after before anything
//       on the marketplace moves. An investor reading a listing should not find
//       that its price or description changed under them without review.
//
// The administrator edits directly in both cases; reviewing is their job.
const updateProperty = async (req, res) => {
  const reject = (status, message) => {
    removeUploads(req.files);
    return res.status(status).json({ message });
  };

  try {
    const property = await Property.findById(req.params.id);
    if (!property) return reject(404, "Property not found. It may have been removed.");

    const admin = isAdmin(req.user);
    if (!admin) {
      if (!isOwnerOf(req.user, property)) return reject(403, "You can only edit properties you submitted.");
      const blocked = ownerBlockReason(req.user);
      if (blocked) return reject(403, blocked);
    }

    const { name, description, pricePerShare, totalShares, sharesForSale, location, propertyType, status, note } =
      req.body;

    // Once the contract is deployed the tokenomics are fixed on the blockchain.
    // Changing them here would only make our database disagree with the chain.
    if (property.tokenizationStatus === "tokenized" || property.tokenizationStatus === "deploying") {
      const changed = (value, current) => value !== undefined && value !== "" && Number(value) !== Number(current);
      if (
        changed(pricePerShare, property.pricePerShare) ||
        changed(totalShares, property.totalShares) ||
        changed(sharesForSale, property.sharesForSale || property.totalShares)
      ) {
        return reject(
          400,
          "This property is tokenized. Price per share, total shares and tokens for sale are fixed in its smart contract and cannot be changed."
        );
      }
    }

    // ── Validate everything first, into a plain object ──
    const next = {};

    if (name !== undefined) {
      if (name.trim().length < 3 || name.trim().length > 100) {
        return reject(400, "Property name must be between 3 and 100 characters.");
      }
      next.name = name.trim();
    }
    if (description !== undefined) {
      if (description.trim().length < 10 || description.trim().length > 2000) {
        return reject(400, "Description must be between 10 and 2000 characters.");
      }
      next.description = description.trim();
    }
    if (location !== undefined) {
      if (location.trim().length < 3 || location.trim().length > 150) {
        return reject(400, "Location must be between 3 and 150 characters.");
      }
      next.location = location.trim();
    }
    if (pricePerShare !== undefined && pricePerShare !== "") {
      const price = Number(pricePerShare);
      if (!Number.isFinite(price) || price <= 0) return reject(400, "Price per share must be a number greater than 0.");
      if (price > 1000000) return reject(400, "Price per share cannot exceed 1,000,000.");
      next.pricePerShare = price;
    }

    // Total shares and tokens for sale are validated together
    const newTotal = totalShares ? Number(totalShares) : property.totalShares;
    const newForSale = sharesForSale ? Number(sharesForSale) : property.sharesForSale || newTotal;
    if (!Number.isInteger(newTotal) || newTotal < 1) return reject(400, "Total shares must be a whole number of at least 1.");
    if (newTotal > 10000000) return reject(400, "Total shares cannot exceed 10,000,000.");
    if (!Number.isInteger(newForSale) || newForSale < 1) return reject(400, "Tokens for sale must be a whole number of at least 1.");
    if (newForSale > newTotal) {
      return reject(400, `Tokens for sale (${newForSale}) cannot be more than the total shares (${newTotal}). Lower the tokens for sale as well.`);
    }
    if (newForSale < (property.issuedShares || 0)) {
      return reject(400, `Tokens for sale cannot be less than the ${property.issuedShares} tokens already sold.`);
    }
    next.totalShares = newTotal;
    next.sharesForSale = newForSale;

    if (propertyType !== undefined) {
      if (!VALID_TYPES.includes(propertyType)) return reject(400, "Invalid property type.");
      next.propertyType = propertyType;
    }

    const newImages = req.files && req.files.length > 0 ? req.files.map((file) => `/uploads/${file.filename}`) : [];

    // ── A live listing: hold the changes for review ──
    const isLive = !admin && property.verificationStatus === "approved";
    if (isLive) {
      // Compare against the effective current value: sharesForSale falls back to
      // totalShares on older records, and an unset field is not a change.
      const current = (key) =>
        key === "sharesForSale" ? property.sharesForSale ?? property.totalShares : property[key];
      const differs = (key) => next[key] !== undefined && String(next[key]) !== String(current(key) ?? "");
      const changes = {};
      ["name", "description", "location", "propertyType", "pricePerShare", "totalShares", "sharesForSale"].forEach(
        (key) => {
          if (differs(key)) changes[key] = next[key];
        }
      );

      if (Object.keys(changes).length === 0 && newImages.length === 0) {
        return reject(400, "Nothing has changed, so there is no change to request.");
      }

      property.pendingEdit = {
        requestedAt: new Date(),
        note: String(note || "").trim().slice(0, 300),
        changes,
        addImages: newImages,
      };
      property.editRejectionReason = "";
      const held = await property.save();
      return res.json({
        ...held.toObject(),
        message:
          "Your changes have been sent to the administrator for approval. The listing stays as it is until they are approved.",
        changeRequested: true,
      });
    }

    // ── Not public yet, or the administrator editing: apply straight away ──
    Object.assign(property, next);
    if (newImages.length > 0) property.images = [...property.images, ...newImages];

    // Only the admin changes the listing status (active / inactive / sold out)
    if (admin && status !== undefined) {
      if (!VALID_STATUSES.includes(status)) return reject(400, "Invalid listing status.");
      property.status = status;
    }

    // An owner editing a listing that was never approved sends it back for review
    if (!admin) {
      property.verificationStatus = "pending";
      property.rejectionReason = "";
      property.editRejectionReason = "";
      property.verifiedBy = undefined;
      property.verifiedAt = undefined;
    }

    const updated = await property.save();
    res.json(updated);
  } catch (error) {
    removeUploads(req.files);
    if (error.kind === "ObjectId") {
      return res.status(400).json({ message: "Invalid property ID format." });
    }
    console.error("Update property error:", error);
    res.status(500).json({ message: "Failed to update property. Please try again later." });
  }
};

// DELETE /api/properties/:id: Admin deletes any property; owners delete their own
const deleteProperty = async (req, res) => {
  try {
    const property = await Property.findById(req.params.id);
    if (!property) {
      return res.status(404).json({ message: "Property not found. It may have already been deleted." });
    }

    // FYP-1 Final: a deployed contract cannot be removed from the blockchain
    if (property.tokenizationStatus === "tokenized" || property.tokenizationStatus === "deploying") {
      return res.status(400).json({
        message: "This property is tokenized on the blockchain and cannot be deleted. Set its status to Inactive instead.",
      });
    }

    if (!isAdmin(req.user)) {
      if (!isOwnerOf(req.user, property)) {
        return res.status(403).json({ message: "You can only delete properties you submitted." });
      }
      if ((property.issuedShares || 0) > 0) {
        return res.status(400).json({ message: "This property has sold tokens and cannot be deleted." });
      }
    }

    property.images.forEach((imgPath) => {
      const fullPath = path.join(__dirname, "..", imgPath);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    });

    await Property.findByIdAndDelete(req.params.id);
    res.json({ message: "Property deleted successfully." });
  } catch (error) {
    if (error.kind === "ObjectId") {
      return res.status(400).json({ message: "Invalid property ID format." });
    }
    res.status(500).json({ message: "Failed to delete property. Please try again later." });
  }
};

module.exports = {
  createProperty,
  getProperties,
  getMyProperties,
  getPropertyById,
  updateProperty,
  deleteProperty,
};
