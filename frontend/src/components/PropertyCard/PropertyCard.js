import React from "react";
import { Link } from "react-router-dom";
import { AddressChip, Icon, StatusBadge } from "../common";
import {
  availableShares,
  formatNumber,
  formatUSD,
  imageUrl,
  sharesForSale,
  tokenizedPercent,
  totalValue,
  typeInfo,
} from "../../utils/format";
import "./PropertyCard.css";

/**
 * Marketplace property card.
 * preview: true → used inside the admin form as a live preview (no link)
 * imageSrc: optional override image (e.g. a local preview before upload)
 */
const PropertyCard = ({ property, preview = false, imageSrc }) => {
  const type = typeInfo(property.propertyType);
  const pct = tokenizedPercent(property);
  const img = imageSrc || imageUrl(property.images?.[0]);

  return (
    <article className={`pcard ${preview ? "pcard-preview" : ""}`}>
      <div className="pcard-media">
        {img ? (
          <img src={img} alt={property.name || "Property"} loading="lazy" />
        ) : (
          <div className="pcard-noimg">
            <Icon name="apartment" size={40} />
            <span>No image uploaded</span>
          </div>
        )}
        <div className="pcard-scrim" />

        <div className="pcard-top">
          <div className="pcard-top-left">
            <span className="badge badge-glass">
              <Icon name={type.icon} />
              {type.label}
            </span>
            {property.location && (
              <span className="badge badge-glass pcard-loc">
                <Icon name="location_on" />
                {property.location}
              </span>
            )}
          </div>
          <StatusBadge status={property.status} solid />
        </div>

        <div className="pcard-bottom">
          <div className="pcard-title-wrap">
            <span className="pcard-kicker">ERC-20 • Tokenized Equity</span>
            <h2 className="pcard-title">{property.name || "Property name"}</h2>
          </div>
          <div className="pcard-price">
            <span>Price / Token</span>
            <strong className="mono">{formatUSD(property.pricePerShare)}</strong>
          </div>
        </div>
      </div>

      <div className="pcard-body">
        <div className="pcard-kpis">
          <div>
            <span>Total Valuation</span>
            <strong className="mono">{formatUSD(totalValue(property))}</strong>
          </div>
          <div>
            <span>Total Tokens</span>
            <strong className="mono">{formatNumber(property.totalShares)}</strong>
          </div>
          <div>
            <span>For Sale</span>
            <strong className="mono">{formatNumber(sharesForSale(property))}</strong>
          </div>
          <div>
            <span>Available</span>
            <strong className="mono text-primary">{formatNumber(availableShares(property))}</strong>
          </div>
        </div>

        <div className="pcard-progress">
          <div className="pcard-progress-head">
            <span>
              Sold (<b className="text-primary">{pct}%</b>)
            </span>
            <span className="mono">
              {formatNumber(property.issuedShares || 0)} / {formatNumber(sharesForSale(property))} tokens sold
            </span>
          </div>
          <div className="progress">
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="pcard-actions">
          <div className="pcard-contract">
            <Icon name="verified" className="text-primary" size={17} />
            <span className="text-faint">Admin-verified</span>
            <span className="pcard-sep">•</span>
            {property.tokenContractAddress ? (
              <>
                <span className="text-faint">Contract:</span>
                <AddressChip address={property.tokenContractAddress} label="Contract address" />
              </>
            ) : (
              <span className="text-faint">Contract deployment pending</span>
            )}
          </div>

          {preview ? (
            <span className="btn btn-primary btn-sm pcard-cta" aria-disabled="true">
              View Details
              <Icon name="arrow_forward" />
            </span>
          ) : (
            <Link to={`/property/${property._id}`} className="btn btn-primary pcard-cta">
              View Details
              <Icon name="arrow_forward" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
};

export default PropertyCard;
