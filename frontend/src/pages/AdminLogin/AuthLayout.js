// Shared full-screen layout for the Login and Sign-up pages
import React from "react";
import { Link } from "react-router-dom";
import { BrandLogo, Icon } from "../../components/common";
import "./AdminLogin.css";

const FEATURES = [
  { icon: "verified_user", title: "Admin-verified properties", text: "Every listing is registered and checked before investors see it." },
  { icon: "token", title: "ERC-20 fractional ownership", text: "Each property is divided into tokens on the Ethereum blockchain." },
  { icon: "visibility", title: "Transparent by design", text: "Token purchases are recorded on-chain with wallet address and transaction hash." },
];

const AuthLayout = ({ children }) => (
  <div className="auth-page">
    {/* Brand side */}
    <aside className="auth-brand">
      <div className="auth-brand-glow" />
      {/* Same logo as the navbar on every page */}
      <BrandLogo size="lg" />
      <h2>
        Real assets.
        <br />
        <span>Digital ownership.</span>
      </h2>
      <p className="auth-brand-sub">
        TokenEstate lets investors own fractions of verified real estate through blockchain tokens.
      </p>

      <ul className="auth-features">
        {FEATURES.map((f) => (
          <li key={f.title}>
            <span className="auth-feature-icon">
              <Icon name={f.icon} />
            </span>
            <div>
              <b>{f.title}</b>
              <p>{f.text}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="auth-brand-foot">
        <span className="pulse-dot" />
        Running on Ethereum Sepolia Testnet
      </div>
    </aside>

    {/* Form side */}
    <section className="auth-form-side">
      <div className="auth-topbar">
        <span className="auth-mobile-logo">
          <BrandLogo />
        </span>
        <Link to="/" className="btn btn-ghost btn-sm">
          <Icon name="arrow_back" />
          Back to Marketplace
        </Link>
      </div>
      <div className="auth-form-wrap">{children}</div>
    </section>
  </div>
);

export default AuthLayout;


