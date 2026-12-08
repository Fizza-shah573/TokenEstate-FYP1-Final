// Admin Verification Center: the single admin verifies users and properties
import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import {
  getAdminSummary,
  getProperties,
  getUsers,
  syncUserChain,
  verifyProperty,
  reviewChangeRequest,
  verifyUser,
} from "../../services/api";
import { AddressChip, EmptyState, Icon, PageLoader, VerificationBadge } from "../../components/common";
import ChainStatusBar from "../../components/ChainStatusBar/ChainStatusBar";
import { accountTypeLabel } from "../../utils/validation";
import { formatDate, formatUSD, imageUrl } from "../../utils/format";
import "../AdminDashboard/AdminDashboard.css";

const USER_FILTERS = [
  { value: "pending", label: "Pending" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
  { value: "", label: "All" },
];

const FIELD_LABELS = {
  name: "Property name",
  description: "Description",
  location: "Location",
  propertyType: "Type",
  pricePerShare: "Price per token (USD)",
  totalShares: "Total tokens",
  sharesForSale: "Tokens for sale",
};

const PROPERTY_FILTERS = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "", label: "All" },
];

const showError = (err, fallback) =>
  toast.error(err.response ? err.response.data?.message || fallback : "Cannot reach the TokenEstate server.");

const FilterButtons = ({ options, value, onChange, counts = {} }) => (
  <div className="page-header-actions">
    {options.map((o) => (
      <button
        key={o.label}
        className={`btn btn-sm ${value === o.value ? "btn-primary" : "btn-secondary"}`}
        onClick={() => onChange(o.value)}
      >
        {o.label}
        {counts[o.value] ? ` (${counts[o.value]})` : ""}
      </button>
    ))}
  </div>
);

// Asks the admin for a reason before rejecting
const RejectDialog = ({ target, onConfirm, onCancel, loading }) => {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  if (!target) return null;

  const submit = () => {
    if (!reason.trim()) {
      setError("Please write a reason. The user will see it on their profile.");
      return;
    }
    onConfirm(reason.trim());
  };

  return (
    <div className="modal-overlay" onClick={() => !loading && onCancel()}>
      <div className="modal confirm-modal" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="confirm-icon danger">
          <Icon name="block" size={26} />
        </div>
        <h3>Reject {target.kind === "user" ? "user" : "property"}?</h3>
        <p>"{target.name}" will be marked as rejected.</p>
        <div className="field" style={{ textAlign: "left", marginBottom: 16 }}>
          <label className="field-label" htmlFor="reason">
            Reason
            <span className="hint mono">{reason.length}/300</span>
          </label>
          <div className={`input-wrap ${error ? "has-error" : ""}`}>
            <textarea
              id="reason"
              value={reason}
              maxLength={300}
              onChange={(e) => {
                setReason(e.target.value);
                setError("");
              }}
              placeholder="e.g. Ownership documents are missing"
              style={{ minHeight: 90 }}
            />
          </div>
          {error && (
            <span className="field-error">
              <Icon name="error" />
              {error}
            </span>
          )}
        </div>
        <div className="confirm-actions">
          <button className="btn btn-secondary" onClick={onCancel} disabled={loading}>
            Cancel
          </button>
          <button className="btn btn-danger" onClick={submit} disabled={loading}>
            {loading ? <span className="spinner spinner-sm" /> : null}
            {loading ? "Please wait..." : "Reject"}
          </button>
        </div>
      </div>
    </div>
  );
};

