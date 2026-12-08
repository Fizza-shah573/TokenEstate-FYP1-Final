import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { getProperties, getRecentActivity } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import PropertyCard from "../../components/PropertyCard/PropertyCard";
import { ActivityFeed } from "../../components/ActivityFeed/ActivityFeed";
import WalletConnectModal from "../../components/WalletConnectModal/WalletConnectModal";
import { EmptyState, Icon, MetaMaskLogo, PageLoader } from "../../components/common";
import {
  PROPERTY_TYPES,
  availableShares,
  formatNumber,
  formatUSD,
  tokenizedPercent,
  totalValue,
} from "../../utils/format";
import "./Home.css";

const SORT_OPTIONS = [
  { value: "newest", label: "Newest Listings" },
  { value: "value-desc", label: "Highest Valuation" },
  { value: "price-asc", label: "Lowest Token Price" },
  { value: "price-desc", label: "Highest Token Price" },
  { value: "funded", label: "Most Tokenized" },
];

const Home = () => {
  const { user } = useAuth();
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [sort, setSort] = useState("newest");
  const [walletOpen, setWalletOpen] = useState(false);
  const [activity, setActivity] = useState([]);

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

  // Live On-Chain Activity: real purchases read back from the contracts.
  // Loaded separately from the property list so a slow or unreachable
  // blockchain node never holds up the marketplace, and a failure here
  // leaves the panel showing its empty state instead of an error.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await getRecentActivity(8);
        if (active) setActivity(Array.isArray(res.data?.events) ? res.data.events : []);
      } catch {
        if (active) setActivity([]);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Platform stats — all computed from real API data
  const stats = useMemo(() => {
    const value = properties.reduce((sum, p) => sum + totalValue(p), 0);
    const tokens = properties.reduce((sum, p) => sum + Number(p.totalShares || 0), 0);
    const sold = properties.reduce((sum, p) => sum + Number(p.issuedShares || 0), 0);
    const available = properties.reduce((sum, p) => sum + availableShares(p), 0);
    return { value, tokens, sold, available, count: properties.length };
  }, [properties]);

  // Real counts for each type chip
  const typeCounts = useMemo(() => {
    const counts = {};
    properties.forEach((p) => {
      counts[p.propertyType] = (counts[p.propertyType] || 0) + 1;
    });
    return counts;
  }, [properties]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = properties.filter((p) => {
      if (type !== "all" && p.propertyType !== type) return false;
      if (!q) return true;
      return [p.name, p.location, p.description].some((f) => (f || "").toLowerCase().includes(q));
    });

    const sorted = [...list];
    switch (sort) {
      case "value-desc":
        sorted.sort((a, b) => totalValue(b) - totalValue(a));
        break;
      case "price-asc":
        sorted.sort((a, b) => a.pricePerShare - b.pricePerShare);
        break;
      case "price-desc":
        sorted.sort((a, b) => b.pricePerShare - a.pricePerShare);
        break;
      case "funded":
        sorted.sort((a, b) => tokenizedPercent(b) - tokenizedPercent(a));
        break;
      default:
        sorted.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    return sorted;
  }, [properties, search, type, sort]);

  const clearFilters = () => {
    setSearch("");
    setType("all");
  };

  return (
    <div className="page home">
      <div className="container">
        {/* Hero */}
        <section className="home-hero">
          <div className="home-hero-text">
            <div className="home-hero-tags">
              <span className="tag-live">
                <span className="pulse-dot" />
                Live Marketplace
              </span>
              <span className="text-faint mono">ERC-20 • Ethereum Sepolia</span>
            </div>
            <h1>
              Own fractions of <span className="hl">real estate</span> on the blockchain.
            </h1>
            <p>
              Every property on TokenEstate is verified by an administrator and divided into ERC-20
              tokens, so you can invest in a fraction of a building with your MetaMask wallet.
            </p>
          </div>
        </section>

        {/* Metrics (real data only) */}
        <section className="metrics-grid">
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Total Value Tokenized</span>
              <Icon name="account_balance" />
            </div>
            <div className="metric-value">{formatUSD(stats.value, { compact: true })}</div>
            <span className="metric-note">Sum of all listed property valuations</span>
          </div>
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Listed Properties</span>
              <Icon name="domain" />
            </div>
            <div className="metric-value">{formatNumber(stats.count)}</div>
            <span className="metric-note">Admin-verified listings</span>
          </div>
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Total Tokens</span>
              <Icon name="token" />
            </div>
            <div className="metric-value">{formatNumber(stats.tokens)}</div>
            <span className="metric-note">{formatNumber(stats.sold)} sold so far</span>
          </div>
          <div className="metric-card">
            <div className="metric-top">
              <span className="eyebrow">Tokens Available</span>
              <Icon name="shopping_bag" />
            </div>
            <div className="metric-value">{formatNumber(stats.available)}</div>
            <span className="metric-note">Open for fractional investment</span>
          </div>
        </section>

        {/* Search & filters */}
        <section className="filter-bar">
          <div className="filter-row">
            <div className="input-wrap filter-search">
              <Icon name="search" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by property name or city (e.g. Gulberg, Karachi, Islamabad)..."
                aria-label="Search properties"
              />
              {search && (
                <button className="input-action" onClick={() => setSearch("")} aria-label="Clear search">
                  <Icon name="close" size={18} />
                </button>
              )}
            </div>

            <div className="input-wrap filter-sort">
              <span className="input-prefix sort-label">Sort:</span>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort properties">
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <Icon name="expand_more" className="select-caret" />
            </div>
          </div>

          <div className="chip-row">
            <span className="eyebrow chip-label">Asset Class:</span>
            <button className={`chip ${type === "all" ? "active" : ""}`} onClick={() => setType("all")}>
              All Properties ({properties.length})
            </button>
            {PROPERTY_TYPES.map((t) => (
              <button
                key={t.value}
                className={`chip ${type === t.value ? "active" : ""}`}
                onClick={() => setType(t.value)}
              >
                <Icon name={t.icon} size={15} />
                {t.label} ({typeCounts[t.value] || 0})
              </button>
            ))}
          </div>
        </section>

        {/* Listings + sidebar */}
        <div className="grid-main">
          <section className="listing-col">
            {loading ? (
              <PageLoader text="Loading properties..." />
            ) : loadError ? (
              <EmptyState
                icon="cloud_off"
                title="Couldn't load properties"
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
                title="No properties listed yet"
                text="Verified properties will appear here as soon as an administrator registers them on TokenEstate."
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon="search_off"
                title="No matching properties"
                text={`Nothing matches${search ? ` "${search}"` : ""}${
                  type !== "all" ? ` in ${type} properties` : ""
                }. Try a different search or clear the filters.`}
                action={
                  <button className="btn btn-secondary" onClick={clearFilters}>
                    Clear filters
                  </button>
                }
              />
            ) : (
              <>
                <div className="listing-head">
                  <span className="text-muted">
                    Showing <b className="mono">{filtered.length}</b> of{" "}
                    <b className="mono">{properties.length}</b> properties
                  </span>
                </div>
                <div className="listing-list">
                  {filtered.map((p) => (
                    <PropertyCard key={p._id} property={p} />
                  ))}
                </div>
              </>
            )}
          </section>

          <aside className="sticky-col">
            {/* Transparency feed — empty until token purchases go live */}
            <ActivityFeed events={activity} />

            {!user && (
              <section className="panel wallet-cta">
                <MetaMaskLogo size={44} />
                <h3>Start investing</h3>
                <p>Create a free account as an investor or property owner, then link your MetaMask wallet.</p>
                <Link to="/register" className="btn btn-primary btn-block">
                  <Icon name="person_add" />
                  Sign Up
                </Link>
                <button className="btn btn-outline btn-block" style={{ marginTop: 10 }} onClick={() => setWalletOpen(true)}>
                  <MetaMaskLogo size={18} />
                  Log in with MetaMask
                </button>
              </section>
            )}

            <section className="panel how-it-works">
              <h3>How TokenEstate works</h3>
              <ol>
                <li>
                  <span className="step-icon">
                    <Icon name="verified_user" />
                  </span>
                  <div>
                    <b>Admin verifies the property</b>
                    <p>Each listing is registered and checked by a TokenEstate administrator.</p>
                  </div>
                </li>
                <li>
                  <span className="step-icon">
                    <Icon name="token" />
                  </span>
                  <div>
                    <b>Property is split into tokens</b>
                    <p>The property value is divided into ERC-20 tokens on Ethereum.</p>
                  </div>
                </li>
                <li>
                  <span className="step-icon">
                    <Icon name="account_balance_wallet" />
                  </span>
                  <div>
                    <b>Investors own a fraction</b>
                    <p>Buy tokens with MetaMask; every purchase is publicly recorded on-chain.</p>
                  </div>
                </li>
              </ol>
            </section>
          </aside>
        </div>
      </div>

      {walletOpen && <WalletConnectModal onClose={() => setWalletOpen(false)} />}
    </div>
  );
};

export default Home;
``