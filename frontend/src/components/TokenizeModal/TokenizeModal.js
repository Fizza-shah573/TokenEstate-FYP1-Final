// Admin dialog: deploy a property's ERC-20 contract and issue its shares (FYP-1 Final)
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { getTokenizePreview, tokenizeProperty } from "../../services/api";
import { AddressChip, Icon, PageLoader } from "../common";
import { formatNumber, formatUSD } from "../../utils/format";
import "./TokenizeModal.css";

const SYMBOL_REGEX = /^[A-Z][A-Z0-9]{1,7}$/;

const TokenizeModal = ({ property, onClose, onDone }) => {
  const [preview, setPreview] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [symbol, setSymbol] = useState("");
  const [priceEth, setPriceEth] = useState("");
  const [errors, setErrors] = useState({});
  const [deploying, setDeploying] = useState(false);

  useEffect(() => {
    let alive = true;
    getTokenizePreview(property._id)
      .then((res) => {
        if (!alive) return;
        setPreview(res.data);
        setSymbol(res.data.tokenSymbol);
        setPriceEth(res.data.pricePerShareEth);
      })
      .catch((err) => {
        if (alive) {
          setLoadError(err.response?.data?.message || "Cannot reach the TokenEstate server.");
        }
      });
    return () => {
      alive = false;
    };
  }, [property._id]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !deploying && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deploying, onClose]);

  const validate = () => {
    const next = {};
    if (!SYMBOL_REGEX.test(symbol)) {
      next.symbol = "2 to 8 capital letters or numbers, starting with a letter.";
    }
    const n = Number(priceEth);
    if (!priceEth || !Number.isFinite(n) || n <= 0) next.priceEth = "Enter a price greater than 0.";
    else if (!/^\d+(\.\d{1,18})?$/.test(priceEth.trim())) next.priceEth = "Use a plain number with up to 18 decimals.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;
    setDeploying(true);
    try {
      const res = await tokenizeProperty(property._id, { tokenSymbol: symbol, pricePerShareEth: priceEth.trim() });
      toast.success(res.data.message);
      onDone(res.data.property);
    } catch (err) {
      const data = err.response?.data;
      if (data?.field === "tokenSymbol") setErrors({ symbol: data.message });
      else if (data?.field === "pricePerShareEth") setErrors({ priceEth: data.message });
      toast.error(data?.message || "Cannot reach the TokenEstate server.");
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !deploying && onClose()}>
      <div className="modal tkm" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} disabled={deploying} aria-label="Close">
          <Icon name="close" />
        </button>

        <span className="eyebrow text-primary">Fractional Tokenization</span>
        <h2 className="tkm-title">Tokenize "{property.name}"</h2>
        <p className="tkm-sub">
          This deploys an ERC-20 smart contract for this property and issues all of its shares on-chain. The
          tokenomics cannot be changed afterwards.
        </p>

        {loadError ? (
          <div className="tkm-problems">
            <Icon name="error" />
            <span>{loadError}</span>
          </div>
        ) : !preview ? (
          <PageLoader text="Preparing tokenization..." />
        ) : (
          <>
            {/* Issuance plan */}
            <div className="tkm-plan">
              <div className="tkm-plan-row">
                <span>Total supply (1 token = 1 share)</span>
                <strong className="mono">{formatNumber(preview.totalShares)}</strong>
              </div>
              <div className="tkm-plan-row">
                <span>
                  <i className="tkm-dot kept" /> Retained by owner: {preview.ownerName}
                </span>
                <strong className="mono">{formatNumber(preview.retainedShares)}</strong>
              </div>
              {preview.retainedShares > 0 && (
                <div className="tkm-plan-row tkm-plan-sub">
                  <span>Owner wallet</span>
                  {preview.ownerWallet ? (
                    <AddressChip address={preview.ownerWallet} link={false} label="Owner wallet" />
                  ) : (
                    <span className="badge badge-warning">Not linked</span>
                  )}
                </div>
              )}
              <div className="tkm-plan-row">
                <span>
                  <i className="tkm-dot sale" /> Held by the contract for investors
                </span>
                <strong className="mono text-primary">{formatNumber(preview.sharesForSale)}</strong>
              </div>
              <div className="tkm-plan-row">
                <span>Network</span>
                <strong>{preview.network || "Not connected"}</strong>
              </div>
            </div>

            {/* Inputs */}
            <div className="tkm-fields">
              <div className="field">
                <label className="field-label" htmlFor="tkm-symbol">
                  Token symbol
                </label>
                <div className={`input-wrap ${errors.symbol ? "has-error" : ""}`}>
                  <Icon name="token" />
                  <input
                    id="tkm-symbol"
                    value={symbol}
                    maxLength={8}
                    onChange={(e) => {
                      setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""));
                      setErrors((x) => ({ ...x, symbol: "" }));
                    }}
                    disabled={deploying}
                  />
                </div>
                {errors.symbol ? (
                  <span className="field-error">
                    <Icon name="error" />
                    {errors.symbol}
                  </span>
                ) : (
                  <span className="field-help">Token name: {preview.tokenName}</span>
                )}
              </div>

              <div className="field">
                <label className="field-label" htmlFor="tkm-price">
                  Price per share (test ETH)
                </label>
                <div className={`input-wrap ${errors.priceEth ? "has-error" : ""}`}>
                  <Icon name="currency_exchange" />
                  <input
                    id="tkm-price"
                    value={priceEth}
                    inputMode="decimal"
                    onChange={(e) => {
                      setPriceEth(e.target.value);
                      setErrors((x) => ({ ...x, priceEth: "" }));
                    }}
                    disabled={deploying}
                  />
                </div>
                {errors.priceEth ? (
                  <span className="field-error">
                    <Icon name="error" />
                    {errors.priceEth}
                  </span>
                ) : (
                  <span className="field-help">
                    {formatUSD(preview.pricePerShareUsd)} at the demo rate of 1 ETH = {formatUSD(preview.ethUsdRate)}
                  </span>
                )}
              </div>
            </div>

            {preview.problems.length > 0 && (
              <ul className="tkm-problems">
                {preview.problems.map((p) => (
                  <li key={p}>
                    <Icon name="error" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            )}

            <p className="tkm-note">
              <Icon name="info" size={15} />
              The blockchain records who holds the tokens. It does not prove legal title to the property; that is
              checked off-chain by the admin.
            </p>

            <div className="confirm-actions">
              <button className="btn btn-secondary" onClick={onClose} disabled={deploying}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={submit} disabled={deploying || !preview.canTokenize}>
                {deploying ? <span className="spinner spinner-sm" /> : <Icon name="rocket_launch" />}
                {deploying ? "Deploying contract..." : "Deploy & Issue Tokens"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default TokenizeModal;
