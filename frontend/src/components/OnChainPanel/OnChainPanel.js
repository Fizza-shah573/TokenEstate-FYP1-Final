// Property Detail: smart contract record + values read live from the blockchain (FYP-1 Final)
// Shows that share ownership can be checked independently of the TokenEstate database.
import React from "react";
import { AddressChip, EmptyState, Icon } from "../common";
import { explorerTx, formatDate, formatNumber, sharesForSale, shortAddress } from "../../utils/format";
import "../TokenizeModal/TokenizeModal.css";

const TxLink = ({ hash, explorer }) =>
  explorer ? (
    <a className="address-chip" href={explorerTx(hash)} target="_blank" rel="noopener noreferrer" title={hash}>
      {shortAddress(hash, 8, 6)}
      <Icon name="north_east" size={14} />
    </a>
  ) : (
    <span className="address-chip mono" title={hash}>
      {shortAddress(hash, 8, 6)}
    </span>
  );

const OnChainPanel = ({ property, chain }) => {
  const header = (
    <div className="panel-header">
      <div className="panel-title">
        <div className="panel-icon">
          <Icon name="deployed_code" />
        </div>
        <div>
          <h3>On-Chain Verification</h3>
          <p>Values read live from this property's ERC-20 smart contract.</p>
        </div>
      </div>
      {chain?.network && <span className="badge badge-info">{chain.network}</span>}
    </div>
  );

  if (!chain || !chain.tokenized) {
    const deploying = chain?.tokenizationStatus === "deploying";
    return (
      <section className="panel">
        {header}
        <EmptyState
          compact
          icon={deploying ? "hourglass_top" : "token"}
          title={deploying ? "Contract is being deployed" : "Not tokenized yet"}
          text={
            deploying
              ? "The admin started tokenization. Refresh in a moment."
              : "The admin has not deployed this property's smart contract yet. Once tokenized, its shares and owners can be checked on the blockchain here."
          }
        />
      </section>
    );
  }

  const { contract, live, liveError, mints = [], explorerUrl } = chain;
  const hasExplorer = Boolean(explorerUrl);
  const matches =
    live &&
    live.totalSupply === property.totalShares &&
    live.sharesForSale === sharesForSale(property);

  return (
    <section className="panel">
      {header}

      <div className="pd-kv" style={{ marginBottom: 16 }}>
        <div className="pd-kv-row">
          <span>Contract address</span>
          <AddressChip address={property.tokenContractAddress} link={hasExplorer} label="Contract address" />
        </div>
        <div className="pd-kv-row">
          <span>Token</span>
          <strong>
            {live?.name || contract?.tokenName} ({live?.symbol || contract?.tokenSymbol})
          </strong>
        </div>
        {contract?.deployTxHash && (
          <div className="pd-kv-row">
            <span>Deployment transaction</span>
            <TxLink hash={contract.deployTxHash} explorer={hasExplorer} />
          </div>
        )}
        {contract?.blockNumber !== undefined && (
          <div className="pd-kv-row">
            <span>Block / deployed</span>
            <strong className="mono">
              #{contract.blockNumber} · {formatDate(contract.deployedAt)}
            </strong>
          </div>
        )}
      </div>

      {liveError ? (
        <div className="chain-check bad">
          <Icon name="cloud_off" />
          <span>Could not read the blockchain right now: {liveError}</span>
        </div>
      ) : live ? (
        <>
          <div className="chain-grid">
            <div className="chain-stat">
              <span>Total supply</span>
              <strong>{formatNumber(live.totalSupply)}</strong>
            </div>
            <div className="chain-stat">
              <span>Available in contract</span>
              <strong className="text-primary">{formatNumber(live.availableShares)}</strong>
            </div>
            <div className="chain-stat">
              <span>Sold on-chain</span>
              <strong>{formatNumber(live.sharesSold)}</strong>
            </div>
            <div className="chain-stat">
              <span>Price / share</span>
              <strong>{live.pricePerShareEth} ETH</strong>
            </div>
            {contract?.ownerWallet && (
              <div className="chain-stat">
                <span>Owner wallet holds</span>
                <strong>{formatNumber(live.balances?.[contract.ownerWallet.toLowerCase()] || 0)}</strong>
              </div>
            )}
            {live.paused && (
              <div className="chain-stat">
                <span>Contract</span>
                <strong style={{ color: "var(--warning)" }}>Paused</strong>
              </div>
            )}
          </div>

          <div className={`chain-check ${matches ? "ok" : "bad"}`}>
            <Icon name={matches ? "verified" : "warning"} />
            <span>
              {matches
                ? "Blockchain and TokenEstate database agree on total shares and shares for sale."
                : "The blockchain values differ from the database. The smart contract is the source of truth."}
            </span>
          </div>
        </>
      ) : null}

      {/* Fractional issuance (TokenMint records = mint Transfer events) */}
      {mints.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Issued to</th>
                <th>Wallet</th>
                <th>Tokens</th>
                <th>Tx Hash</th>
              </tr>
            </thead>
            <tbody>
              {mints.map((m) => (
                <tr key={m._id}>
                  <td>{m.recipientType === "owner" ? "Property owner (retained)" : "Contract sale pool"}</td>
                  <td>
                    <AddressChip address={m.recipientAddress} link={hasExplorer} label="Wallet address" />
                  </td>
                  <td className="mono">{formatNumber(m.tokensMinted)}</td>
                  <td>
                    <TxLink hash={m.txHash} explorer={hasExplorer} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="chain-limits">
        <Icon name="gavel" size={15} />
        The blockchain proves who holds these tokens and every transfer. It does not prove that the property
        documents are genuine or that a token is legal title; the admin checks that off-chain.
      </p>
    </section>
  );
};

export default OnChainPanel;
