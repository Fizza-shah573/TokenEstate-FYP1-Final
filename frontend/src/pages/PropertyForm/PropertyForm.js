/**
 * Shared property form used by "Register Property" and "Edit Property".
 * Only includes the fields of the FYP-1 Mid Property model.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import PropertyCard from "../../components/PropertyCard/PropertyCard";
import { Icon } from "../../components/common";
import {
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  formatNumber,
  formatUSD,
  imageUrl,
} from "../../utils/format";
import "./PropertyForm.css";

const MAX_FILES_PER_UPLOAD = 5;
const MAX_FILE_MB = 5;
const ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

const EMPTY = {
  name: "",
  propertyType: "residential",
  location: "",
  description: "",
  pricePerShare: "",
  totalShares: "",
  sharesForSale: "",
  status: "active",
};

// showStatus: only the admin changes active / inactive / sold out
const PropertyForm = ({ mode = "create", initial, onSubmit, showStatus = true }) => {
  const isEdit = mode === "edit";
  const [form, setForm] = useState(() => ({ ...EMPTY, ...(initial || {}) }));
  const [files, setFiles] = useState([]); // [{ file, url }]
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [dragging, setDragging] = useState(false);
  const [forSaleEdited, setForSaleEdited] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);
  const filesRef = useRef(files);

  const existingImages = initial?.images || [];
  const issuedShares = Number(initial?.issuedShares || 0);

  // Free object URLs when the page unmounts
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  /* ---------- Validation (messages explain exactly what to fix) ---------- */
  const validateField = (name, values = form) => {
    const v = typeof values[name] === "string" ? values[name].trim() : values[name];
    switch (name) {
      case "name":
        if (!v) return "Please enter the property name.";
        if (v.length < 3) return "Property name must be at least 3 characters.";
        if (v.length > 100) return "Property name must be 100 characters or fewer.";
        return "";
      case "location":
        if (!v) return "Please enter the property location (area and city).";
        if (v.length < 3) return "Location must be at least 3 characters (e.g. DHA Phase 6, Lahore).";
        if (v.length > 150) return "Location must be 150 characters or fewer.";
        return "";
      case "description":
        if (!v) return "Please describe the property.";
        if (v.length < 10) return `Description is too short — add at least ${10 - v.length} more character${10 - v.length > 1 ? "s" : ""}.`;
        if (v.length > 2000) return `Description is too long — remove ${v.length - 2000} characters (maximum 2000).`;
        return "";
      case "propertyType":
        return v ? "" : "Please choose a property type.";
      case "pricePerShare": {
        if (v === "" || v === undefined) return "Please enter the price of one token.";
        const n = Number(v);
        if (!Number.isFinite(n)) return "Price per token must be a number.";
        if (n <= 0) return "Price per token must be greater than $0.";
        if (!/^\d+(\.\d{1,2})?$/.test(String(v))) return "Price can have at most 2 decimal places (e.g. 49.99).";
        if (n > 1000000) return "Price per token cannot exceed $1,000,000.";
        return "";
      }
      case "totalShares": {
        if (v === "" || v === undefined) return "Please enter how many tokens this property is divided into.";
        const n = Number(v);
        if (!Number.isFinite(n)) return "Total tokens must be a number.";
        if (!Number.isInteger(n)) return "Total tokens must be a whole number (no decimals).";
        if (n < 1) return "There must be at least 1 token.";
        if (n > 10000000) return "Total tokens cannot exceed 10,000,000.";
        if (isEdit && n < issuedShares)
          return `Total tokens cannot be less than the ${formatNumber(issuedShares)} tokens already sold.`;
        return "";
      }
      case "sharesForSale": {
        if (v === "" || v === undefined) return "Please enter how many tokens are offered for sale.";
        const n = Number(v);
        if (!Number.isFinite(n)) return "Tokens for sale must be a number.";
        if (!Number.isInteger(n)) return "Tokens for sale must be a whole number (no decimals).";
        if (n < 1) return "At least 1 token must be offered for sale.";
        const total = Number(values.totalShares);
        if (Number.isInteger(total) && total >= 1 && n > total)
          return `Tokens for sale cannot be more than the total token supply (${formatNumber(total)}).`;
        if (isEdit && n < issuedShares)
          return `Tokens for sale cannot be less than the ${formatNumber(issuedShares)} tokens already sold.`;
        return "";
      }
      default:
        return "";
    }
  };

  const FIELDS = ["name", "propertyType", "location", "description", "pricePerShare", "totalShares", "sharesForSale"];

  const imagesError = () => {
    if (!isEdit && files.length === 0) return "Please upload at least one property image.";
    return "";
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    const next = { ...form, [name]: value };

    // Until the admin edits "tokens for sale" by hand, it follows the total supply
    if (name === "totalShares" && !forSaleEdited) next.sharesForSale = value;
    if (name === "sharesForSale") setForSaleEdited(true);

    setForm(next);
    if (touched[name] || errors[name]) {
      setErrors((er) => ({ ...er, [name]: validateField(name, next) }));
    }
    // Changing the total can make "tokens for sale" valid/invalid
    if (name === "totalShares" && (touched.sharesForSale || errors.sharesForSale)) {
      setErrors((er) => ({ ...er, sharesForSale: validateField("sharesForSale", next) }));
    }
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    setTouched((t) => ({ ...t, [name]: true }));
    setErrors((er) => ({ ...er, [name]: validateField(name) }));
  };

  /* ---------- Images ---------- */
  const addFiles = (list) => {
    const incoming = Array.from(list || []);
    if (!incoming.length) return;

    const accepted = [];
    incoming.forEach((file) => {
      if (!ALLOWED_TYPES.includes(file.type)) {
        toast.error(`"${file.name}" was skipped — only JPG, PNG or WebP images are allowed.`);
      } else if (file.size > MAX_FILE_MB * 1024 * 1024) {
        toast.error(`"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB — each image must be ${MAX_FILE_MB} MB or smaller.`);
      } else if (files.some((f) => f.file.name === file.name && f.file.size === file.size)) {
        toast.info(`"${file.name}" is already selected.`);
      } else {
        accepted.push(file);
      }
    });

    const room = MAX_FILES_PER_UPLOAD - files.length;
    if (accepted.length > room) {
      toast.warn(
        room > 0
          ? `You can upload up to ${MAX_FILES_PER_UPLOAD} images at a time — only the first ${room} were added.`
          : `You already selected ${MAX_FILES_PER_UPLOAD} images, which is the maximum per upload.`
      );
    }

    const added = accepted.slice(0, Math.max(room, 0)).map((file) => ({ file, url: URL.createObjectURL(file) }));
    if (added.length) {
      setFiles((f) => [...f, ...added]);
      setErrors((er) => ({ ...er, images: "" }));
    }
  };

  const removeFile = (idx) => {
    setFiles((list) => {
      URL.revokeObjectURL(list[idx].url);
      return list.filter((_, i) => i !== idx);
    });
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  /* ---------- Section completeness (drives the stepper) ---------- */
  const sectionDone = {
    details: ["name", "propertyType", "location", "description"].every((f) => !validateField(f)),
    tokens: ["pricePerShare", "totalShares", "sharesForSale"].every((f) => !validateField(f)),
    images: isEdit ? true : files.length > 0,
  };
  const allDone = sectionDone.details && sectionDone.tokens && sectionDone.images;

  // Only use valid numbers in the preview & capitalization check
  const price = validateField("pricePerShare") ? 0 : Number(form.pricePerShare);
  const supply = validateField("totalShares") ? 0 : Number(form.totalShares);
  const forSale = validateField("sharesForSale") ? 0 : Number(form.sharesForSale);
  const retained = supply && forSale ? supply - forSale : 0;
  const valuation = price * supply;

  /* ---------- Submit ---------- */
  const handleSubmit = async (e) => {
    e.preventDefault();
    const next = {};
    FIELDS.forEach((f) => {
      const msg = validateField(f);
      if (msg) next[f] = msg;
    });
    const imgErr = imagesError();
    if (imgErr) next.images = imgErr;

    setErrors(next);
    setTouched(FIELDS.reduce((acc, f) => ({ ...acc, [f]: true }), {}));

    const count = Object.keys(next).length;
    if (count) {
      toast.error(`Please fix ${count} highlighted field${count > 1 ? "s" : ""} before saving.`);
      const first = document.querySelector(`[data-field="${Object.keys(next)[0]}"]`);
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const fd = new FormData();
    fd.append("name", form.name.trim());
    fd.append("propertyType", form.propertyType);
    fd.append("location", form.location.trim());
    fd.append("description", form.description.trim());
    fd.append("pricePerShare", String(Number(form.pricePerShare)));
    fd.append("totalShares", String(Number(form.totalShares)));
    fd.append("sharesForSale", String(Number(form.sharesForSale)));
    if (isEdit && showStatus) fd.append("status", form.status);
    files.forEach((f) => fd.append("images", f.file));

    setSaving(true);
    try {
      await onSubmit(fd);
    } finally {
      setSaving(false);
    }
  };

  const preview = useMemo(
    () => ({
      name: form.name.trim() || "Property name",
      location: form.location.trim() || "Location",
      propertyType: form.propertyType,
      pricePerShare: price,
      totalShares: supply,
      sharesForSale: forSale || supply,
      issuedShares,
      status: isEdit ? form.status : "active",
      images: existingImages,
      tokenContractAddress: initial?.tokenContractAddress || null,
      createdAt: initial?.createdAt,
    }),
    [form, price, supply, forSale, issuedShares, isEdit, existingImages, initial]
  );

  const err = (name) =>
    errors[name] ? (
      <span className="field-error">
        <Icon name="error" />
        {errors[name]}
      </span>
    ) : null;

  const steps = [
    { key: "details", n: "01", label: "Property Details", sub: "Name, type, location" },
    { key: "tokens", n: "02", label: "Tokenization", sub: "Price & token supply" },
    { key: "images", n: "03", label: "Images", sub: isEdit ? "Optional additions" : "At least one photo" },
    { key: "review", n: "04", label: isEdit ? "Save Changes" : "Submit Listing", sub: "Review & publish" },
  ];

  return (
    <form className="pf" onSubmit={handleSubmit} noValidate>
      {/* Stepper (shows which sections are complete) */}
      <div className="pf-stepper">
        {steps.map((s) => {
          const done = s.key === "review" ? false : sectionDone[s.key];
          const active = s.key === "review" && allDone;
          return (
            <div key={s.key} className={`pf-step ${done ? "done" : ""} ${active ? "active" : ""}`}>
              <div className="pf-step-num">{done ? <Icon name="check" size={16} /> : s.n.slice(1)}</div>
              <div>
                <span className="pf-step-kicker">
                  STEP {s.n} · {done ? "Complete" : active ? "Ready" : "Pending"}
                </span>
                <span className="pf-step-label">{s.label}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid-form">
        {/* LEFT: inputs */}
        <div className="stack">
          {/* Section A */}
          <section className="panel pf-section">
            <div className="pf-section-head">
              <span className="pf-sec-tag">SEC-A</span>
              <div>
                <h2>Property Information</h2>
                <p>Basic details shown to investors on the marketplace.</p>
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field" data-field="name">
                <label className="field-label" htmlFor="name">
                  Property Name
                </label>
                <div className={`input-wrap ${errors.name ? "has-error" : ""}`}>
                  <Icon name="apartment" />
                  <input
                    id="name"
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="e.g. Gulberg Heights Residency"
                  />
                </div>
                {err("name")}
              </div>

              <div className="field" data-field="propertyType">
                <label className="field-label" htmlFor="propertyType">
                  Property Type
                </label>
                <div className={`input-wrap ${errors.propertyType ? "has-error" : ""}`}>
                  <Icon name="category" />
                  <select
                    id="propertyType"
                    name="propertyType"
                    value={form.propertyType}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    style={{ paddingLeft: 40 }}
                  >
                    {PROPERTY_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <Icon name="expand_more" className="select-caret" />
                </div>
                {err("propertyType")}
              </div>
            </div>

            <div className="field" data-field="location">
              <label className="field-label" htmlFor="location">
                Location
                <span className="hint">Area, City</span>
              </label>
              <div className={`input-wrap ${errors.location ? "has-error" : ""}`}>
                <Icon name="location_on" />
                <input
                  id="location"
                  name="location"
                  value={form.location}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="e.g. DHA Phase 6, Lahore"
                />
              </div>
              {err("location")}
            </div>

            <div className="field" data-field="description">
              <label className="field-label" htmlFor="description">
                Description
                <span className={`hint mono ${form.description.trim().length > 2000 ? "text-error" : ""}`}>
                  {form.description.trim().length}/2000
                </span>
              </label>
              <div className={`input-wrap ${errors.description ? "has-error" : ""}`}>
                <textarea
                  id="description"
                  name="description"
                  rows={5}
                  value={form.description}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="Describe the property — size, features, nearby landmarks (e.g. near Liberty Market, Lahore) and why it is a good investment..."
                />
              </div>
              {err("description")}
            </div>
          </section>

          {/* Section B */}
          <section className="panel pf-section">
            <div className="pf-section-head">
              <span className="pf-sec-tag cyan">SEC-B</span>
              <div>
                <h2>Tokenization Parameters</h2>
                <p>How the property value is divided into ERC-20 tokens.</p>
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field" data-field="pricePerShare">
                <label className="field-label" htmlFor="pricePerShare">
                  Price per Token
                </label>
                <div className={`input-wrap ${errors.pricePerShare ? "has-error" : ""}`}>
                  <span className="input-prefix">$</span>
                  <input
                    id="pricePerShare"
                    name="pricePerShare"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    className="mono"
                    value={form.pricePerShare}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="50.00"
                  />
                  <span className="input-suffix">USD</span>
                </div>
                {err("pricePerShare")}
              </div>

              <div className="field" data-field="totalShares">
                <label className="field-label" htmlFor="totalShares">
                  Total Token Supply
                </label>
                <div className={`input-wrap ${errors.totalShares ? "has-error" : ""}`}>
                  <input
                    id="totalShares"
                    name="totalShares"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    className="mono"
                    value={form.totalShares}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="10000"
                  />
                  <span className="input-suffix">TOKENS</span>
                </div>
                {err("totalShares")}
                {isEdit && issuedShares > 0 && (
                  <span className="field-help">{formatNumber(issuedShares)} tokens already sold.</span>
                )}
              </div>
            </div>

            <div className="field" data-field="sharesForSale">
              <label className="field-label" htmlFor="sharesForSale">
                Tokens For Sale
                <span className="hint">How many of the total tokens investors can buy</span>
              </label>
              <div className={`input-wrap ${errors.sharesForSale ? "has-error" : ""}`}>
                <Icon name="sell" />
                <input
                  id="sharesForSale"
                  name="sharesForSale"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  className="mono"
                  value={form.sharesForSale}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="e.g. 6000"
                />
                <span className="input-suffix">TOKENS</span>
                {supply > 0 && Number(form.sharesForSale) !== supply && (
                  <button
                    type="button"
                    className="pf-sellall"
                    onClick={() => handleChange({ target: { name: "sharesForSale", value: String(supply) } })}
                    
                  >
                    Offer all
                  </button>
                )}
              </div>
              {err("sharesForSale")}
              {supply > 0 && forSale > 0 && (
                <span className="field-help">
                  {formatNumber(forSale)} offered to investors ({Math.round((forSale / supply) * 1000) / 10}%)
                  {retained > 0 ? ` · ${formatNumber(retained)} retained by the property owner` : " · all tokens offered"}
                </span>
              )}
            </div>

            <div className="pf-readonly">
              <div>
                <span>Token Standard</span>
                <strong className="mono">ERC-20</strong>
              </div>
              <div>
                <span>Network</span>
                <strong className="mono">Sepolia Testnet</strong>
              </div>
              <div>
                <span>Minimum Investment</span>
                <strong className="mono">1 token{price > 0 ? ` (${formatUSD(price)})` : ""}</strong>
              </div>
            </div>

            <div className={`pf-capcheck ${valuation > 0 ? "ok" : ""}`}>
              <Icon name="calculate" />
              <span>
                Capitalization check:{" "}
                {valuation > 0 ? (
                  <b className="mono">
                    {formatNumber(supply)} × {formatUSD(price)} = {formatUSD(valuation)}
                  </b>
                ) : (
                  <span className="text-faint">enter price and token supply to calculate the property valuation</span>
                )}
              </span>
            </div>

            {isEdit && showStatus && (
              <div className="field" data-field="status">
                <label className="field-label" htmlFor="status">
                  Listing Status
                </label>
                <div className="input-wrap">
                  <Icon name="toggle_on" />
                  <select id="status" name="status" value={form.status} onChange={handleChange} style={{ paddingLeft: 40 }}>
                    {PROPERTY_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <Icon name="expand_more" className="select-caret" />
                </div>
                <span className="field-help">
                  Inactive listings stay visible but investors cannot buy their tokens.
                </span>
              </div>
            )}
          </section>

          {/* Section C */}
          <section className="panel pf-section" data-field="images">
            <div className="pf-section-head">
              <span className="pf-sec-tag">SEC-C</span>
              <div>
                <h2>Property Images</h2>
                <p>
                  JPG, PNG or WebP · up to {MAX_FILE_MB} MB each · {MAX_FILES_PER_UPLOAD} images per upload
                </p>
              </div>
            </div>

            {isEdit && existingImages.length > 0 && (
              <div className="pf-existing">
                <span className="eyebrow">Saved images ({existingImages.length})</span>
                <div className="pf-thumbs">
                  {existingImages.map((img) => (
                    <div key={img} className="pf-thumb">
                      <img src={imageUrl(img)} alt="" />
                    </div>
                  ))}
                </div>
                <span className="field-help">New images you upload below will be added to these.</span>
              </div>
            )}

            <label
              className={`pf-drop ${dragging ? "dragging" : ""} ${errors.images ? "has-error" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
                hidden
              />
              <span className="pf-drop-icon">
                <Icon name="cloud_upload" size={26} />
              </span>
              <b>Drag &amp; drop images here, or click to browse</b>
              <span className="text-faint">
                {files.length}/{MAX_FILES_PER_UPLOAD} selected
              </span>
            </label>
            {err("images")}

            {files.length > 0 && (
              <div className="pf-thumbs">
                {files.map((f, i) => (
                  <div key={f.url} className="pf-thumb">
                    <img src={f.url} alt={f.file.name} />
                    {i === 0 && !existingImages.length && <span className="pf-cover">Cover</span>}
                    <button
                      type="button"
                      className="pf-thumb-remove"
                      onClick={() => removeFile(i)}
                      aria-label={`Remove ${f.file.name}`}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT: preview + submit */}
        <aside className="sticky-col">
          <section className="panel pf-preview-panel">
            <div className="pf-preview-head">
              <span className="eyebrow">Marketplace Preview</span>
              <span className="badge badge-info">Live</span>
            </div>
            <PropertyCard property={preview} preview imageSrc={existingImages.length ? undefined : files[0]?.url} />
          </section>

          <section className="panel pf-submit">
            <span className="eyebrow">Before you {isEdit ? "save" : "submit"}</span>
            <ul className="pf-checklist">
              <li className={sectionDone.details ? "ok" : ""}>
                <Icon name={sectionDone.details ? "check_circle" : "radio_button_unchecked"} />
                Property details are complete
              </li>
              <li className={sectionDone.tokens ? "ok" : ""}>
                <Icon name={sectionDone.tokens ? "check_circle" : "radio_button_unchecked"} />
                Token price and supply are valid
              </li>
              <li className={sectionDone.images ? "ok" : ""}>
                <Icon name={sectionDone.images ? "check_circle" : "radio_button_unchecked"} />
                {isEdit ? "Images (optional)" : "At least one image uploaded"}
              </li>
            </ul>

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={saving}>
              {saving ? (
                <>
                  <span className="spinner spinner-sm" />
                  {isEdit ? "Saving changes..." : "Registering property..."}
                </>
              ) : (
                <>
                  <Icon name={isEdit ? "save" : "add_business"} />
                  {isEdit ? "Save Changes" : "Register Property"}
                </>
              )}
            </button>
            <Link to="/admin/dashboard" className="btn btn-secondary btn-block">
              Cancel
            </Link>
          </section>
        </aside>
      </div>
    </form>
  );
};

export default PropertyForm;
