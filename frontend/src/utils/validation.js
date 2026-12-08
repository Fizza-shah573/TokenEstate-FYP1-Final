// Same rules as the backend (backend/utils/validators.js)

export const EMAIL_REGEX =
  /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

export const validateEmail = (email) => {
  const value = (email || "").trim();
  if (!value) return "Please enter your email address.";
  if (value.length > 254) return "Email address is too long.";
  if (value.includes("..")) return "Email address cannot contain two dots in a row.";
  if (!EMAIL_REGEX.test(value)) return "Please enter a valid email address (example: name@domain.com).";
  return "";
};

export const NAME_REGEX = /^[A-Za-z][A-Za-z .'-]*$/;

export const validateName = (name) => {
  const value = (name || "").trim();
  if (!value) return "Please enter your full name.";
  if (!/^[A-Za-z]/.test(value)) return "Name must start with an English letter (A-Z).";
  if (value.length < 3) return "Name must be at least 3 characters long.";
  if (value.length > 50) return "Name must be 50 characters or fewer.";
  if (!NAME_REGEX.test(value)) return "Name can only contain English letters, spaces, dots, hyphens and apostrophes.";
  return "";
};

// Every character that is not a letter, number or space counts as special
export const SPECIAL_CHAR_REGEX = /[^A-Za-z0-9\s]/;

export const passwordChecks = (pw = "") => [
  { label: "At least 8 characters", met: pw.length >= 8 },
  { label: "One uppercase (A–Z)", met: /[A-Z]/.test(pw) },
  { label: "One lowercase (a–z)", met: /[a-z]/.test(pw) },
  { label: "One number (0–9)", met: /[0-9]/.test(pw) },
  { label: "One special (!@#$…)", met: SPECIAL_CHAR_REGEX.test(pw) },
];

export const passwordError = (pw = "") => {
  if (!pw) return "Please create a password.";
  if (pw.length < 8) return `Password is too short, add ${8 - pw.length} more character${8 - pw.length > 1 ? "s" : ""}.`;
  if (/\s/.test(pw)) return "Password cannot contain spaces.";
  const missing = passwordChecks(pw)
    .slice(1)
    .filter((c) => !c.met)
    .map((c) => c.label.replace(/^One /, "").toLowerCase());
  if (missing.length) return `Password still needs: ${missing.join(", ")}.`;
  return "";
};

export const ACCOUNT_TYPES = [
  { value: "investor", label: "Investor", icon: "account_balance_wallet", text: "Buy fractions of verified properties" },
  { value: "owner", label: "Property Owner", icon: "real_estate_agent", text: "List your property for tokenization" },
];

export const accountTypeLabel = (t) => (t === "owner" ? "Property Owner" : "Investor");

export const VERIFICATION = {
  pending: { label: "Pending verification", tone: "warning", icon: "hourglass_top" },
  verified: { label: "Verified", tone: "success", icon: "verified" },
  approved: { label: "Approved", tone: "success", icon: "verified" },
  rejected: { label: "Rejected", tone: "error", icon: "block" },
};

// Where each kind of account lands after logging in
export const homeFor = (user) => {
  if (!user) return "/";
  if (user.role === "admin") return "/admin/dashboard";
  return "/profile";
};

// ─── Email domain dropdown ────────────────────────────────────────────────
// Domains shown in the signup dropdown (the first one is selected by default)
export const EMAIL_DOMAINS = [
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "live.com",
  "protonmail.com",
  "szabist.pk",
];
export const OTHER_DOMAIN = "__other__"; // the "Other..." option

// Real domains that look close to the ones above: they must never be "corrected"
const SAFE_DOMAINS = [
  "ymail.com", "googlemail.com", "rocketmail.com", "mail.com", "email.com", "gmx.com",
  "gmx.net", "me.com", "mac.com", "pm.me", "proton.me", "aol.com", "msn.com", "yandex.com",
  "zoho.com", "yahoo.co.uk", "yahoo.co.in", "yahoo.com.pk", "hotmail.co.uk", "live.co.uk",
  "outlook.com.pk", "szabist.edu.pk", "qq.com",
];

// Counts the single-letter edits needed to turn word a into word b (swapped letters count as 1)
const editDistance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
};

// "gml.com" -> "gmail.com". Returns the matching listed domain, or "" if nothing is close.
export const closestEmailDomain = (typed) => {
  const domain = (typed || "").trim().toLowerCase();
  if (!domain) return "";
  if (EMAIL_DOMAINS.includes(domain)) return domain;
  if (SAFE_DOMAINS.includes(domain)) return "";
  let best = null;
  for (const candidate of EMAIL_DOMAINS) {
    const limit = candidate.length >= 9 ? 2 : 1;
    const dist = editDistance(domain, candidate);
    if (dist <= limit && (!best || dist < best.dist)) best = { candidate, dist };
  }
  return best ? best.candidate : "";
};