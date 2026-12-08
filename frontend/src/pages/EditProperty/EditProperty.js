import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { getPropertyById, updateProperty } from "../../services/api";
import PropertyForm from "../PropertyForm/PropertyForm";
import { handleSaveError } from "../AddProperty/AddProperty";
import { EmptyState, Icon, PageLoader } from "../../components/common";
import { useAuth } from "../../context/AuthContext";

const EditProperty = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const backTo = isAdmin ? "/admin/dashboard" : "/profile";
  const [property, setProperty] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await getPropertyById(id);
        setProperty(res.data);
      } catch (err) {
        setFailed(true);
        toast.error(
          err.response
            ? "This property could not be found. It may have been deleted."
            : "Cannot reach the TokenEstate server. Please make sure the backend is running."
        );
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  // A live listing is not edited in place: the changes are held for the admin to
  // review, and the API says so in its reply.
  const isLive = !isAdmin && property?.verificationStatus === "approved";

  const handleSubmit = async (formData) => {
    try {
      const res = await updateProperty(id, formData);
      const name = res.data?.name || property.name;
      if (res.data?.changeRequested) {
        toast.success(res.data.message || `Your changes to "${name}" were sent to the admin for approval.`);
      } else {
        toast.success(
          isAdmin
            ? `Changes to "${name}" were saved.`
            : `Changes to "${name}" were saved and sent to the admin for verification again.`
        );
      }
      navigate(backTo);
    } catch (err) {
      handleSaveError(err, "updated");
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
              <span className="current">Edit Property</span>
            </div>
            <h1>Edit Property</h1>
            <p>
              {property
                ? `Update the listing details for "${property.name}".`
                : "Update the details of a registered property."}
              {!isAdmin &&
                (isLive
                  ? " This listing is live, so your changes are sent to the admin for approval instead of being published straight away."
                  : " After you save, the admin verifies the listing again before it is shown on the marketplace.")}
            </p>
          </div>
        </div>

        {property?.pendingEdit?.requestedAt && (
          <div className="edit-notice waiting">
            <Icon name="hourglass_top" />
            <div>
              <strong>A change is already waiting for approval</strong>
              <p>
                You submitted changes to this listing on {new Date(property.pendingEdit.requestedAt).toLocaleString()}.
                Saving again replaces that request. The listing on the marketplace is unchanged until the admin
                approves it.
              </p>
            </div>
          </div>
        )}

        {property?.editRejectionReason && !property?.pendingEdit?.requestedAt && (
          <div className="edit-notice rejected">
            <Icon name="error" />
            <div>
              <strong>Your last change was not approved</strong>
              <p>{property.editRejectionReason}</p>
            </div>
          </div>
        )}

        {loading ? (
          <PageLoader text="Loading property..." />
        ) : failed || !property ? (
          <EmptyState
            icon="domain_disabled"
            title="Property not available"
            text="We couldn't load this property for editing."
            action={
              <button className="btn btn-primary" onClick={() => navigate(backTo)}>
                <Icon name="arrow_back" />
                {isAdmin ? "Back to Admin Console" : "Back to My Profile"}
              </button>
            }
          />
        ) : (
          <PropertyForm
            mode="edit"
            initial={{
              ...property,
              pricePerShare: String(property.pricePerShare ?? ""),
              totalShares: String(property.totalShares ?? ""),
              sharesForSale: String(property.sharesForSale ?? property.totalShares ?? ""),
              status: property.status || "active",
            }}
            onSubmit={handleSubmit}
            showStatus={isAdmin}
          />
        )}
      </div>
    </div>
  );
};

export default EditProperty;
