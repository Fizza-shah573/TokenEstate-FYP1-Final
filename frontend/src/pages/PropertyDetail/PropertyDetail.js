import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { getPropertyById, getPropertyHolders, getPropertyOnChain } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import WalletConnectModal from "../../components/WalletConnectModal/WalletConnectModal";
import OnChainPanel from "../../components/OnChainPanel/OnChainPanel";
import BuyTokensModal from "../../components/BuyTokensModal/BuyTokensModal";
import TokenHolders from "../../components/TokenHolders/TokenHolders";
import {
  AddressChip,
  EmptyState,
  Icon,
  MetaMaskLogo,
  PageLoader,
  StatusBadge,
} from "../../components/common";
import {
  availableShares,
  formatDate,
  formatNumber,
  formatUSD,
  imageUrl,
  forSalePercent,
  retainedShares,
  sharesForSale,
  tokenizedPercent,
  totalValue,
  typeInfo,
} from "../../utils/format";
import "./PropertyDetail.css";

const PropertyDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [property, setProperty] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [activeImg, setActiveImg] = useState(0);
  const [walletOpen, setWalletOpen] = useState(false);
  const [chain, setChain] = useState(null); // on-chain data (FYP-1 Final)
  const [buyOpen, setBuyOpen] = useState(false);
  const [records, setRecords] = useState(null); // ownership records (FYP-2 Mid)
  const [recordsLoading, setRecordsLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await getPropertyById(id);
        setProperty(res.data);
      } catch (err) {
        if (err.response?.status === 404 || err.response?.status === 500) {
          setNotFound(true);
        } else {
          toast.error("Cannot reach the TokenEstate server. Please make sure the backend is running.");
          setNotFound(true);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  // Smart contract + live blockchain values. Reloads when the login changes (to show "your balance").
  const loadChain = useCallback(
    () =>
      getPropertyOnChain(id)
        .then((res) => setChain(res.data))
        .catch(() => setChain(null)),
    [id]
  );

  // Ownership records and ledger, derived from contract events (FYP-2 Mid)
  const loadRecords = useCallback(() => {
    setRecordsLoading(true);
    return getPropertyHolders(id)
      .then((res) => setRecords(res.data))
      .catch(() => setRecords(null))
      .finally(() => setRecordsLoading(false));
  }, [id]);

  const refreshChain = useCallback(() => Promise.all([loadChain(), loadRecords()]), [loadChain, loadRecords]);

  useEffect(() => {
    loadChain();
    loadRecords();
  }, [loadChain, loadRecords, user?._id, user?.walletAddress]);

  if (loading) {
    return (
      <div className="page">
        <div className="container">
          <PageLoader text="Loading property details..." />
        </div>
      </div>
    );
  }

  if (notFound || !property) {
    return (
      <div className="page">
        <div className="container">
          <EmptyState
            icon="domain_disabled"
            title="Property not found"
            text="This property may have been removed by the administrator, or the link is incorrect."
            action={
              <button className="btn btn-primary" onClick={() => navigate("/")}>
                <Icon name="arrow_back" />
                Back to Marketplace
              </button>
            }
          />
        </div>
      </div>
    );
  }

  // When the contract is live, sold / available come from the blockchain
  const live = chain?.tokenized ? chain.live : null;
  const view = live ? { ...property, issuedShares: live.sharesSold } : property;

  const type = typeInfo(property.propertyType);
  const pct = tokenizedPercent(view);
  const available = live ? live.availableShares : availableShares(view);
  const images = property.images || [];
  const isInvestor = user?.role === "user" && user.accountType === "investor";
  const isAdmin = user?.role === "admin";
  const isTokenized = Boolean(chain?.tokenized);
  const networkLabel = chain?.network || "Ethereum Sepolia Testnet";
  const soldOut = property.status === "sold_out" || available === 0;
  const inactive = property.status === "inactive";

  // Who may buy: a verified investor with a linked wallet, on a tokenized property
  const verified = user?.verificationStatus === "verified";
  const canBuy = isInvestor && isTokenized && verified && Boolean(user?.walletAddress);
  const buyBlockedReason = !isInvestor
    ? ""
    : !isTokenized
    ? "This property has not been tokenized yet. The admin deploys its smart contract before tokens go on sale."
    : !verified
    ? "Your account must be verified by the admin before you can buy tokens."
    : !user?.walletAddress
    ? ""
    : "";

  const tokenomics = [
    { label: "Price per Token", value: formatUSD(property.pricePerShare), mono: true },
    { label: "Total Tokens", value: formatNumber(property.totalShares), mono: true },
    {
      label: "Tokens For Sale",
      value: `${formatNumber(sharesForSale(property))} (${forSalePercent(property)}%)`,
      mono: true,
    },
    { label: "Retained by Owner", value: formatNumber(retainedShares(property)), mono: true },
    { label: "Tokens Sold", value: formatNumber(view.issuedShares || 0), mono: true },
    { label: "Tokens Available", value: formatNumber(available), mono: true, accent: true },
    { label: "Total Valuation", value: formatUSD(totalValue(property)), mono: true },
    { label: "Token Standard", value: "ERC-20 (OpenZeppelin)" },
    { label: "Blockchain Network", value: networkLabel },
  ];

  return (
    <div className="page pd">
      <div className="container">
        {/* Breadcrumb */}
        <div className="breadcrumb">
          <Link to="/">Marketplace</Link>
          <span>/</span>
          <span className="current">{property.name}</span>
        </div>

        {/* Header */}
        <header className="pd-header">
          <div className="pd-badges">
            <StatusBadge status={property.status} />
            <span className="badge badge-neutral">
              <Icon name={type.icon} />
              {type.label}
            </span>
            <span className="badge badge-success">
              <Icon name="verified" />
              Admin-verified
            </span>
            <span className="badge badge-info">ERC-20</span>
            {isTokenized && (
              <span className="badge badge-success">
                <Icon name="deployed_code" />
                Tokenized on-chain
              </span>
            )}
          </div>
          <h1>{property.name}</h1>
          <div className="pd-meta">
            <span>
              <Icon name="location_on" size={17} />
              {property.location}
            </span>
            <span>
              <Icon name="calendar_month" size={17} />
              Listed {formatDate(property.createdAt)}
            </span>
          </div>
        </header>

        <div className="grid-main">
          {/* LEFT */}
          <div className="stack">
            {/* Gallery */}
            <section className="pd-gallery">
              <div className="pd-main-img">
                {images.length > 0 ? (
                  <img src={imageUrl(images[activeImg])} alt={`${property.name} — view ${activeImg + 1}`} />
                ) : (
                  <div className="pd-noimg">
                    <Icon name="apartment" size={48} />
                    <span>No images uploaded for this property</span>
                  </div>
                )}
                {images.length > 1 && (
                  <span className="badge badge-glass pd-img-count">
                    <Icon name="photo_library" />
                    {activeImg + 1} / {images.length}
                  </span>
                )}
              </div>

              {images.length > 1 && (
                <div className="pd-thumbs">
                  {images.map((img, i) => (
                    <button
                      key={img}
                      className={`pd-thumb ${i === activeImg ? "active" : ""}`}
                      onClick={() => setActiveImg(i)}
                      aria-label={`Show image ${i + 1}`}
                    >
                      <img src={imageUrl(img)} alt="" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Description */}
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <span className="accent-bar" />
                  <h3>About this property</h3>
                </div>
              </div>
              <p className="pd-description">{property.description}</p>
            </section>

            {/* Tokenomics */}
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <div className="panel-icon">
                    <Icon name="token" />
                  </div>
                  <div>
                    <h3>Tokenomics</h3>
                    <p>How this property is divided into ERC-20 tokens.</p>
                  </div>
                </div>
              </div>

              <div className="pd-kv">
                {tokenomics.map((row) => (
                  <div className="pd-kv-row" key={row.label}>
                    <span>{row.label}</span>
                    <strong className={`${row.mono ? "mono" : ""} ${row.accent ? "text-primary" : ""}`}>
                      {row.value}
                    </strong>
                  </div>
                ))}
                <div className="pd-kv-row">
                  <span>Token Contract</span>
                  {isTokenized ? (
                    <AddressChip
                      address={property.tokenContractAddress}
                      link={Boolean(chain?.explorerUrl)}
                      label="Contract address"
                    />
                  ) : (
                    <span className="badge badge-warning">
                      <Icon name="schedule" />
                      Not tokenized yet
                    </span>
                  )}
                </div>
              </div>

              <div className="pd-capcheck">
                <Icon name="calculate" className="text-primary" />
                <span>
                  Capitalization:{" "}
                  <b className="mono text-primary">
                    {formatNumber(property.totalShares)} × {formatUSD(property.pricePerShare)} ={" "}
                    {formatUSD(totalValue(property))}
                  </b>
                </span>
              </div>

              {/* Ownership split: offered to investors vs kept by the owner */}
              <div className="pd-split">
                <div className="pd-split-bar">
                  <div className="pd-split-sale" style={{ width: `${forSalePercent(property)}%` }} />
                </div>
                <div className="pd-split-legend">
                  <span>
                    <i className="dot-sale" /> For sale to investors{" "}
                    <b className="mono">{formatNumber(sharesForSale(property))}</b>
                  </span>
                  <span>
                    <i className="dot-kept" /> Retained by owner{" "}
                    <b className="mono">{formatNumber(retainedShares(property))}</b>
                  </span>
                </div>
              </div>
            </section>

            {/* Smart contract + live on-chain values (FYP-1 Final) */}
            <OnChainPanel property={property} chain={chain} />

            {/* Ownership records + ledger from contract events (FYP-2 Mid) */}
            <TokenHolders records={records} loading={recordsLoading && !records} />


          </div>

          {/* RIGHT — investment console */}
          <aside className="sticky-col">
            <section className="panel pd-console">
              <div className="pd-console-head">
                <span className="eyebrow">Investment Console</span>
                <StatusBadge status={property.status} />
              </div>

              <div className="pd-price">
                <span className="text-muted">Price per token</span>
                <strong className="mono">{formatUSD(property.pricePerShare)}</strong>
              </div>

              <div className="pd-funding">
                <div className="pd-funding-head">
                  <span>
                    Sold <b className="text-primary mono">{pct}%</b>
                  </span>
                  <span className="mono text-muted">
                    {formatNumber(view.issuedShares || 0)} / {formatNumber(sharesForSale(property))}
                  </span>
                </div>
                <div className="progress">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>

              <div className="pd-console-grid">
                <div>
                  <span>Available</span>
                  <strong className="mono text-primary">{formatNumber(available)}</strong>
                </div>
                <div>
                  <span>For Sale</span>
                  <strong className="mono">{formatNumber(sharesForSale(property))}</strong>
                </div>
                <div>
                  <span>Min. Investment</span>
                  <strong className="mono">1 token</strong>
                </div>
                <div>
                  <span>{live ? "Price (ETH)" : "Network"}</span>
                  <strong className={live ? "mono" : ""}>
                    {live ? live.pricePerShareEth : networkLabel.replace(/^Ethereum /, "").replace(/ Testnet$/, "")}
                  </strong>
                </div>
              </div>

              {/* CTA depends on who is viewing */}
              {isAdmin ? (
                <Link to={`/admin/edit-property/${property._id}`} className="btn btn-secondary btn-lg btn-block">
                  <Icon name="edit" />
                  Edit Property
                </Link>
              ) : soldOut || inactive ? (
                <button className="btn btn-secondary btn-lg btn-block" disabled>
                  {soldOut ? "All tokens sold" : "Listing currently inactive"}
                </button>
              ) : isInvestor ? (
                <>
                  <button
                    className="btn btn-primary btn-lg btn-block"
                    onClick={() => setBuyOpen(true)}
                    disabled={!canBuy}
                  >
                    <Icon name="shopping_cart" />
                    Buy Tokens
                  </button>
                  {buyBlockedReason && (
                    <p className="pd-console-note">
                      <Icon name="info" size={15} />
                      {buyBlockedReason}
                    </p>
                  )}
                  {canBuy && (
                    <p className="pd-console-note">
                      <Icon name="info" size={15} />
                      You pay directly from your MetaMask wallet on {networkLabel}.
                    </p>
                  )}
                </>
              ) : (
                <button className="btn btn-primary btn-lg btn-block" onClick={() => setWalletOpen(true)}>
                  <MetaMaskLogo size={20} />
                  Connect MetaMask to Invest
                </button>
              )}

              {isInvestor && user.walletAddress && (
                <div className="pd-connected">
                  <MetaMaskLogo size={16} />
                  <span>Connected as</span>
                  <AddressChip address={user.walletAddress} link={false} label="Wallet address" />
                </div>
              )}
              {isInvestor && !user.walletAddress && (
                <p className="pd-console-note">
                  <Icon name="account_balance_wallet" size={15} />
                  <Link to="/profile">Link your MetaMask wallet</Link>&nbsp;to hold property tokens.
                </p>
              )}
              {isTokenized && chain?.yourBalance !== null && chain?.yourBalance !== undefined && (
                <div className="pd-connected">
                  <Icon name="token" size={16} />
                  <span>Your on-chain balance</span>
                  <b className="mono text-primary">
                    {formatNumber(chain.yourBalance)} {property.tokenSymbol || "tokens"}
                  </b>
                </div>
              )}
            </section>

            <section className="panel pd-verified">
              <div className="panel-title">
                <div className="panel-icon">
                  <Icon name="verified_user" />
                </div>
                <div>
                  <h3>Verified listing</h3>
                  <p>
                    Registered by{" "}
                    <b className="text-primary">{property.registeredBy?.name || "TokenEstate Admin"}</b> on{" "}
                    {formatDate(property.createdAt)}.
                  </p>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {walletOpen && <WalletConnectModal onClose={() => setWalletOpen(false)} redirectTo={null} />}

      {buyOpen && (
        <BuyTokensModal
          property={property}
          chain={chain}
          onClose={() => setBuyOpen(false)}
          onPurchased={refreshChain}
        />
      )}
    </div>
  );
};

export default PropertyDetail;
