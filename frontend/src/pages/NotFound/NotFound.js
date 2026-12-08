// FYP-2 Final — UI cleanup.
//
// Until now an unknown address silently redirected to the marketplace, which
// looks like the link worked and landed somewhere odd. Saying what happened is
// clearer, and it keeps a mistyped or expired link from looking like a bug in
// the site.
import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../../components/common";
import "./NotFound.css";

const NotFound = () => {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div className="container notfound">
      <div className="notfound-icon">
        <Icon name="explore_off" size={34} />
      </div>
      <h1>This page does not exist</h1>
      <p>
        Nothing is published at <code>{location.pathname}</code>. The link may be mistyped, or the page may
        have been removed.
      </p>
      <div className="notfound-actions">
        <button className="btn btn-secondary" onClick={() => navigate(-1)}>
          <Icon name="arrow_back" size={18} />
          Go back
        </button>
        <Link to="/" className="btn btn-primary">
          <Icon name="storefront" size={18} />
          Browse properties
        </Link>
      </div>
      <p className="notfound-hint">
        Looking for a property's ownership records? Any tokenized property can be checked on the{" "}
        <Link to="/verify">verification page</Link>.
      </p>
    </div>
  );
};

export default NotFound;
