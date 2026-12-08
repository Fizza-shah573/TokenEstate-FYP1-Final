import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import { registerUser } from "../../services/api";
import { Icon } from "../../components/common";
import {
  ACCOUNT_TYPES,
  EMAIL_DOMAINS,
  OTHER_DOMAIN,
  closestEmailDomain,
  homeFor,
  passwordChecks,
  passwordError,
  validateEmail,
  validateName,
} from "../../utils/validation";
import AuthLayout from "../AdminLogin/AuthLayout";

const STRENGTH_COLORS = ["#ef4444", "#f97316", "#f59e0b", "#84cc16", "#4edea3"];
const STRENGTH_LABELS = ["Very weak", "Weak", "Fair", "Good", "Strong"];

// Sign-up for investors and property owners (there is no admin sign-up)
const AdminRegister = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", accountType: "investor", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  // Each eye button controls only its own field
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  // The email is built from three parts: name + "@" + domain (picked from the dropdown)
  const [emailLocal, setEmailLocal] = useState("");
  const [domainChoice, setDomainChoice] = useState(EMAIL_DOMAINS[0]);
  const [customDomain, setCustomDomain] = useState("");
  const domainRef = useRef(null);

  useEffect(() => {
    if (user) navigate(homeFor(user), { replace: true });
  }, [user, navigate]);

  const pw = form.password;
  const checks = passwordChecks(pw);
  const metCount = checks.filter((c) => c.met).length;
  const allMet = metCount === checks.length;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    if (errors[name]) setErrors((er) => ({ ...er, [name]: "" }));
  };

  // Rebuilds form.email from the three parts, so validate() and submit work unchanged
  const updateEmail = (local, choice, custom) => {
    setEmailLocal(local);
    setDomainChoice(choice);
    setCustomDomain(custom);
    const domain = choice === OTHER_DOMAIN ? custom : choice;
    setForm((f) => ({ ...f, email: local ? `${local}@${domain}` : "" }));
    if (errors.email) setErrors((er) => ({ ...er, email: "" }));
  };

  // Typing in the name box. Typing "@" jumps to the dropdown; pasting/auto-filling
  // a full email fixes the domain (abc@gml.com -> abc + gmail.com)
  const handleLocalChange = (e) => {
    const raw = e.target.value.replace(/\s/g, "");
    const at = raw.indexOf("@");
    if (at === -1) {
      updateEmail(raw, domainChoice, customDomain);
      return;
    }
    const local = raw.slice(0, at);
    const typed = raw.slice(at + 1).replace(/@/g, "").toLowerCase();
    if (!typed) {
      updateEmail(local, domainChoice, customDomain);
      if (domainRef.current) domainRef.current.focus();
      return;
    }
    const match = closestEmailDomain(typed);
    if (match) updateEmail(local, match, "");
    else updateEmail(local, OTHER_DOMAIN, typed);
  };

  const handleDomainChange = (e) => {
    const choice = e.target.value;
    updateEmail(emailLocal, choice, choice === OTHER_DOMAIN ? customDomain : "");
  };

  const handleCustomDomainChange = (e) => {
    updateEmail(emailLocal, OTHER_DOMAIN, e.target.value.replace(/[\s@]/g, "").toLowerCase());
  };

  // A misspelled custom domain (gmial.com) switches to the listed one (gmail.com)
  const handleCustomDomainBlur = () => {
    const match = closestEmailDomain(customDomain);
    if (match) updateEmail(emailLocal, match, "");
  };

  // The password must be typed again in "Confirm Password", not pasted
  const blockPaste = (e) => {
    e.preventDefault();
    toast.warn("Please type your password again. Pasting is disabled in this field.", { toastId: "no-paste" });
  };
  // Stops copying the password out of the first field
  const blockCopy = (e) => {
    e.preventDefault();
    toast.warn("Copying the password is disabled.", { toastId: "no-copy" });
  };

  const validate = () => {
    const next = {};
    const nameErr = validateName(form.name);
    if (nameErr) next.name = nameErr;

    const emailErr = validateEmail(form.email);
    if (emailErr) next.email = emailErr;

    if (!ACCOUNT_TYPES.some((t) => t.value === form.accountType)) next.accountType = "Please choose an account type.";

    const pErr = passwordError(pw);
    if (pErr) next.password = pErr;

    if (!form.confirmPassword) next.confirmPassword = "Please re-enter your password to confirm it.";
    else if (form.confirmPassword !== pw) next.confirmPassword = "Passwords do not match.";

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (!validate()) {
      toast.error("Please fix the highlighted fields before creating your account.");
      return;
    }

    setLoading(true);
    try {
      const email = form.email.trim().toLowerCase();
      await registerUser({
        name: form.name.trim(),
        email,
        accountType: form.accountType,
        password: form.password,
      });
      toast.success("Account created successfully! Please log in.");
      // After signing up, the login page appears with the email filled in
      navigate("/login", { replace: true, state: { email } });
    } catch (err) {
      if (!err.response) {
        toast.error("Cannot reach the TokenEstate server. Please make sure the backend is running.");
      } else if (err.response.status === 409) {
        setErrors({ email: "This email is already registered. Try logging in instead." });
        toast.error("This email is already registered.");
      } else {
        const msg = err.response.data?.message || "Registration failed. Please try again.";
        const field = err.response.data?.field;
        if (field) setErrors({ [field]: msg });
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const FieldError = ({ name }) =>
    errors[name] ? (
      <span className="field-error">
        <Icon name="error" />
        {errors[name]}
      </span>
    ) : null;

  return (
    <AuthLayout>
      <div className="auth-card">
        <span className="auth-label">Create Your Account</span>
        <h1 className="auth-title">Get started</h1>
        <p className="auth-subtitle">Join TokenEstate as an investor or a property owner.</p>

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="field">
            <label className="field-label" htmlFor="name">
              Full Name
            </label>
            <div className={`input-wrap ${errors.name ? "has-error" : ""}`}>
              <Icon name="person" />
              <input
                id="name"
                name="name"
                type="text"
                autoComplete="name"
                value={form.name}
                onChange={handleChange}
                placeholder="e.g. Ayesha Khan"
              />
            </div>
            <FieldError name="name" />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="email">
              Email Address
            </label>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div className={`input-wrap ${errors.email ? "has-error" : ""}`} style={{ flex: "1 1 0", minWidth: 0 }}>
                <Icon name="mail" />
                <input
                  id="email"
                  name="email"
                  type="text"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="email"
                  value={emailLocal}
                  onChange={handleLocalChange}
                  placeholder="yourname"
                />
              </div>
              <span style={{ fontWeight: 600 }}>@</span>
              <div className={`input-wrap ${errors.email ? "has-error" : ""}`} style={{ flex: "0 0 170px" }}>
                <select aria-label="Email domain" ref={domainRef} value={domainChoice} onChange={handleDomainChange}>
                  {EMAIL_DOMAINS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  <option value={OTHER_DOMAIN}>Other...</option>
                </select>
                <Icon name="expand_more" className="select-caret" />
              </div>
            </div>
            {domainChoice === OTHER_DOMAIN && (
              <div className={`input-wrap ${errors.email ? "has-error" : ""}`} style={{ marginTop: 8 }}>
                <Icon name="language" />
                <input
                  name="customDomain"
                  type="text"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={customDomain}
                  onChange={handleCustomDomainChange}
                  onBlur={handleCustomDomainBlur}
                  placeholder="your domain, e.g. company.com"
                />
              </div>
            )}
            <span className="field-help">Pick your email provider from the list, or choose "Other..." if it is not there.</span>
            <FieldError name="email" />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="accountType">
              Account Type
            </label>
            <div className={`input-wrap ${errors.accountType ? "has-error" : ""}`}>
              <Icon name={ACCOUNT_TYPES.find((t) => t.value === form.accountType)?.icon || "badge"} />
              <select
                id="accountType"
                name="accountType"
                value={form.accountType}
                onChange={handleChange}
                style={{ paddingLeft: 40 }}
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}: {t.text}
                  </option>
                ))}
              </select>
              <Icon name="expand_more" className="select-caret" />
            </div>
            <span className="field-help">You can switch between Investor and Property Owner later from your profile.</span>
            <FieldError name="accountType" />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="password">
              Password
              <span className="hint mono">{pw.length} characters</span>
            </label>
            <div className={`input-wrap ${errors.password ? "has-error" : ""}`}>
              <Icon name="lock" />
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={form.password}
                onChange={handleChange}
                onCopy={blockCopy}
                onCut={blockCopy}
                placeholder="Create a strong password"
              />
              <button
                type="button"
                className="input-action"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                <Icon name={showPassword ? "visibility_off" : "visibility"} size={18} />
              </button>
            </div>

            {pw && (
              <div className="pw-strength">
                <div className="pw-strength-bar">
                  {checks.map((_, i) => (
                    <span key={i} style={i < metCount ? { background: STRENGTH_COLORS[metCount - 1] } : undefined} />
                  ))}
                </div>
                <span style={{ color: STRENGTH_COLORS[Math.max(metCount - 1, 0)] }}>
                  {STRENGTH_LABELS[Math.max(metCount - 1, 0)]}
                </span>
              </div>
            )}

            <ul className="pw-checks">
              {checks.map((c) => (
                <li key={c.label} className={c.met ? "met" : submitted || pw ? "fail" : ""}>
                  <Icon name={c.met ? "check_circle" : "radio_button_unchecked"} />
                  {c.label}
                </li>
              ))}
            </ul>
            <FieldError name="password" />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="confirmPassword">
              Confirm Password
            </label>
            <div className={`input-wrap ${errors.confirmPassword ? "has-error" : ""}`}>
              <Icon name="lock_reset" />
              <input
                id="confirmPassword"
                name="confirmPassword"
                type={showConfirm ? "text" : "password"}
                autoComplete="off"
                value={form.confirmPassword}
                onChange={handleChange}
                onPaste={blockPaste}
                onDrop={blockPaste}
                onCopy={blockCopy}
                onCut={blockCopy}
                placeholder="Type your password again"
              />
              {form.confirmPassword && (
                <span className="input-action" aria-hidden="true">
                  <Icon
                    name={form.confirmPassword === pw ? "check_circle" : "cancel"}
                    size={18}
                    className={form.confirmPassword === pw ? "text-primary" : "text-error"}
                  />
                </span>
              )}
              <button
                type="button"
                className="input-action"
                onClick={() => setShowConfirm((s) => !s)}
                aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
              >
                <Icon name={showConfirm ? "visibility_off" : "visibility"} size={18} />
              </button>
            </div>
            <FieldError name="confirmPassword" />
          </div>

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner spinner-sm" />
                Creating account...
              </>
            ) : (
              <>
                Create Account
                <Icon name="arrow_forward" />
              </>
            )}
          </button>
          {!allMet && pw && (
            <p className="field-help" style={{ textAlign: "center" }}>
              Complete all password requirements to create your account.
            </p>
          )}
        </form>

        <p className="auth-switch">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </div>
    </AuthLayout>
  );
};

export default AdminRegister;