const AdminVerifications = () => {
  const navigate = useNavigate();
  const [summary, setSummary] = useState({ pendingUsers: 0, pendingProperties: 0 });
  const [userFilter, setUserFilter] = useState("pending");
  const [propFilter, setPropFilter] = useState("pending");
  const [users, setUsers] = useState([]);
  const [properties, setProperties] = useState([]);
  const [changeRequests, setChangeRequests] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingProps, setLoadingProps] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null); // { kind, id, name }

  const loadSummary = useCallback(async () => {
    try {
      const res = await getAdminSummary();
      setSummary(res.data);
    } catch {
      /* counts are optional */
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const res = await getUsers(userFilter);
      setUsers(res.data);
    } catch (err) {
      showError(err, "Could not load users.");
    } finally {
      setLoadingUsers(false);
    }
  }, [userFilter]);

  const loadProperties = useCallback(async () => {
    setLoadingProps(true);
    try {
      const res = await getProperties(propFilter ? { verification: propFilter } : {});
      setProperties(res.data);
    } catch (err) {
      showError(err, "Could not load properties.");
    } finally {
      setLoadingProps(false);
    }
  }, [propFilter]);

  // Change requests only exist on listings that are already approved, and they
  // must be visible whichever filter the admin has selected above - so they are
  // fetched separately rather than read out of the filtered list.
  const loadChangeRequests = useCallback(async () => {
    try {
      const res = await getProperties({ verification: "approved" });
      setChangeRequests((res.data || []).filter((p) => p.pendingEdit?.requestedAt));
    } catch {
      // The rest of the page is still useful if this one call fails
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);
  useEffect(() => {
    loadUsers();
  }, [loadUsers]);
  useEffect(() => {
    loadProperties();
  }, [loadProperties]);
  useEffect(() => {
    loadChangeRequests();
  }, [loadChangeRequests]);

  // Retry adding / removing one user's wallet in the on-chain registry
  const syncUser = async (u) => {
    setBusyId(u._id);
    try {
      const res = await syncUserChain(u._id);
      toast.success(res.data.message);
      await loadUsers();
    } catch (err) {
      showError(err, "Could not update the blockchain registry.");
    } finally {
      setBusyId(null);
    }
  };

  const decideUser = async (u, decision, reason) => {
    setBusyId(u._id);
    try {
      const res = await verifyUser(u._id, decision, reason);
      // The decision is saved even if the blockchain step failed; show that as a warning
      if (res.data.chain && res.data.chain.ok === false && !res.data.chain.skipped) toast.warn(res.data.message);
      else toast.success(res.data.message);
      setRejecting(null);
      await Promise.all([loadUsers(), loadSummary()]);
    } catch (err) {
      showError(err, "Could not update this user.");
    } finally {
      setBusyId(null);
    }
  };

  const decideProperty = async (p, decision, reason) => {
    setBusyId(p._id);
    try {
      const res = await verifyProperty(p._id, decision, reason);
      toast.success(res.data.message);
      setRejecting(null);
      await Promise.all([loadProperties(), loadChangeRequests(), loadSummary()]);
    } catch (err) {
      showError(err, "Could not update this property.");
    } finally {
      setBusyId(null);
    }
  };

  // FYP-1 Final: apply or turn down an owner's change to a live listing
  const decideChange = async (p, decision, reason) => {
    setBusyId(p._id);
    try {
      const res = await reviewChangeRequest(p._id, decision, reason);
      toast.success(res.data.message);
      setRejecting(null);
      await Promise.all([loadProperties(), loadChangeRequests(), loadSummary()]);
    } catch (err) {
      showError(err, "Could not review this change.");
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = (reason) => {
    if (rejecting.kind === "user") decideUser(rejecting.item, "rejected", reason);
    else if (rejecting.kind === "change") decideChange(rejecting.item, "rejected", reason);
    else decideProperty(rejecting.item, "rejected", reason);
  };



  return (
    <div className="page admin">
      <div className="container">
        <div className="page-header">
          <div>
            <div className="breadcrumb">
              <Link to="/admin/dashboard">Admin Console</Link>
              <span>/</span>
              <span className="current">Verification Center</span>
            </div>
            <h1>Verification Center</h1>
            <p>Verify new users before they can invest or list, and approve properties before they appear on the marketplace.</p>
          </div>
        </div>

        {/* Blockchain registry (FYP-1 Final) */}
        <ChainStatusBar showSync onSynced={loadUsers} />

        <section className="metrics-grid">
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Users Waiting</span>
              <Icon name="person_search" />
            </div>
            <div className="metric-value">{summary.pendingUsers}</div>
            <span className="metric-note">Accounts pending verification</span>
          </div>
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Properties Waiting</span>
              <Icon name="domain_verification" />
            </div>
            <div className="metric-value">{summary.pendingProperties}</div>
            <span className="metric-note">Owner listings pending approval</span>
          </div>
        </section>

        {/* Users */}
        <section className="panel" style={{ marginBottom: 24 }}>
          <div className="panel-header">
            <div className="panel-title">
              <span className="accent-bar" />
              <div>
                <h2>Users</h2>
                <p>Investors and property owners who signed up.</p>
              </div>
            </div>
            <FilterButtons
              options={USER_FILTERS}
              value={userFilter}
              onChange={setUserFilter}
              counts={{ pending: summary.pendingUsers }}
            />
          </div>

          {loadingUsers ? (
            <PageLoader text="Loading users..." />
          ) : users.length === 0 ? (
            <EmptyState compact icon="group" title="No users here" text="There are no users with this status." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Account Type</th>
                    <th>Wallet</th>
                    <th>Joined</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u._id}>
                      <td>{u.name}</td>
                      <td className="mono text-muted">{u.email}</td>
                      <td>
                        <span className="badge badge-neutral">{accountTypeLabel(u.accountType)}</span>
                      </td>
                      <td>
                        {u.walletAddress ? (
                          <div className="reg-tokens">
                            <AddressChip address={u.walletAddress} link={false} label="Wallet address" />
                            {u.chainEligible ? (
                              <span className="reg-of-total" style={{ color: "var(--primary)" }}>
                                Eligible on-chain
                              </span>
                            ) : (
                              <span
                                className="reg-of-total"
                                style={{ color: u.verificationStatus === "verified" ? "var(--warning)" : undefined }}
                                title={u.chainSyncError || ""}
                              >
                                {u.verificationStatus === "verified" ? "Not on-chain yet" : "Not eligible"}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="mono text-faint">Not linked</span>
                        )}
                      </td>
                      <td className="text-muted">{formatDate(u.createdAt)}</td>
                      <td>
                        <VerificationBadge status={u.verificationStatus} />
                      </td>
                      <td>
                        <div className="reg-actions">
                          {u.walletAddress &&
                            (u.verificationStatus === "verified") !== Boolean(u.chainEligible) && (
                              <button
                                className="icon-btn"
                                onClick={() => syncUser(u)}
                                disabled={busyId === u._id}
                                title={u.chainSyncError ? `Retry: ${u.chainSyncError}` : "Update on-chain registry"}
                                aria-label={`Sync ${u.name} to blockchain`}
                              >
                                <Icon name="sync" />
                              </button>
                            )}
                          {u.verificationStatus !== "verified" && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => decideUser(u, "verified")}
                              disabled={busyId === u._id}
                            >
                              <Icon name="check" />
                              Verify
                            </button>
                          )}
                          {u.verificationStatus !== "rejected" && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => setRejecting({ kind: "user", item: u, name: u.name })}
                              disabled={busyId === u._id}
                            >
                              <Icon name="close" />
                              Reject
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>


        {/* Change requests: owners' edits to listings that are already live */}
        {changeRequests.length > 0 && (
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="accent-bar" />
                <div>
                  <h2>Change requests ({changeRequests.length})</h2>
                  <p>
                    Edits to listings that are already on the marketplace. Nothing has changed publicly yet — approving
                    applies it, rejecting sends the owner your reason.
                  </p>
                </div>
              </div>
            </div>

            <div className="change-list">
              {changeRequests.map((p) => {
                const pending = p.pendingEdit;
                const rows = Object.entries(pending.changes || {}).filter(([, v]) => v !== null && v !== undefined);
                return (
                  <div className="change-card" key={p._id}>
                    <div className="change-head">
                      <div>
                        <strong>{p.name}</strong>
                        <span className="text-faint">
                          {p.registeredBy?.name || "Unknown owner"} · requested{" "}
                          {new Date(pending.requestedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="change-actions">
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={busyId === p._id}
                          onClick={() => decideChange(p, "approved")}
                        >
                          <Icon name="check" />
                          Apply change
                        </button>
                        <button
                          className="btn btn-secondary btn-sm"
                          disabled={busyId === p._id}
                          onClick={() => setRejecting({ kind: "change", item: p })}
                        >
                          <Icon name="close" />
                          Reject
                        </button>
                      </div>
                    </div>

                    {pending.note && <p className="change-note">“{pending.note}”</p>}

                    {rows.length > 0 && (
                      <div className="table-wrap">
                        <table className="data-table change-table">
                          <thead>
                            <tr>
                              <th>Field</th>
                              <th>Currently</th>
                              <th>Would become</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map(([field, value]) => (
                              <tr key={field}>
                                <td>{FIELD_LABELS[field] || field}</td>
                                <td className="was">{String(p[field] ?? "—")}</td>
                                <td className="will">{String(value)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {pending.addImages?.length > 0 && (
                      <p className="change-note">
                        <Icon name="add_photo_alternate" size={16} />
                        {pending.addImages.length} new image{pending.addImages.length === 1 ? "" : "s"} would be added.
                      </p>
                    )}

                    {(p.tokenizationStatus === "tokenized" || p.tokenizationStatus === "deploying") && (
                      <p className="change-note warn">
                        <Icon name="lock" size={16} />
                        This property is tokenized. Price, total tokens and tokens for sale are fixed in its contract
                        and will be left alone even if they appear above.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Properties */}
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <span className="accent-bar" />
              <div>
                <h2>Properties</h2>
                <p>Listings submitted by property owners. Approve one to put it on the marketplace, or reject it with a reason the owner can act on.</p>
              </div>
            </div>
            <FilterButtons
              options={PROPERTY_FILTERS}
              value={propFilter}
              onChange={setPropFilter}
              counts={{ pending: summary.pendingProperties }}
            />
          </div>

          {loadingProps ? (
            <PageLoader text="Loading properties..." />
          ) : properties.length === 0 ? (
            <EmptyState compact icon="domain" title="No properties here" text="There are no properties with this status." />
          ) : (
            <div className="table-wrap">
              <table className="data-table registry-table">
                <thead>
                  <tr>
                    <th>Property</th>
                    <th>Submitted By</th>
                    <th>Location</th>
                    <th>Price / Token</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {properties.map((p) => {
                    const status = p.verificationStatus || "approved";
                    return (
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
                        <td>
                          {p.registeredBy ? (
                            <>
                              <div>{p.registeredBy.role === "admin" ? "Admin" : p.registeredBy.name}</div>
                              <span className="mono text-faint">{p.registeredBy.email}</span>
                            </>
                          ) : (
                            <span className="text-faint">Account removed</span>
                          )}
                        </td>
                        <td className="text-muted">{p.location}</td>
                        <td className="mono">{formatUSD(p.pricePerShare)}</td>
                        <td>
                          <VerificationBadge status={status} />
                        </td>
                        <td>
                          <div className="reg-actions">
                            <button className="icon-btn" onClick={() => navigate(`/property/${p._id}`)} title="View listing">
                              <Icon name="visibility" />
                            </button>
                            {status !== "approved" && (
                              <button
                                className="btn btn-primary btn-sm"
                                onClick={() => decideProperty(p, "approved")}
                                disabled={busyId === p._id}
                              >
                                <Icon name="check" />
                                Approve
                              </button>
                            )}
                            {status !== "rejected" && (
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => setRejecting({ kind: "property", item: p, name: p.name })}
                                disabled={busyId === p._id}
                              >
                                <Icon name="close" />
                                Reject
                              </button>
                            )}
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

      <RejectDialog
        key={rejecting ? `${rejecting.kind}-${rejecting.item._id}` : "none"}
        target={rejecting}
        loading={!!busyId}
        onConfirm={handleReject}
        onCancel={() => setRejecting(null)}
      />
    </div>
  );
};

export default AdminVerifications;
