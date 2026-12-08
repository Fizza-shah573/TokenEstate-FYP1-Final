// Small reusable UI pieces shared across TokenEstate pages
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import logoIcon from "../../assets/logo-icon.png";
import {
  METAMASK_LOGO,
  copyText,
  explorerAddress,
  shortAddress,
  statusInfo,
} from "../../utils/format";
import { VERIFICATION } from "../../utils/validation";
import "./common.css";

/* Material Symbols icon */
export const Icon = ({ name, size, filled = false, className = "", style }) => (
  <span
    className={`material-symbols-outlined ${filled ? "icon-filled" : ""} ${className}`}
    style={size ? { fontSize: size, ...style } : style}
    aria-hidden="true"
  >
    {name}
  </span>
);

/* TokenEstate logo + wordmark */
export const BrandLogo = ({ to = "/", size = "md", showText = true }) => (
  <Link to={to} className={`brand brand-${size}`} aria-label="TokenEstate home">
    <img src={logoIcon} alt="TokenEstate logo" className="brand-icon" />
    {showText && (
      <span className="brand-text">
        Token<span>Estate</span>
      </span>
    )}
  </Link>
);

/* Official MetaMask fox */
export const MetaMaskLogo = ({ size = 24, className = "" }) => (
  <img
    src={METAMASK_LOGO}
    alt="MetaMask"
    width={size}
    height={size}
    className={`metamask-logo ${className}`}
    style={{ width: size, height: size }}
  />
);

/* Property status badge (active / inactive / sold_out) */
export const StatusBadge = ({ status, solid = false }) => {
  const info = statusInfo(status || "active");
  return (
    <span className={`badge ${solid && info.tone === "success" ? "badge-solid" : `badge-${info.tone}`}`}>
      <span className="dot" />
      {info.label}
    </span>
  );
};

/* Admin verification badge (users: pending / verified / rejected, properties: pending / approved / rejected) */
export const VerificationBadge = ({ status }) => {
  const info = VERIFICATION[status] || VERIFICATION.pending;
  return (
    <span className={`badge badge-${info.tone}`}>
      <Icon name={info.icon} />
      {info.label}
    </span>
  );
};

/* Empty state block */
export const EmptyState = ({ icon = "inbox", title, text, action, compact = false }) => (
  <div className={`empty-state ${compact ? "compact" : ""}`}>
    <div className="empty-icon">
      <Icon name={icon} />
    </div>
    {title && <h3>{title}</h3>}
    {text && <p>{text}</p>}
    {action}
  </div>
);

/* Copy-to-clipboard button */
export const CopyButton = ({ value, label = "Address" }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyText(value);
    if (ok) {
      setCopied(true);
      toast.success(`${label} copied to clipboard.`, { autoClose: 1800 });
      setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error("Your browser blocked clipboard access. Please copy it manually.");
    }
  };

  return (
    <button
      type="button"
      className="copy-btn"
      onClick={handleCopy}
      title={`Copy ${label.toLowerCase()}`}
      aria-label={`Copy ${label.toLowerCase()}`}
    >
      <Icon name={copied ? "check" : "content_copy"} />
    </button>
  );
};

/* Wallet / contract address with copy + Etherscan link */
export const AddressChip = ({ address, link = true, label = "Address" }) => {
  if (!address) return null;
  return (
    <span className="address-chip">
      {link ? (
        <a href={explorerAddress(address)} target="_blank" rel="noopener noreferrer" title={address}>
          {shortAddress(address)}
        </a>
      ) : (
        <span title={address}>{shortAddress(address)}</span>
      )}
      <CopyButton value={address} label={label} />
    </span>
  );
};

/* Confirmation dialog (used for delete) */
export const ConfirmDialog = ({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && !loading && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div className="modal-overlay" onClick={() => !loading && onCancel()}>
      <div
        className="modal confirm-modal"
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`confirm-icon ${danger ? "danger" : ""}`}>
          <Icon name={danger ? "delete_forever" : "help"} size={26} />
        </div>
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="confirm-actions">
          <button className="btn btn-secondary" onClick={onCancel} disabled={loading}>
            Cancel
          </button>
          <button
            className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? <span className="spinner spinner-sm" /> : null}
            {loading ? "Please wait..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

/* Full-page loader */
export const PageLoader = ({ text = "Loading..." }) => (
  <div className="loading-state">
    <div className="spinner" />
    <p>{text}</p>
  </div>
);
