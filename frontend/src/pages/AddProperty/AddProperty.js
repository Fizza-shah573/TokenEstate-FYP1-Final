import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { createProperty } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { EmptyState, Icon } from "../../components/common";
import PropertyForm from "../PropertyForm/PropertyForm";

export const handleSaveError = (err, action) => {
  if (!err.response) {
    toast.error(`Cannot reach the TokenEstate server. The property was not ${action}.`);
  } else if (err.response.status === 401) {
    toast.error("Your admin session has expired. Please log in again.");
  } else if (err.response.status === 403) {
    toast.error(err.response.data?.message || "You are not allowed to register or edit this property.");
  } else if (err.response.status === 413) {
    toast.error("The images are too large. Each image must be 5 MB or smaller.");
  } else {
    const msg = err.response.data?.message;
    toast.error(
      typeof msg === "string" && msg
        ? msg
        : `The server could not save this property. Check the images (JPG/PNG/WebP, max 5 MB) and try again.`
    );
  }
};

// Used by the admin (/admin/add-property) and by verified property owners (/owner/add-property)
const AddProperty = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const backTo = isAdmin ? "/admin/dashboard" : "/profile";
  const ownerBlocked = !isAdmin && user?.verificationStatus !== "verified";

  const handleSubmit = async (formData) => {
    try {
      const res = await createProperty(formData);
      const name = res.data?.name || "Property";
      toast.success(
        isAdmin
          ? `"${name}" has been registered and listed on the marketplace.`
          : `"${name}" was submitted. It will appear on the marketplace once the admin verifies it.`
      );
      navigate(backTo);
    } catch (err) {
      handleSaveError(err, isAdmin ? "registered" : "submitted");
    }
  };

  return (
    <div className="page">
      <div className="container">
        <div className="page-header">
          <div>
            <div className="breadcrumb">
              <Link to={backTo}>{isAdmin ? "Admin Console" : "My Profile"}</Link>
              <span>/</span>
              <span className="current">{isAdmin ? "Register Property" : "List Property"}</span>
            </div>
            <h1>{isAdmin ? "Register New Property" : "List Your Property"}</h1>
            <p>
              {isAdmin
                ? "Add a verified property, set how it is divided into ERC-20 tokens, and upload photos for the marketplace listing."
                : "Submit your property with its token details and photos. The admin reviews every listing before investors can see it."}
            </p>
          </div>
        </div>

        {ownerBlocked ? (
          <EmptyState
            icon={user?.verificationStatus === "rejected" ? "block" : "hourglass_top"}
            title={
              user?.verificationStatus === "rejected"
                ? "Your account was not verified"
                : "Your account is waiting for admin verification"
            }
            text={
              user?.verificationStatus === "rejected"
                ? `The admin rejected your account${user.rejectionReason ? `: ${user.rejectionReason}` : "."} You cannot list properties.`
                : "You can list properties once the admin verifies your account."
            }
            action={
              <Link to="/profile" className="btn btn-primary">
                <Icon name="arrow_back" />
                Back to My Profile
              </Link>
            }
          />
        ) : (
          <PropertyForm mode="create" onSubmit={handleSubmit} showStatus={isAdmin} />
        )}
      </div>
    </div>
  );
};

export default AddProperty;
