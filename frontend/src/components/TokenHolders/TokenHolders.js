// Ownership records for one property, read from the blockchain (FYP-2 Mid)
//   - Token Holders: every wallet that currently holds tokens, with its share
//   - Token Ownership Ledger: issuance, purchases and transfers with tx hashes
import React from "react";
import { AddressChip, EmptyState, Icon, PageLoader } from "../common";
import { explorerTx, formatDate, formatNumber, shortAddress } from "../../utils/format";
import "./TokenHolders.css";

const KIND = {
  issued: { icon: "auto_awesome", label: "Issued", cls: "led-issued" },
  purchase: { icon: "shopping_cart", label: "Purchase", cls: "led-buy" },
  transfer: { icon: "swap_horiz", label: "Transfer", cls: "led-move" },
};

const Party = ({ address, label, explorer }) => {
  if (label?.kind === "mint") return <span className="text-faint">Newly issued</span>;
  return (
    <div className="holder-party">
      {label?.name && <span className="holder-name">{label.name}</span>}
      <AddressChip address={address} link={Boolean(explorer)} label="Wallet address" />
    </div>
  );
};

const TxCell = ({ hash, explorer }) =>
  explorer ? (
    <a className="address-chip" href={explorerTx(hash)} target="_blank" rel="noopener noreferrer" title={hash}>
      {shortAddress(hash, 6, 4)}
      <Icon name="north_east" size={13} />
    </a>
  ) : (
    <span className="address-chip mono" title={hash}>
      {shortAddress(hash, 6, 4)}
    </span>
  );

const TokenHolders = ({ records, loading }) => {
  if (loading) {
    return (
      <section className="panel">
        <PageLoader text="Reading ownership records from the blockchain..." />
      </section>
    );
  }

  if (!records || !records.tokenized) return null;

  const { holders = [], ledger = [], tokenSymbol, totalSupply, explorerUrl, liveError } = records;
  const accounted = holders.reduce((sum, h) => sum + h.balance, 0);

  return (
    <>
      {/* ── Who owns this property right now ── */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <div className="panel-icon">
              <Icon name="groups" />
            </div>
            <div>
              <h3>Token Holders</h3>
              <p>Current ownership, read straight from the token contract.</p>
            </div>
          </div>
          {totalSupply ? (
            <span className="badge badge-info mono">
              {formatNumber(accounted)} / {formatNumber(totalSupply)} {tokenSymbol}
            </span>
          ) : null}
        </div>

        {liveError ? (
          <div className="holder-alert">
            <Icon name="cloud_off" />
            <span>{liveError}</span>
          </div>
        ) : holders.length === 0 ? (
          <EmptyState compact icon="groups" title="No holders yet" text="No tokens have been issued for this property." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Holder</th>
                  <th>Tokens</th>
                  <th>Share</th>
                  <th>On-chain</th>
                </tr>
              </thead>
              <tbody>
                {holders.map((h) => (
                  <tr key={h.wallet}>
                    <td>
                      <div className="holder-party">
                        <span className="holder-name">
                          {h.isSalePool ? "Sale pool (contract)" : h.name || "Investor"}
                          {h.kind === "owner" && !h.isSalePool ? " · property owner" : ""}
                        </span>
                        <AddressChip address={h.wallet} link={Boolean(explorerUrl)} label="Wallet address" />
                      </div>
                    </td>
                    <td className="mono">{formatNumber(h.balance)}</td>
                    <td>
                      <div className="holder-share">
                        <div className="holder-bar">
                          <span style={{ width: `${Math.min(h.percent, 100)}%` }} />
                        </div>
                        <b className="mono">{h.percent}%</b>
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-success">
                        <Icon name="check" size={13} />
                        Verified
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── Every movement of these tokens ── */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <div className="panel-icon">
              <Icon name="receipt_long" />
            </div>
            <div>
              <h3>Token Ownership Ledger</h3>
              <p>Issuance, purchases and transfers, taken from the contract's events.</p>
            </div>
          </div>
        </div>

        {ledger.length === 0 ? (
          <EmptyState compact icon="receipt_long" title="No activity yet" text="Token movements will be listed here." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Tokens</th>
                  <th>Paid</th>
                  <th>Date</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((e) => {
                  const look = KIND[e.kind] || KIND.transfer;
                  return (
                    <tr key={`${e.txHash}-${e.logIndex}`}>
                      <td>
                        <span className={`tx-tag ${look.cls}`}>
                          <Icon name={look.icon} size={14} />
                          {look.label}
                        </span>
                      </td>
                      <td>
                        <Party address={e.from} label={e.fromLabel} explorer={explorerUrl} />
                      </td>
                      <td>
                        <Party address={e.to} label={e.toLabel} explorer={explorerUrl} />
                      </td>
                      <td className="mono">{formatNumber(e.amount)}</td>
                      <td className="mono">{e.ethPaid ? `${e.ethPaid} ETH` : "-"}</td>
                      <td className="text-muted">{e.at ? formatDate(e.at) : "-"}</td>
                      <td>
                        <TxCell hash={e.txHash} explorer={explorerUrl} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
};

export default TokenHolders;
