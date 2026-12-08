// Shared helpers used across TokenEstate pages

// Backend origin (without /api) — used for image URLs served from /uploads
export const API_ORIGIN = (
  process.env.REACT_APP_API_URL || "http://localhost:5000/api"
).replace(/\/api\/?$/, "");

// Official MetaMask fox logo
export const METAMASK_LOGO =
  "https://upload.wikimedia.org/wikipedia/commons/3/36/MetaMask_Fox.svg";

export const METAMASK_DOWNLOAD_URL = "https://metamask.io/download/";
// Block explorer for address / tx links. Leave REACT_APP_EXPLORER_URL empty for Sepolia.
// For a local Hardhat node there is no explorer, so links will not open.
export const SEPOLIA_EXPLORER = (process.env.REACT_APP_EXPLORER_URL || "https://sepolia.etherscan.io").replace(/\/$/, "");

export const PROPERTY_TYPES = [
  { value: "residential", label: "Residential", icon: "home" },
  { value: "commercial", label: "Commercial", icon: "apartment" },
  { value: "industrial", label: "Industrial", icon: "factory" },
  { value: "land", label: "Land", icon: "landscape" },
];

// Values must match the backend Property model enum
export const PROPERTY_STATUSES = [
  { value: "active", label: "Active", tone: "success" },
  { value: "inactive", label: "Inactive", tone: "neutral" },
  { value: "sold_out", label: "Sold Out", tone: "warning" },
];

export const imageUrl = (path) => {
  if (!path) return null;
  if (/^(https?:|blob:|data:)/.test(path)) return path;
  return `${API_ORIGIN}${path.startsWith("/") ? "" : "/"}${path}`;
};

export const typeInfo = (value) =>
  PROPERTY_TYPES.find((t) => t.value === value) || {
    value,
    label: value ? value.charAt(0).toUpperCase() + value.slice(1) : "Property",
    icon: "domain",
  };

export const statusInfo = (value) =>
  PROPERTY_STATUSES.find((s) => s.value === value) || {
    value,
    label: value ? value.replace(/_/g, " ") : "Active",
    tone: "neutral",
  };

const toNumber = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
};

// $1,250 or compact $1.25M
export const formatUSD = (value, { compact = false, decimals } = {}) => {
  const n = toNumber(value);
  if (compact && Math.abs(n) >= 1000) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: 2,
    }).format(n);
  }
  const d = decimals ?? (Number.isInteger(n) ? 0 : 2);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  }).format(n);
};

export const formatNumber = (value) =>
  new Intl.NumberFormat("en-US").format(toNumber(value));

export const formatDate = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export const shortAddress = (address, start = 6, end = 4) => {
  if (!address) return "";
  if (address.length <= start + end + 3) return address;
  return `${address.slice(0, start)}...${address.slice(-end)}`;
};

export const totalValue = (p) => toNumber(p?.pricePerShare) * toNumber(p?.totalShares);

// Tokens offered to investors (older records without the field offer all shares)
export const sharesForSale = (p) => {
  const total = toNumber(p?.totalShares);
  const forSale = toNumber(p?.sharesForSale);
  return forSale > 0 ? Math.min(forSale, total || forSale) : total;
};

// Tokens kept by the property owner (not offered for sale)
export const retainedShares = (p) => Math.max(toNumber(p?.totalShares) - sharesForSale(p), 0);

// Tokens still available to buy
export const availableShares = (p) => Math.max(sharesForSale(p) - toNumber(p?.issuedShares), 0);

// % of the tokens offered for sale that have been sold
export const tokenizedPercent = (p) => {
  const offered = sharesForSale(p);
  if (!offered) return 0;
  const pct = (toNumber(p?.issuedShares) / offered) * 100;
  return Math.min(100, Math.round(pct * 10) / 10);
};

// % of all tokens that are offered for sale
export const forSalePercent = (p) => {
  const total = toNumber(p?.totalShares);
  if (!total) return 0;
  return Math.round((sharesForSale(p) / total) * 1000) / 10;
};

export const explorerAddress = (address) => `${SEPOLIA_EXPLORER}/address/${address}`;
export const explorerTx = (hash) => `${SEPOLIA_EXPLORER}/tx/${hash}`;

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
