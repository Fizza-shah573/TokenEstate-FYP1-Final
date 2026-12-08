import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { saveOtpChallenge, useAuth } from "../../context/AuthContext";
import { loginUser } from "../../services/api";
import WalletConnectModal from "../../components/WalletConnectModal/WalletConnectModal";
import { Icon, MetaMaskLogo } from "../../components/common";
import { homeFor, validateEmail } from "../../utils/validation";
import AuthLayout from "./AuthLayout";

// One login page for the admin, investors and property owners.
// Step 1: email + password here. Step 2: 6-digit email code on /verify-otp.
const AdminLogin = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: location.state?.email || "", password: "" });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);

  // Already logged in → go straight to the right page
  useEffect(() => {
    if (user) navigate(homeFor(user), { replace: true });
  }, [user, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    if (errors[name]) setErrors((er) => ({ ...er, [name]: "" }));
  };

  const validate = () => {
    const next = {};
    const emailErr = validateEmail(form.email);
    if (emailErr) next.email = emailErr;
    if (!form.password) next.password = "Please enter your password.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const goToCodeStep = (data) => {
    saveOtpChallenge({ ...data, from: location.state?.from || null });
    toast.info(`We sent a 6-digit code to ${data.email}.`);
    navigate("/verify-otp");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      toast.error("Please fix the highlighted fields.");
      return;
    }

    setLoading(true);
    try {
      const res = await loginUser({ email: form.email.trim(), password: form.password });
      goToCodeStep(res.data);
    } catch (err) {
      if (!err.response) {
        toast.error("Cannot reach the TokenEstate server. Please make sure the backend is running.");
      } else {
        const msg = err.response.data?.message || "Login failed. Please try again.";
        const field = err.response.data?.field;
        if (field === "email" || field === "password") setErrors({ [field]: msg });
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card">
        <span className="auth-label">Welcome to TokenEstate</span>
        <h1 className="auth-title">Welcome back</h1>
        <p className="auth-subtitle">Log in to your investor, property owner or admin account.</p>

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="field">
            <label className="field-label" htmlFor="email">
              Email Address
            </label>
            <div className={`input-wrap ${errors.email ? "has-error" : ""}`}>
              <Icon name="mail" />
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={handleChange}
                placeholder="name@example.com"
              />
            </div>
            {errors.email && (
              <span className="field-error">
                <Icon name="error" />
                {errors.email}
              </span>
            )}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="password">
              Password
            </label>
            <div className={`input-wrap ${errors.password ? "has-error" : ""}`}>
              <Icon name="lock" />
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={form.password}
                onChange={handleChange}
                placeholder="Enter your password"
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
            {errors.password && (
              <span className="field-error">
                <Icon name="error" />
                {errors.password}
              </span>
            )}
          </div>

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner spinner-sm" />
                Signing in...
              </>
            ) : (
              <>
                Log In
                <Icon name="arrow_forward" />
              </>
            )}
          </button>
        </form>

        <div className="auth-divider">
          <span>Wallet already linked? Log in with it</span>
        </div>

        <button type="button" className="btn btn-outline btn-lg btn-block auth-metamask" onClick={() => setWalletOpen(true)}>
          <MetaMaskLogo size={22} />
          Connect with MetaMask
        </button>

        <p className="auth-switch">
          Don't have an account? <Link to="/register">Sign up</Link>
        </p>
      </div>

      {walletOpen && <WalletConnectModal onClose={() => setWalletOpen(false)} from={location.state?.from || null} />}
    </AuthLayout>
  );
};

export default AdminLogin;
