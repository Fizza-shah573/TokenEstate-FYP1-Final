// Profile for investors and property owners:
// verification status, switch Investor <-> Property Owner, link MetaMask, owner's listings
import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { signWithMetaMask, useAuth } from "../../context/AuthContext";
import {
  deleteProperty,
  getMyHoldings,
  getMyProperties,
  getWalletLinkMessage,
  linkWallet,
  switchAccountType,
  unlinkWallet,
} from "../../services/api";
import {
  AddressChip,
  ConfirmDialog,
  EmptyState,
  Icon,
  MetaMaskLogo,
  PageLoader,
  VerificationBadge,
} from "../../components/common";
import TransactionHistory from "../../components/TransactionHistory/TransactionHistory";
import { ACCOUNT_TYPES, accountTypeLabel } from "../../utils/validation";
import { formatDate, formatNumber, formatUSD, imageUrl } from "../../utils/format";
import "../AdminDashboard/AdminDashboard.css";
import "./Profile.css";

const STATUS_TEXT = {
  pending:
    "The admin hasn't verified your account yet. You can browse the marketplace, but investing and listing properties unlock after verification.",
  verified: "Your account is verified by the admin. All features for your account type are available.",
  rejected: "The admin did not verify your account. You can browse the marketplace, but you cannot invest or list properties.",
};

