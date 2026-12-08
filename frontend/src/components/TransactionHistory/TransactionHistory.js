// Transaction history, rebuilt from the smart contract's own events.
//
// This used to live on a separate Portfolio page. It sits on the profile now,
// under the holdings table, so a wallet's balances and the movements that
// produced them are in one place.
//
// Nothing here is read from our database. The backend scans each property
// contract for Transfer and SharesPurchased events involving this wallet and
// classifies them, so every row can be checked on the blockchain using the
// transaction hash shown beside it.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { AddressChip, EmptyState, Icon } from "../common";
import { getMyTransactions } from "../../services/api";
import { formatDate, formatNumber, shortAddress } from "../../utils/format";
import "./TransactionHistory.css";

const TX_FILTERS = [
  { value: "all", label: "All" },
  { value: "purchase", label: "Purchases" },
  { value: "received", label: "Received" },
  { value: "sent", label: "Sent" },
];

const TX_LOOK = {
  purchase: { icon: "shopping_cart", label: "Purchased", cls: "tx-buy" },
  issued: { icon: "auto_awesome", label: "Issued", cls: "tx-issued" },
  received: { icon: "call_received", label: "Received", cls: "tx-in" },
  sent: { icon: "call_made", label: "Sent", cls: "tx-out" },
};

const TransactionHistory = ({ wallet }) => {
  const [transactions, setTransactions] = useState([]);
  const [explorerUrl, setExplorerUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("all");

  const load = useCallback(async () => {
    if (!wallet) {
      setTransactions([]);
      return;
    }
    setLoading(true);
    try {
      const res = await getMyTransactions();
      setTransactions(res.data.transactions || []);
      setExplorerUrl(res.data.explorerUrl || null);
    } catch {
      // The rest of the profile is still useful without this panel
      setTransactions([]);
    } finally {
      setLoading(false);
    }
  }, [wallet]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(
    () => (filter === "all" ? transactions : transactions.filter((t) => t.type === filter)),
    [transactions, filter]
  );

  const explorerTx = (hash) => (explorerUrl ? `${explorerUrl}/tx/${hash}` : null);

  if (!wallet) return null;

  return (
    <section className="panel tx-history">
      <div className="panel-header">
        <div className="panel-title">
          <span className="accent-bar" />
          <div>
            <h2>Transaction History</h2>
            <p>Every movement of tokens into or out of this wallet, taken from the smart contract's own events.</p>
          </div>
        </div>
        <div className="page-header-actions">
          {TX_FILTERS.map((f) => (
            <button
              key={f.value}
              className={`btn btn-sm ${filter === f.value ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
              {f.value !== "all" && transactions.some((t) => t.type === f.value)
                ? ` (${transactions.filter((t) => t.type === f.value).length})`
                : ""}
            </button>
          ))}
        </div>
      </div>

      {loading && transactions.length === 0 ? (
        <EmptyState compact icon="hourglass_top" title="Reading the blockchain..." text="One moment." />
      ) : shown.length === 0 ? (
        <EmptyState
          compact
          icon="receipt_long"
          title={transactions.length === 0 ? "No transactions yet" : "Nothing in this filter"}
          text={
            transactions.length === 0
              ? "When tokens move into or out of this wallet, each transaction appears here with its hash so you can verify it on the blockchain."
              : "Try a different filter to see your other transactions."
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Property</th>
                <th>Tokens</th>
                <th>Paid / Counterparty</th>
                <th>Date</th>
                <th>Transaction</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => {
                const look = TX_LOOK[t.type] || TX_LOOK.received;
                return (
                  <tr key={`${t.txHash}-${t.contractAddress}-${t.type}-${t.amount}`}>
                    <td>
                      <span className={`tx-tag ${look.cls}`}>
                        <Icon name={look.icon} size={14} />
                        {look.label}
                      </span>
                    </td>
                    <td>
                      <Link to={`/property/${t.property._id}`} className="reg-name">
                        {t.property.name}
                      </Link>
                    </td>
                    <td className="mono">
                      {t.type === "sent" ? "-" : "+"}
                      {formatNumber(t.amount)} {t.tokenSymbol}
                    </td>
                    <td>
                      {t.ethPaid ? (
                        <span className="mono">{t.ethPaid} ETH</span>
                      ) : (
                        <AddressChip address={t.counterparty} link={false} label="Wallet" />
                      )}
                    </td>
                    <td className="text-muted">{t.at ? formatDate(t.at) : "-"}</td>
                    <td>
                      {explorerTx(t.txHash) ? (
                        <a
                          className="address-chip"
                          href={explorerTx(t.txHash)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {shortAddress(t.txHash, 6, 4)}
                          <Icon name="north_east" size={13} />
                        </a>
                      ) : (
                        <span className="address-chip mono" title={t.txHash}>
                          {shortAddress(t.txHash, 6, 4)}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default TransactionHistory;
