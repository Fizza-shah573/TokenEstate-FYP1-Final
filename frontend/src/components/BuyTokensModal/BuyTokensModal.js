// Investor buys property shares straight from the smart contract (FYP-1 Final)
// The investor's own MetaMask wallet signs and pays; the server is not involved.
import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import { AddressChip, Icon, PageLoader } from "../common";
import { explorerTx, formatNumber, formatUSD, shortAddress } from "../../utils/format";
import { buyShares, hasMetaMask, readSaleState, readableError } from "../../utils/propertyToken";
import "./BuyTokensModal.css";

// review -> confirm (MetaMask popup) -> mining -> done
const STEPS = [
  { key: "review", label: "Review" },
  { key: "confirm", label: "MetaMask" },
  { key: "mining", label: "Mining" },
  { key: "done", label: "Done" },
];

const BuyTokensModal = ({ property, chain, onClose, onPurchased }) => {
  const { user } = useAuth();
  const [sale, setSale] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [amount, setAmount] = useState("1");
  const [error, setError] = useState("");
  const [stage, setStage] = useState("review");
  const [result, setResult] = useState(null);

  const busy = stage === "confirm" || stage === "mining";
  const contractAddress = property.tokenContractAddress;
  const symbol = sale?.symbol || property.tokenSymbol || "tokens";

  const loadSale = useCallback(async () => {
    if (!hasMetaMask()) {
      setLoadError("MetaMask is not installed. Please install the MetaMask browser extension to buy tokens.");
      return;
    }
    try {
      setSale(await readSaleState(contractAddress, user?.walletAddress));
      setLoadError("");
    } catch (err) {
      setLoadError(readableError(err));
    }
  }, [contractAddress, user?.walletAddress]);

  useEffect(() => {
    loadSale();
  }, [loadSale]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const count = Number(amount);
  const valid = Number.isInteger(count) && count > 0;
  const costEth = valid && sale ? (Number(sale.priceEth) * count).toFixed(6).replace(/0+$/, "").replace(/\.$/, "") : "0";

  const validate = () => {
    if (!amount.trim()) return "Enter how many tokens you want to buy.";
    if (!/^\d+$/.test(amount.trim())) return "Tokens are whole numbers, so enter a number like 10.";
    if (count < 1) return "Buy at least 1 token.";
    if (sale && count > sale.available) return `Only ${formatNumber(sale.available)} tokens are available.`;
    return "";
  };

  const submit = async () => {
    const problem = validate();
    if (problem) return setError(problem);
    setError("");

    try {
      const res = await buyShares({
        contractAddress,
        amount: count,
        expectedWallet: user.walletAddress,
        expectedChainId: chain?.chainId,
        onStage: setStage,
      });
      setResult(res);
      setStage("done");
      toast.success(`You bought ${formatNumber(count)} ${symbol}.`);
      onPurchased?.();
    } catch (err) {
      setStage("review");
      setError(err.message || readableError(err));
      loadSale(); // the sale may have moved on while we waited
    }
  };

  const stepIndex = STEPS.findIndex((s) => s.key === stage);

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal btm" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} disabled={busy} aria-label="Close">
          <Icon name="close" />
        </button>

        <span className="eyebrow text-primary">Buy Property Tokens</span>
        <h2 className="btm-title">{property.name}</h2>

        {/* progress through the purchase */}
        <ol className="btm-steps">
          {STEPS.map((s, i) => (
            <li key={s.key} className={i < stepIndex ? "done" : i === stepIndex ? "active" : ""}>
              <span className="btm-step-dot">{i < stepIndex ? <Icon name="check" size={13} /> : i + 1}</span>
              {s.label}
            </li>
          ))}
        </ol>

        {loadError ? (
          <div className="btm-alert error">
            <Icon name="error" />
            <span>{loadError}</span>
          </div>
        ) : !sale ? (
          <PageLoader text="Reading the contract..." />
        ) : stage === "done" && result ? (
          <>
            <div className="btm-alert ok">
              <Icon name="check_circle" />
              <span>
                Purchase confirmed on the blockchain. You now hold{" "}
                <b>
                  {formatNumber(result.newBalance)} {symbol}
                </b>
                .
              </span>
            </div>
            <div className="btm-rows">
              <div className="btm-row">
                <span>Tokens bought</span>
                <strong className="mono">{formatNumber(count)}</strong>
              </div>
              <div className="btm-row">
                <span>Total paid</span>
                <strong className="mono">{result.totalPaidEth} ETH</strong>
              </div>
              <div className="btm-row">
                <span>Block</span>
                <strong className="mono">#{result.blockNumber}</strong>
              </div>
              <div className="btm-row">
                <span>Transaction</span>
                {chain?.explorerUrl ? (
                  <a className="address-chip" href={explorerTx(result.txHash)} target="_blank" rel="noopener noreferrer">
                    {shortAddress(result.txHash, 8, 6)}
                    <Icon name="north_east" size={14} />
                  </a>
                ) : (
                  <span className="address-chip mono" title={result.txHash}>
                    {shortAddress(result.txHash, 8, 6)}
                  </span>
                )}
              </div>
            </div>
            <div className="confirm-actions">
              <button className="btn btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="btm-rows">
              <div className="btm-row">
                <span>Price per token</span>
                <strong className="mono">
                  {sale.priceEth} ETH <span className="text-faint">({formatUSD(property.pricePerShare)})</span>
                </strong>
              </div>
              <div className="btm-row">
                <span>Available to buy</span>
                <strong className="mono text-primary">{formatNumber(sale.available)}</strong>
              </div>
              <div className="btm-row">
                <span>You already hold</span>
                <strong className="mono">
                  {formatNumber(sale.balance)} {symbol}
                </strong>
              </div>
              <div className="btm-row">
                <span>Paying from</span>
                <AddressChip address={user.walletAddress} link={false} label="Your wallet" />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="btm-amount">
                How many tokens?
              </label>
              <div className={`input-wrap ${error ? "has-error" : ""}`}>
                <Icon name="token" />
                <input
                  id="btm-amount"
                  value={amount}
                  inputMode="numeric"
                  autoFocus
                  disabled={busy}
                  onChange={(e) => {
                    setAmount(e.target.value.replace(/[^\d]/g, ""));
                    setError("");
                  }}
                />
              </div>
              {error ? (
                <span className="field-error">
                  <Icon name="error" />
                  {error}
                </span>
              ) : (
                <span className="field-help">1 token = 1 share of this property</span>
              )}
            </div>

            <div className="btm-total">
              <span>Total to pay</span>
              <strong className="mono text-primary">{costEth} ETH</strong>
            </div>

            {sale.paused && (
              <div className="btm-alert error">
                <Icon name="pause_circle" />
                <span>Trading for this property is paused by the admin.</span>
              </div>
            )}

            {busy && (
              <div className="btm-alert info">
                <span className="spinner spinner-sm" />
                <span>
                  {stage === "confirm"
                    ? "Approve the transaction in the MetaMask pop-up..."
                    : "Waiting for the blockchain to confirm your purchase..."}
                </span>
              </div>
            )}

            <p className="btm-note">
              <Icon name="info" size={15} />
              You pay with test-network ETH from your own wallet. The smart contract checks that your wallet is
              verified before it releases the tokens.
            </p>

            <div className="confirm-actions">
              <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={submit}
                disabled={busy || sale.paused || sale.available === 0 || !valid}
              >
                {busy ? <span className="spinner spinner-sm" /> : <Icon name="shopping_cart" />}
                {busy ? "Processing..." : `Buy ${valid ? formatNumber(count) : ""} tokens`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default BuyTokensModal;