const Profile = () => {
  const { user, updateUser, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [switching, setSwitching] = useState(false);
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [checking, setChecking] = useState(false);
  const [listings, setListings] = useState([]);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Tokens held on-chain by this user's linked wallet (FYP-2 Mid)
  const [holdings, setHoldings] = useState([]);
  const [holdingsBusy, setHoldingsBusy] = useState(false);

  const isOwner = user?.accountType === "owner";
  const verified = user?.verificationStatus === "verified";
  const otherType = isOwner ? "investor" : "owner";

  // Pick up a new verification decision from the admin when the page opens
  useEffect(() => {
    refreshUser().catch(() => {});
  }, [refreshUser]);

  const loadListings = useCallback(async () => {
    setListingsLoading(true);
    try {
      const res = await getMyProperties();
      setListings(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not load your properties.");
    } finally {
      setListingsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOwner) loadListings();
  }, [isOwner, loadListings]);

  const loadHoldings = useCallback(async () => {
    setHoldingsBusy(true);
    try {
      const res = await getMyHoldings();
      setHoldings(res.data.holdings || []);
    } catch {
      setHoldings([]);
    } finally {
      setHoldingsBusy(false);
    }
  }, []);

  useEffect(() => {
    if (user?.walletAddress) loadHoldings();
  }, [user?.walletAddress, loadHoldings]);

  const checkStatus = async () => {
    setChecking(true);
    try {
      const fresh = await refreshUser();
      toast.info(`Account status: ${fresh.verificationStatus}.`);
    } catch {
      toast.error("Could not check your status. Please try again.");
    } finally {
      setChecking(false);
    }
  };

  const handleSwitch = async () => {
    setSwitching(true);
    try {
      const res = await switchAccountType(otherType);
      updateUser(res.data.user);
      toast.success(res.data.message);
      setConfirmSwitch(false);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not change your account type.");
    } finally {
      setSwitching(false);
    }
  };

  const handleLink = async () => {
    setWalletBusy(true);
    try {
      const { walletAddress, signature } = await signWithMetaMask(async () => {
        const res = await getWalletLinkMessage();
        return res.data.message;
      });
      const res = await linkWallet(walletAddress, signature);
      updateUser(res.data.user);
      toast.success("Wallet linked. You can now also log in with MetaMask.");
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || "Could not link the wallet.");
    } finally {
      setWalletBusy(false);
    }
  };

  const handleUnlink = async () => {
    setWalletBusy(true);
    try {
      const res = await unlinkWallet();
      updateUser(res.data.user);
      toast.success("Wallet unlinked from your account.");
      setConfirmUnlink(false);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not unlink the wallet.");
    } finally {
      setWalletBusy(false);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteProperty(toDelete._id);
      setListings((l) => l.filter((p) => p._id !== toDelete._id));
      toast.success(`"${toDelete.name}" was deleted.`);
      setToDelete(null);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not delete the property.");
    } finally {
      setDeleting(false);
    }
  };

  if (!user) return <PageLoader text="Loading your profile..." />;

  return (
    <div className="page">
      <div className="container">
        {/* Header */}
        <div className="page-header">
          <div>
            <div className="breadcrumb">
              <span>My Account</span>
              <span>/</span>
              <span className="current">Profile</span>
            </div>
            <h1>{user.name}</h1>
            <p className="mono">{user.email}</p>
          </div>
          <div className="page-header-actions">
            {isOwner ? (
              <button
                className="btn btn-primary btn-lg"
                onClick={() => navigate("/owner/add-property")}
                disabled={!verified}
                title={verified ? "List a new property" : "Available after the admin verifies your account"}
              >
                <Icon name="add_business" />
                List Property
              </button>
            ) : (
              <Link to="/" className="btn btn-primary btn-lg">
                <Icon name="storefront" />
                Browse Properties
              </Link>
            )}
          </div>
        </div>

        {/* Verification status */}
        <section className={`panel profile-status is-${user.verificationStatus}`}>
          <div className="profile-status-text">
            <div className="panel-icon">
              <Icon name="admin_panel_settings" />
            </div>
            <div>
              <VerificationBadge status={user.verificationStatus} />
              <p>{STATUS_TEXT[user.verificationStatus] || STATUS_TEXT.pending}</p>
              {user.verificationStatus === "rejected" && user.rejectionReason && (
                <span className="profile-reason">Reason: {user.rejectionReason}</span>
              )}
            </div>
          </div>
          {user.verificationStatus !== "verified" && (
            <button className="btn btn-secondary btn-sm" onClick={checkStatus} disabled={checking}>
              <Icon name="refresh" />
              {checking ? "Checking..." : "Check status"}
            </button>
          )}
        </section>

        <div className="profile-grid">
          {/* Account type */}
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="accent-bar" />
                <div>
                  <h2>Account Type</h2>
                  <p>You are currently {isOwner ? "a Property Owner" : "an Investor"}.</p>
                </div>
              </div>
            </div>

            <div className="profile-types">
              {ACCOUNT_TYPES.map((t) => (
                <div key={t.value} className={`profile-type ${user.accountType === t.value ? "current" : ""}`}>
                  <Icon name={t.icon} />
                  <b>
                    {t.label}
                    {user.accountType === t.value ? " (current)" : ""}
                  </b>
                  <span>{t.text}</span>
                </div>
              ))}
            </div>

            <button className="btn btn-outline btn-block" onClick={() => setConfirmSwitch(true)}>
              <Icon name="swap_horiz" />
              Switch to {accountTypeLabel(otherType)}
            </button>
          </section>

          {/* Wallet */}
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="accent-bar" />
                <div>
                  <h2>MetaMask Wallet</h2>
                  <p>Link a wallet to invest later and to log in with MetaMask.</p>
                </div>
              </div>
            </div>

            <div className="profile-wallet">
              <MetaMaskLogo size={36} />
              <div className="profile-wallet-text">
                {user.walletAddress ? (
                  <>
                    <AddressChip address={user.walletAddress} label="Wallet address" />
                    <span>Linked to your account</span>
                  </>
                ) : (
                  <>
                    <b>No wallet linked</b>
                    <span>Signing to link a wallet is free and sends no transaction.</span>
                  </>
                )}
              </div>
            </div>

            {user.walletAddress ? (
              <button className="btn btn-secondary btn-block" onClick={() => setConfirmUnlink(true)} disabled={walletBusy}>
                <Icon name="link_off" />
                Unlink Wallet
              </button>
            ) : (
              <button className="btn btn-primary btn-block" onClick={handleLink} disabled={walletBusy}>
                {walletBusy ? <span className="spinner spinner-sm" /> : <MetaMaskLogo size={18} />}
                {walletBusy ? "Check MetaMask..." : "Link MetaMask Wallet"}
              </button>
            )}
          </section>
        </div>

        {/* Tokens this wallet holds on-chain (FYP-2 Mid) */}
        {user.walletAddress && holdings.length > 0 && (
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="accent-bar" />
                <div>
                  <h2>{isOwner ? "My Retained Tokens" : "My Property Tokens"}</h2>
                  <p>Tokens held by your linked wallet, read live from the blockchain.</p>
                </div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={loadHoldings} disabled={holdingsBusy}>
                <Icon name="refresh" />
                Refresh
              </button>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Property</th>
                    <th>Tokens</th>
                    <th>Share</th>
                    <th>Contract</th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map((h) => (
                    <tr key={h.contractAddress}>
                      <td>
                        <Link to={`/property/${h.property._id}`} className="reg-name">
                          {h.property.name}
                        </Link>
                      </td>
                      <td className="mono">
                        {formatNumber(h.balance)} {h.tokenSymbol}
                      </td>
                      <td className="mono">{h.ownershipPercent}%</td>
                      <td>
                        <AddressChip address={h.contractAddress} link={false} label="Contract address" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Every movement of tokens for this wallet, rebuilt from contract events */}
        <TransactionHistory wallet={user?.walletAddress} />

        {/* Owner's listings */}
        {isOwner && (
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="accent-bar" />
                <div>
                  <h2>My Properties</h2>
                  <p>Listings you submitted. The admin verifies each one before investors can see it.</p>
                </div>
              </div>
            </div>

            {listingsLoading ? (
              <PageLoader text="Loading your properties..." />
            ) : listings.length === 0 ? (
              <EmptyState
                icon="domain_add"
                title="You haven't listed any property yet"
                text={
                  verified
                    ? "List your first property. It will appear on the marketplace after the admin approves it."
                    : "You can list properties once the admin verifies your account."
                }
                action={
                  verified ? (
                    <Link to="/owner/add-property" className="btn btn-primary">
                      <Icon name="add" />
                      List your first property
                    </Link>
                  ) : null
                }
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table registry-table">
                  <thead>
                    <tr>
                      <th>Property</th>
                      <th>Location</th>
                      <th>Price / Token</th>
                      <th>Verification</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listings.map((p) => (
                      <tr key={p._id}>
                        <td>
                          <div className="reg-prop">
                            <div className="reg-thumb">
                              {p.images?.[0] ? <img src={imageUrl(p.images[0])} alt="" /> : <Icon name="apartment" />}
                            </div>
                            <div className="reg-prop-text">
                              <Link to={`/property/${p._id}`} className="reg-name">
                                {p.name}
                              </Link>
                              <span className="mono text-faint">Submitted {formatDate(p.createdAt)}</span>
                            </div>
                          </div>
                        </td>
                        <td className="text-muted">{p.location}</td>
                        <td className="mono">{formatUSD(p.pricePerShare)}</td>
                        <td>
                          <VerificationBadge status={p.verificationStatus || "approved"} />
                          {p.verificationStatus === "rejected" && p.rejectionReason && (
                            <span className="profile-reason">{p.rejectionReason}</span>
                          )}
                        </td>
                        <td>
                          <div className="reg-actions">
                            <button className="icon-btn" onClick={() => navigate(`/property/${p._id}`)} title="View">
                              <Icon name="visibility" />
                            </button>
                            <button
                              className="icon-btn"
                              onClick={() => navigate(`/owner/edit-property/${p._id}`)}
                              disabled={!verified}
                              title="Edit"
                            >
                              <Icon name="edit" />
                            </button>
                            <button className="icon-btn danger" onClick={() => setToDelete(p)} title="Delete">
                              <Icon name="delete" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <p className="profile-note">
          <Icon name="info" size={14} />
          Member since {formatDate(user.createdAt)}.
        </p>
      </div>


      <ConfirmDialog
        open={confirmSwitch}
        title={`Switch to ${accountTypeLabel(otherType)}?`}
        message={
          otherType === "owner"
            ? "As a Property Owner you can list properties for the admin to verify. You can switch back to Investor at any time."
            : "As an Investor you can buy property tokens. Your submitted listings stay as they are. You can switch back at any time."
        }
        confirmLabel={`Switch to ${accountTypeLabel(otherType)}`}
        loading={switching}
        onConfirm={handleSwitch}
        onCancel={() => setConfirmSwitch(false)}
      />

      <ConfirmDialog
        open={confirmUnlink}
        danger
        title="Unlink this wallet?"
        message="You won't be able to log in with this MetaMask wallet until you link it again."
        confirmLabel="Unlink Wallet"
        loading={walletBusy}
        onConfirm={handleUnlink}
        onCancel={() => setConfirmUnlink(false)}
      />

      <ConfirmDialog
        open={!!toDelete}
        danger
        title="Delete this property?"
        message={toDelete ? `"${toDelete.name}" and all of its images will be permanently removed. This cannot be undone.` : ""}
        confirmLabel="Delete Property"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};

export default Profile;
