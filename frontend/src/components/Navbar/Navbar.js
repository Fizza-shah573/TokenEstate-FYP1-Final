import React, { useEffect, useState } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import WalletConnectModal from "../WalletConnectModal/WalletConnectModal";
import { BrandLogo, CopyButton, Icon, MetaMaskLogo } from "../common";
import { shortAddress } from "../../utils/format";
import { accountTypeLabel } from "../../utils/validation";
import "./Navbar.css";

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);

  // Close the mobile menu whenever the route changes
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const isAdmin = user?.role === "admin";
  const isUser = user?.role === "user"; // investor or property owner
  const isOwner = isUser && user.accountType === "owner";

  const handleLogout = () => {
    const wasAdmin = isAdmin;
    logout();
    toast.info("You have been logged out.");
    navigate(wasAdmin ? "/login" : "/");
  };

  const linkClass = ({ isActive }) => `nav-link ${isActive ? "active" : ""}`;
  const adminActive = location.pathname.startsWith("/admin");
  const portfolioActive = isOwner
    ? location.pathname.startsWith("/profile") || location.pathname.startsWith("/owner")
    : location.pathname.startsWith("/investor");

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <div className="navbar-left">
            <BrandLogo />

            <nav className={`nav-links ${menuOpen ? "open" : ""}`}>
              <NavLink to="/" end className={linkClass}>
                <Icon name="storefront" />
                Marketplace
              </NavLink>
              {isOwner && (
                <NavLink to="/profile" className={() => `nav-link ${portfolioActive ? "active" : ""}`}>
                  <Icon name="real_estate_agent" />
                  My Properties
                </NavLink>
              )}
              {isAdmin && (
                <NavLink
                  to="/admin/dashboard"
                  className={() => `nav-link ${adminActive ? "active" : ""}`}
                >
                  <Icon name="admin_panel_settings" />
                  Admin Console
                </NavLink>
              )}

              {/* Mobile-only auth actions */}
              <div className="nav-mobile-actions">
                {!user && (
                  <>
                    <button className="btn btn-primary btn-block" onClick={() => setWalletOpen(true)}>
                      <MetaMaskLogo size={18} />
                      Connect Wallet
                    </button>
                    <Link to="/login" className="btn btn-secondary btn-block">
                      Log In
                    </Link>
                    <Link to="/register" className="btn btn-secondary btn-block">
                      Sign Up
                    </Link>
                  </>
                )}
                {user && (
                  <button className="btn btn-secondary btn-block" onClick={handleLogout}>
                    <Icon name="logout" />
                    Log out
                  </button>
                )}
              </div>
            </nav>
          </div>

          <div className="navbar-right">
            <div className="network-pill" title="TokenEstate runs on the Ethereum Sepolia test network">
              <span className="pulse-dot" />
              <span>Sepolia Testnet</span>
            </div>

            {isUser && user.walletAddress && (
              <div className="wallet-pill">
                <MetaMaskLogo size={18} />
                <span className="mono" title={user.walletAddress}>
                  {shortAddress(user.walletAddress)}
                </span>
                <CopyButton value={user.walletAddress} label="Wallet address" />
              </div>
            )}

            {isUser && (
              <Link to="/profile" className="admin-pill" title="My profile">
                <div className="admin-avatar">
                  {(user.name || "U").trim().charAt(0).toUpperCase()}
                </div>
                <div className="admin-meta">
                  <span className="admin-name">{user.name}</span>
                  <span className="admin-role">{accountTypeLabel(user.accountType)}</span>
                </div>
              </Link>
            )}

            {isAdmin && (
              <div className="admin-pill">
                <div className="admin-avatar">
                  {(user.name || "A").trim().charAt(0).toUpperCase()}
                </div>
                <div className="admin-meta">
                  <span className="admin-name">{user.name}</span>
                  <span className="admin-role">Administrator</span>
                </div>
              </div>
            )}

            {user ? (
              <button
                className="icon-btn nav-logout"
                onClick={handleLogout}
                title="Log out"
                aria-label="Log out"
              >
                <Icon name="logout" />
              </button>
            ) : (
              <div className="nav-auth">
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Log In
                </Link>
                <button className="btn btn-primary btn-sm" onClick={() => setWalletOpen(true)}>
                  <MetaMaskLogo size={16} />
                  Connect Wallet
                </button>
              </div>
            )}

            <button
              className="icon-btn nav-toggle"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Toggle navigation menu"
            >
              <Icon name={menuOpen ? "close" : "menu"} />
            </button>
          </div>
        </div>
      </header>

      {walletOpen && <WalletConnectModal onClose={() => setWalletOpen(false)} />}
    </>
  );
};

export default Navbar;
