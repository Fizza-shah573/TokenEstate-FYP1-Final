// Admin-only bar: is the backend connected to the blockchain? (FYP-1 Final)
import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { getChainStatus, syncAllUsersChain } from "../../services/api";
import { AddressChip, Icon } from "../common";
import "../TokenizeModal/TokenizeModal.css";

const ChainStatusBar = ({ showSync = false, onSynced }) => {
  const [status, setStatus] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getChainStatus();
      setStatus(res.data);
    } catch {
      setStatus({ enabled: false, reason: "Cannot reach the TokenEstate server." });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const syncAll = async () => {
    setSyncing(true);
    try {
      const res = await syncAllUsersChain();
      toast.success(res.data.message);
      onSynced?.();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not update the blockchain registry.");
    } finally {
      setSyncing(false);
    }
  };

  if (!status) return null;

  return (
    <div className="chain-bar">
      {status.enabled ? (
        <span className="badge badge-success">
          <Icon name="link" />
          Blockchain connected
        </span>
      ) : (
        <span className="badge badge-warning">
          <Icon name="link_off" />
          Blockchain not connected
        </span>
      )}

      {status.network && (
        <span className="text-muted">
          Network: <b>{status.network}</b>
          {status.chainId ? <span className="mono text-faint"> (chainId {status.chainId})</span> : null}
        </span>
      )}

      {status.enabled && status.registryAddress && (
        <span className="text-muted" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          Registry <AddressChip address={status.registryAddress} link={Boolean(status.explorerUrl)} label="Registry address" />
        </span>
      )}

      {status.enabled && status.platformBalanceEth !== null && status.platformBalanceEth !== undefined && (
        <span className="text-muted">
          Platform wallet: <b className="mono">{Number(status.platformBalanceEth).toFixed(4)} ETH</b>
        </span>
      )}

      {!status.enabled && status.reason && <span className="text-muted">{status.reason}</span>}

      <span className="chain-bar-spacer" />

      <button className="btn btn-ghost btn-sm" onClick={load} title="Check again">
        <Icon name="refresh" />
      </button>

      {showSync && status.enabled && (
        <button className="btn btn-secondary btn-sm" onClick={syncAll} disabled={syncing}>
          {syncing ? <span className="spinner spinner-sm" /> : <Icon name="sync" />}
          {syncing ? "Syncing..." : "Sync verified wallets"}
        </button>
      )}
    </div>
  );
};

export default ChainStatusBar;
