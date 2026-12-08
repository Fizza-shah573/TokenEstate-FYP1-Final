/**
 * Live On-Chain Activity — who bought which tokens, with the wallet address
 * and the transaction hash, so every purchase can be checked on the chain.
 *
 * FYP-1 Mid built this as a placeholder with an honest empty state.
 * FYP-1 Final fills it with real data: the marketplace page calls
 * GET /api/blockchain/activity, which reads SharesPurchased and Transfer
 * events back from the deployed contracts. Nothing shown here is taken from
 * our database - if it is on this panel, it happened on the blockchain.
 *
 * Event shape: { buyer, propertyName, tokens, amount, txHash, timestamp }
 */
import React from "react";
import { AddressChip, EmptyState, Icon } from "../common";
import { explorerTx, formatDate, formatNumber, formatUSD, shortAddress } from "../../utils/format";
import "./ActivityFeed.css";

/* Sidebar feed (Marketplace) */
export const ActivityFeed = ({ events = [], title = "Live On-Chain Activity" }) => (
  <section className="panel feed">
    <div className="feed-head">
      <div className="feed-title">
        <span className="pulse-dot" />
        <h3>{title}</h3>
      </div>
      <span className="eyebrow text-primary">Sepolia</span>
    </div>

    {events.length === 0 ? (
      <EmptyState
        compact
        icon="receipt_long"
        title="No token purchases yet"
        text="Every token purchase will appear here with the buyer's wallet address and transaction hash, so anyone can verify ownership on the blockchain."
      />
    ) : (
      <ul className="feed-list">
        {events.map((e) => (
          <li key={`${e.txHash}-${e.logIndex ?? 0}`} className="feed-item">
            <div className="feed-item-top">
              <AddressChip address={e.buyer} label="Wallet address" />
              <span className="text-faint">{formatDate(e.timestamp)}</span>
            </div>
            <p>
              Purchased <b className="text-primary">{formatNumber(e.tokens)} tokens</b> of{" "}
              {e.propertyName}
              {e.amount ? ` (${formatUSD(e.amount)})` : ""}
            </p>
            <a className="feed-tx" href={explorerTx(e.txHash)} target="_blank" rel="noopener noreferrer">
              <Icon name="check_circle" size={14} />
              Tx: {shortAddress(e.txHash, 8, 6)}
            </a>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/* Full ledger table (Property Detail) */
export const OwnershipLedger = ({
  events = [],
  title = "Token Ownership Ledger",
  subtitle = "Public record of every token purchase for this property.",
  showProperty = false,
  emptyText = "No tokens have been purchased yet. Once trading opens, each purchase is recorded here with the buyer's wallet address, token amount and transaction hash.",
}) => (
  <section className="panel">
    <div className="panel-header">
      <div className="panel-title">
        <div className="panel-icon">
          <Icon name="receipt_long" />
        </div>
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
      </div>
      <span className="badge badge-info">
        <Icon name="visibility" />
        Publicly verifiable
      </span>
    </div>

    <div className="table-wrap">
      <table className="data-table ledger-table">
        <thead>
          <tr>
            <th>Buyer Wallet</th>
            {showProperty && <th>Property</th>}
            <th>Tokens</th>
            <th>Amount</th>
            <th>Tx Hash</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.txHash}>
              <td>
                <AddressChip address={e.buyer} label="Wallet address" />
              </td>
              {showProperty && <td>{e.propertyName}</td>}
              <td className="mono">{formatNumber(e.tokens)}</td>
              <td className="mono">{formatUSD(e.amount)}</td>
              <td>
                <a className="address-chip" href={explorerTx(e.txHash)} target="_blank" rel="noopener noreferrer">
                  {shortAddress(e.txHash, 8, 6)}
                  <Icon name="north_east" size={14} />
                </a>
              </td>
              <td className="text-muted">{formatDate(e.timestamp)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    {events.length === 0 && (
      <div className="ledger-empty">
        <EmptyState compact icon="history" title="No transactions recorded" text={emptyText} />
      </div>
    )}
  </section>
);

export default ActivityFeed;
