import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { deleteProperty, getAdminSummary, getProperties } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import TokenizeModal from "../../components/TokenizeModal/TokenizeModal";
import ChainStatusBar from "../../components/ChainStatusBar/ChainStatusBar";
import {
  AddressChip,
  ConfirmDialog,
  EmptyState,
  Icon,
  PageLoader,
  StatusBadge,
  VerificationBadge,
} from "../../components/common";
import {
  formatDate,
  formatNumber,
  formatUSD,
  imageUrl,
  sharesForSale,
  tokenizedPercent,
  totalValue,
  typeInfo,
} from "../../utils/format";
import "./AdminDashboard.css";

const AdminDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [pending, setPending] = useState(0); // users + properties waiting for verification
  const [toTokenize, setToTokenize] = useState(null); // property in the Tokenize dialog

  const fetchProperties = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await getProperties();
      setProperties(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      const msg = err.response
        ? err.response.data?.message || "The server could not return the property list."
        : "Cannot reach the TokenEstate server. Please make sure the backend is running.";
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProperties();
  }, [fetchProperties]);

  useEffect(() => {
    getAdminSummary()
      .then((res) => setPending((res.data.pendingUsers || 0) + (res.data.pendingProperties || 0)))
      .catch(() => {});
  }, []);

  const stats = useMemo(
    () => ({
      count: properties.length,
      value: properties.reduce((s, p) => s + totalValue(p), 0),
      tokens: properties.reduce((s, p) => s + Number(p.totalShares || 0), 0),
      active: properties.filter((p) => (p.status || "active") === "active").length,
      tokenized: properties.filter((p) => p.tokenizationStatus === "tokenized").length,
    }),
    [properties]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return properties;
    return properties.filter((p) =>
      [p.name, p.location, p.propertyType].some((f) => (f || "").toLowerCase().includes(q))
    );
  }, [properties, search]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteProperty(toDelete._id);
      setProperties((list) => list.filter((p) => p._id !== toDelete._id));
      toast.success(`"${toDelete.name}" has been removed from TokenEstate.`);
      setToDelete(null);
    } catch (err) {
      if (!err.response) toast.error("Cannot reach the server. The property was not deleted.");
      else if (err.response.status === 401) toast.error("Your session has expired. Please log in again.");
      else if (err.response.status === 404) {
        toast.warn("This property was already deleted.");
        setProperties((list) => list.filter((p) => p._id !== toDelete._id));
        setToDelete(null);
      } else toast.error(err.response.data?.message || "Failed to delete the property.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page admin">
      <div className="container">
        {/* Header */}
        <div className="page-header">
          <div>
            <div className="breadcrumb">
              <span>Admin Console</span>
              <span>/</span>
              <span className="current">Property Registry</span>
            </div>
            <h1>Admin Console</h1>
            <p>Review, verify and tokenize the properties that owners have listed on TokenEstate.</p>
          </div>
          <div className="page-header-actions">
            <Link to="/admin/verifications" className="btn btn-secondary btn-lg">
              <Icon name="verified_user" />
              Verification Center{pending > 0 ? ` (${pending})` : ""}
            </Link>
          </div>
        </div>

        {/* Session ribbon */}
        <div className="admin-ribbon">
          <span className="tag-live">
            <span className="pulse-dot" />
            Admin session active
          </span>
          <span className="text-muted">
            Signed in as <b>{user?.name}</b>
          </span>
          {user?.email && <span className="mono text-faint">{user.email}</span>}
        </div>

        {/* Blockchain connection (FYP-1 Final) */}
        <ChainStatusBar />

        {/* Metrics */}
        <section className="metrics-grid">
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Registered Properties</span>
              <Icon name="domain" />
            </div>
            <div className="metric-value">{formatNumber(stats.count)}</div>
            <span className="metric-note">Total listings in the registry</span>
          </div>
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Total Listed Value</span>
              <Icon name="account_balance" />
            </div>
            <div className="metric-value">{formatUSD(stats.value, { compact: true })}</div>
            <span className="metric-note">Price per token × total tokens</span>
          </div>
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Total Tokens</span>
              <Icon name="token" />
            </div>
            <div className="metric-value">{formatNumber(stats.tokens)}</div>
            <span className="metric-note">ERC-20 shares across all properties</span>
          </div>
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Active Listings</span>
              <Icon name="storefront" />
            </div>
            <div className="metric-value">{formatNumber(stats.active)}</div>
            <span className="metric-note">
              Visible to investors as Active · {formatNumber(stats.tokenized)} tokenized on-chain
            </span>
          </div>
        </section>

        {/* Registry table */}
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <span className="accent-bar" />
              <div>
                <h2>Property Registry</h2>
                <p>All properties registered on the platform, newest first.</p>
              </div>
            </div>
            {properties.length > 0 && (
              <div className="input-wrap admin-search">
                <Icon name="search" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, city or type..."
                  aria-label="Search properties"
                />
              </div>
            )}
          </div>

          {loading ? (
            <PageLoader text="Loading registry..." />
          ) : loadError ? (
            <EmptyState
              icon="cloud_off"
              title="Couldn't load the registry"
              text={loadError}
              action={
                <button className="btn btn-secondary" onClick={fetchProperties}>
                  <Icon name="refresh" />
                  Try again
                </button>
              }
            />
          ) : properties.length === 0 ? (
            <EmptyState
              icon="domain_add"
              title="No properties registered yet"
              text="Register your first property to list it on the marketplace. You'll add its details, tokenization parameters and images."
              action={
                <Link to="/admin/add-property" className="btn btn-primary">
                  <Icon name="add" />
                  Register your first property
                </Link>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              compact
              icon="search_off"
              title="No matching properties"
              text={`No property matches "${search}".`}
              action={
                <button className="btn btn-secondary btn-sm" onClick={() => setSearch("")}>
                  Clear search
                </button>
              }
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table registry-table">
                <thead>
                  <tr>
                    <th>Property</th>
                    <th>Location</th>
                    <th>Type</th>
                    <th>Price / Token</th>
                    <th>Tokens Sold</th>
                    <th>Status</th>
                    <th>Contract</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => {
                    const type = typeInfo(p.propertyType);
                    const pct = tokenizedPercent(p);
                    return (
                      <tr key={p._id}>
                        <td>
                          <div className="reg-prop">
                            <div className="reg-thumb">
                              {p.images?.[0] ? (
                                <img src={imageUrl(p.images[0])} alt="" />
                              ) : (
                                <Icon name="apartment" />
                              )}
                            </div>
                            <div className="reg-prop-text">
                              <Link to={`/property/${p._id}`} className="reg-name">
                                {p.name}
                              </Link>
                              <span className="mono text-faint">Added {formatDate(p.createdAt)}</span>
                            </div>
                          </div>
                        </td>
                        <td className="text-muted">{p.location}</td>
                        <td>
                          <span className="badge badge-neutral">
                            <Icon name={type.icon} />
                            {type.label}
                          </span>
                        </td>
                        <td className="mono">{formatUSD(p.pricePerShare)}</td>
                        <td>
                          <div className="reg-tokens">
                            <span className="mono">
                              {formatNumber(p.issuedShares || 0)} / {formatNumber(sharesForSale(p))}
                            </span>
                            <span className="reg-of-total">of {formatNumber(p.totalShares)} total</span>
                            <div className="progress progress-sm">
                              <div className="progress-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={p.status} />
                          {p.verificationStatus && p.verificationStatus !== "approved" && (
                            <div style={{ marginTop: 6 }}>
                              <VerificationBadge status={p.verificationStatus} />
                            </div>
                          )}
                        </td>
                        <td>
                          {p.tokenizationStatus === "tokenized" && p.tokenContractAddress ? (
                            <div className="reg-tokens">
                              <AddressChip address={p.tokenContractAddress} link={false} label="Contract address" />
                              {p.tokenSymbol && <span className="reg-of-total mono">{p.tokenSymbol}</span>}
                            </div>
                          ) : p.tokenizationStatus === "deploying" ? (
                            <span className="badge badge-info">
                              <span className="spinner spinner-sm" />
                              Deploying
                            </span>
                          ) : p.verificationStatus === "pending" || p.verificationStatus === "rejected" ? (
                            <span className="badge badge-neutral" title="Approve the property first">
                              Needs approval
                            </span>
                          ) : (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => setToTokenize(p)}
                              title={p.tokenizationError ? `Last attempt failed: ${p.tokenizationError}` : "Deploy smart contract"}
                            >
                              <Icon name={p.tokenizationStatus === "failed" ? "replay" : "rocket_launch"} />
                              {p.tokenizationStatus === "failed" ? "Retry" : "Tokenize"}
                            </button>
                          )}
                        </td>
                        <td>
                          <div className="reg-actions">
                            <button
                              className="icon-btn"
                              onClick={() => navigate(`/property/${p._id}`)}
                              title="View listing"
                              aria-label={`View ${p.name}`}
                            >
                              <Icon name="visibility" />
                            </button>
                            <button
                              className="icon-btn"
                              onClick={() => navigate(`/admin/edit-property/${p._id}`)}
                              title="Edit property"
                              aria-label={`Edit ${p.name}`}
                            >
                              <Icon name="edit" />
                            </button>
                            <button
                              className="icon-btn danger"
                              onClick={() => setToDelete(p)}
                              title={
                                p.tokenizationStatus === "tokenized"
                                  ? "Tokenized properties cannot be deleted"
                                  : "Delete property"
                              }
                              aria-label={`Delete ${p.name}`}
                              disabled={p.tokenizationStatus === "tokenized" || p.tokenizationStatus === "deploying"}
                            >
                              <Icon name="delete" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {toTokenize && (
        <TokenizeModal
          property={toTokenize}
          onClose={() => setToTokenize(null)}
          onDone={(updated) => {
            setToTokenize(null);
            if (updated) {
              setProperties((list) => list.map((p) => (p._id === updated._id ? { ...p, ...updated } : p)));
            } else {
              fetchProperties();
            }
          }}
        />
      )}

      <ConfirmDialog
        open={!!toDelete}
        danger
        title="Delete this property?"
        message={
          toDelete
            ? `"${toDelete.name}" and all of its images will be permanently removed. This cannot be undone.`
            : ""
        }
        confirmLabel="Delete Property"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};

export default AdminDashboard;
