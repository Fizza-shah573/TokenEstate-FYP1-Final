import React from "react";
import { Link } from "react-router-dom";
import { BrandLogo, Icon } from "../common";
import { useAuth } from "../../context/AuthContext";
import { SEPOLIA_EXPLORER } from "../../utils/format";
import "./Footer.css";

const Footer = () => {
  const { user } = useAuth();
  const isUser = user?.role === "user";

  return (
  <footer className="footer">
    <div className="footer-inner">
      <div className="footer-brand">
        <BrandLogo size="sm" />
        <p>
          Blockchain-based real estate tokenization platform. Final Year Project (BSCS) by
          Fizza Syed &amp; Sinzal Saleem. Smart contracts run on the Ethereum Sepolia Testnet.
        </p>
      </div>

      <nav className="footer-links">
        <Link to="/">Marketplace</Link>
        {isUser && <Link to="/profile">{user.accountType === "owner" ? "My Properties" : "My Profile"}</Link>}
        {!user && <Link to="/login">Log In</Link>}
        <a href={SEPOLIA_EXPLORER} target="_blank" rel="noopener noreferrer">
          Sepolia Explorer
          <Icon name="north_east" size={14} />
        </a>
      </nav>
    </div>

    <div className="footer-bottom">
      <span>© {new Date().getFullYear()} TokenEstate</span>
      <span className="footer-badges">
        <span>
          <Icon name="verified" size={15} /> ERC-20 Tokens
        </span>
        <span>
          <Icon name="lock" size={15} /> MetaMask Authentication
        </span>
      </span>
    </div>
  </footer>
  );
};

export default Footer;
