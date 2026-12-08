import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { saveOtpChallenge, useAuth } from "../../context/AuthContext";
import { Icon, MetaMaskLogo } from "../common";
import { METAMASK_DOWNLOAD_URL } from "../../utils/format";
import "./WalletConnectModal.css";

/**
 * Log in with a MetaMask wallet that is already linked to a TokenEstate account.
 * After signing, the user still enters the 6-digit email code (2-factor login).
 * from: page to return to after the full login (optional)
 */
const WalletConnectModal = ({ onClose, from = null }) => {
  const { startWalletLogin } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1); // 1 = Connect, 2 = Verify, 3 = Ready
  const [connecting, setConnecting] = useState(false);
  const hasMetaMask = typeof window !== "undefined" && !!window.ethereum;

  // Close on Escape (only while not mid-connection)
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !connecting && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [connecting, onClose]);

  const handleConnect = async () => {
    if (!hasMetaMask) {
      toast.error("MetaMask is not installed. Please install the MetaMask browser extension, then refresh this page.");
      return;
    }

    setConnecting(true);
    try {
      setStep(2);
      const challenge = await startWalletLogin();
      setStep(3);
      saveOtpChallenge({ ...challenge, from });
      toast.success(`Wallet verified! We sent a 6-digit code to ${challenge.email}.`);
      setTimeout(() => {
        onClose();
        navigate("/verify-otp");
      }, 700);
    } catch (err) {
      setStep(1);
      toast.error(err.message || "Failed to connect wallet. Please try again.");
    } finally {
      setConnecting(false);
    }
  };

  const steps = [
    { n: 1, label: "Connect" },
    { n: 2, label: "Verify" },
    { n: 3, label: "Email code" },
  ];

  return (
    <div className="modal-overlay" onClick={() => !connecting && onClose()}>
      <div
        className="modal wcm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wcm-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="icon-btn modal-close" onClick={onClose} disabled={connecting} aria-label="Close">
          <Icon name="close" />
        </button>

        <span className="wcm-label">Wallet Access</span>
        <h2 id="wcm-title" className="wcm-title">Connect Your Wallet</h2>
        <p className="wcm-subtitle">
          Log in with a MetaMask wallet linked to your TokenEstate account. New here? Sign up first, then link your wallet from your profile.
        </p>

        <div className="wcm-wallet-card">
          <div className="wcm-fox">
            <MetaMaskLogo size={52} />
          </div>
          <div className="wcm-wallet-info">
            <span className="wcm-wallet-name">MetaMask</span>
            <span className="wcm-wallet-desc">
              {hasMetaMask ? "Browser extension detected" : "Extension not detected"}
            </span>
          </div>
          <span className={`badge ${hasMetaMask ? "badge-success" : "badge-warning"}`}>
            <span className="dot" />
            {hasMetaMask ? "Ready" : "Missing"}
          </span>
        </div>

        {hasMetaMask ? (
          <button className="btn btn-primary btn-lg btn-block" onClick={handleConnect} disabled={connecting}>
            {connecting ? (
              <>
                <span className="spinner spinner-sm" />
                {step === 2 ? "Check MetaMask to sign..." : "Connecting..."}
              </>
            ) : (
              <>
                <MetaMaskLogo size={20} />
                Connect MetaMask
              </>
            )}
          </button>
        ) : (
          <a
            className="btn btn-primary btn-lg btn-block"
            href={METAMASK_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MetaMaskLogo size={20} />
            Install MetaMask
          </a>
        )}

        {/* Progress steps */}
        <div className="wcm-steps">
          {steps.map((s, i) => (
            <React.Fragment key={s.n}>
              <div className={`wcm-step ${step >= s.n ? "active" : ""} ${step > s.n ? "done" : ""}`}>
                <span className="wcm-step-num">
                  {step > s.n ? <Icon name="check" size={16} /> : s.n}
                </span>
                <span className="wcm-step-label">{s.label}</span>
              </div>
              {i < steps.length - 1 && <div className={`wcm-step-line ${step > s.n ? "active" : ""}`} />}
            </React.Fragment>
          ))}
        </div>

        <div className="wcm-network">
          <div className="wcm-network-left">
            <span className="wcm-network-dot" />
            <span>Sepolia Testnet</span>
          </div>
          <span className="badge badge-success">Required</span>
        </div>

        <p className="wcm-note">
          <Icon name="lock" size={14} />
          You will be asked to sign a message. Signing is free and does not send any transaction.
        </p>
      </div>
    </div>
  );
};

export default WalletConnectModal;
