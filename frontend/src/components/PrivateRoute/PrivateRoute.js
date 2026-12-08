import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { PageLoader } from "../common";
import { homeFor } from "../../utils/validation";

// Protects routes by role ("admin" or "user") and, for users, by account type ("investor" or "owner")
const PrivateRoute = ({ children, role, accountType }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageLoader text="Checking your session..." />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (role && user.role !== role) {
    return <Navigate to={homeFor(user)} replace />;
  }

  if (accountType && user.accountType !== accountType) {
    return <Navigate to="/profile" replace />;
  }

  return children;
};

export default PrivateRoute;
