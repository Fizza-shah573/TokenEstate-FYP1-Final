// Step 2 of login (2-factor authentication): the 6-digit code sent by email
import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { clearOtpChallenge, readOtpChallenge, saveOtpChallenge, useAuth } from "../../context/AuthContext";
import { resendOtp, verifyOtp } from "../../services/api";
import { Icon } from "../../components/common";
import { homeFor } from "../../utils/validation";
import AuthLayout from "../AdminLogin/AuthLayout";

const RESEND_SECONDS = 60;

const VerifyOtp = () => {
  const { user, completeLogin } = useAuth();
  const navigate = useNavigate();
  const [challenge, setChallenge] = useState(() => readOtpChallenge());
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);
  const inputRef = useRef(null);
  const finishing = useRef(false); // true once the code is accepted

  // No pending login (opened directly, or already finished) → back to login
  useEffect(() => {
    if (finishing.current) return;
    if (user) navigate(homeFor(user), { replace: true });
    else if (!challenge?.otpToken) navigate("/login", { replace: true });
  }, [user, challenge, navigate]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Countdown for the "Resend code" button
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const restart = (message) => {
    clearOtpChallenge();
    toast.error(message || "Please log in again.");
    navigate("/login", { replace: true });
  };

  const handleChange = (e) => {
    setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (code.length !== 6) {
      setError("Please enter all 6 digits of the code.");
      return;
    }

    setLoading(true);
    try {
      const res = await verifyOtp(challenge.otpToken, code);
      finishing.current = true;
      const loggedIn = completeLogin(res.data);
      toast.success(`Welcome${loggedIn.name ? `, ${loggedIn.name}` : ""}!`);
      navigate(challenge.from || homeFor(loggedIn), { replace: true });
    } catch (err) {
      if (!err.response) {
        toast.error("Cannot reach the TokenEstate server. Please make sure the backend is running.");
      } else if (err.response.data?.restart) {
        restart(err.response.data.message);
      } else {
        setError(err.response.data?.message || "Incorrect code. Please try again.");
        setCode("");
        inputRef.current?.focus();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      const res = await resendOtp(challenge.otpToken);
      const next = { ...challenge, ...res.data };
      saveOtpChallenge(next);
      setChallenge(next);
      setCooldown(RESEND_SECONDS);
      setCode("");
      setError("");
      toast.success(`A new code was sent to ${res.data.email}.`);
    } catch (err) {
      if (!err.response) toast.error("Cannot reach the TokenEstate server.");
      else if (err.response.data?.restart) restart(err.response.data.message);
      else {
        if (err.response.data?.retryAfter) setCooldown(err.response.data.retryAfter);
        toast.error(err.response.data?.message || "Could not send a new code.");
      }
    } finally {
      setResending(false);
    }
  };

  if (!challenge?.otpToken || user) return null;

  return (
    <AuthLayout>
      <div className="auth-card">
        <span className="auth-label">2-Step Verification</span>
        <h1 className="auth-title">Check your email</h1>
        <p className="auth-subtitle">
          We sent a 6-digit code to <b className="text-primary">{challenge.email}</b>. It expires in{" "}
          {challenge.expiresInMinutes || 10} minutes.
        </p>

        <form onSubmit={handleSubmit} noValidate className="auth-form">
          <div className="field">
            <label className="field-label" htmlFor="otp">
              Verification Code
              <span className="hint mono">{code.length}/6</span>
            </label>
            <div className={`input-wrap ${error ? "has-error" : ""}`}>
              <Icon name="pin" />
              <input
                ref={inputRef}
                id="otp"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={handleChange}
                placeholder="••••••"
                className="mono"
                style={{ fontSize: 22, letterSpacing: "0.5em" }}
              />
            </div>
            {error && (
              <span className="field-error">
                <Icon name="error" />
                {error}
              </span>
            )}
          </div>

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner spinner-sm" />
                Verifying...
              </>
            ) : (
              <>
                Verify &amp; Log In
                <Icon name="arrow_forward" />
              </>
            )}
          </button>
        </form>

        <div className="auth-divider">
          <span>Didn't get the code? Check your spam folder</span>
        </div>

        <button
          type="button"
          className="btn btn-outline btn-lg btn-block"
          onClick={handleResend}
          disabled={resending || cooldown > 0}
        >
          <Icon name="forward_to_inbox" />
          {cooldown > 0 ? `Resend code in ${cooldown}s` : resending ? "Sending..." : "Resend code"}
        </button>

        <p className="auth-switch">
          Wrong account?{" "}
          <Link to="/login" onClick={clearOtpChallenge}>
            Back to login
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
};

export default VerifyOtp;
