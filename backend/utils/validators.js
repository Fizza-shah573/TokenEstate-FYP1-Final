// Shared validation rules (the frontend uses the same rules in src/utils/validation.js)

// Real email format: name@domain.tld (TLD at least 2 letters, no spaces, no ".." )
const EMAIL_REGEX =
  /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

const validateEmail = (email) => {
  if (typeof email !== "string" || !email.trim()) return "Please enter your email address.";
  const value = email.trim();
  if (value.length > 254) return "Email address is too long.";
  if (value.includes("..")) return "Email address cannot contain two dots in a row.";
  if (!EMAIL_REGEX.test(value)) return "Please enter a valid email address (example: name@domain.com).";
  return null;
};

// Must start with an English letter; then letters, spaces, dots, hyphens, apostrophes
const NAME_REGEX = /^[A-Za-z][A-Za-z .'-]*$/;

const validateName = (name) => {
  if (typeof name !== "string" || !name.trim()) return "Please enter your full name.";
  const value = name.trim();
  if (!/^[A-Za-z]/.test(value)) return "Name must start with an English letter (A-Z).";
  if (value.length < 3) return "Name must be at least 3 characters long.";
  if (value.length > 50) return "Name must be 50 characters or fewer.";
  if (!NAME_REGEX.test(value)) return "Name can only contain English letters, spaces, dots, hyphens and apostrophes.";
  return null;
};

// Any character that is not a letter, digit or whitespace counts as special
// (covers ! @ # $ % ^ & * ( ) _ + - = [ ] { } ; ' : " \ | , . < > / ? ` ~ and every other symbol)
const SPECIAL_CHAR_REGEX = /[^A-Za-z0-9\s]/;

// No maximum length. Every character is used when hashing (see utils/password.js).
const validatePassword = (password) => {
  const errors = [];
  if (typeof password !== "string" || !password) return ["Please create a password."];
  if (password.length < 8) errors.push("Password must be at least 8 characters long.");
  if (/\s/.test(password)) errors.push("Password cannot contain spaces.");
  if (!/[A-Z]/.test(password)) errors.push("Password must contain at least one uppercase letter (A-Z).");
  if (!/[a-z]/.test(password)) errors.push("Password must contain at least one lowercase letter (a-z).");
  if (!/[0-9]/.test(password)) errors.push("Password must contain at least one number (0-9).");
  if (!SPECIAL_CHAR_REGEX.test(password)) errors.push("Password must contain at least one special character (for example ! @ # ~ ` ^).");
  return errors;
};

const ACCOUNT_TYPES = ["investor", "owner"];

module.exports = { validateEmail, validateName, validatePassword, ACCOUNT_TYPES };
