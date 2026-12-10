import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, LoaderCircle, Pencil, Power, UserRound, X } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";

import { activateStaff, deactivateStaff, getStaffById } from "../services/staffService";
import { canEditStaffTarget, canManageStaffActivation } from "../utils/permissions";
import "./StaffManagementPage.css";

const ROLE_LABELS = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  BRANCH_MANAGER: "Branch Manager",
  STAFF: "Staff",
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function getDetailsError(error) {
  if (error.response?.status === 403) {
    return "Your account is not allowed to view this staff profile.";
  }
  if (error instanceof TypeError) {
    return "The staff profile returned an unexpected response. Please retry.";
  }
  return "We couldn't load this staff profile. Check your connection and try again.";
}

function StaffDetailsSkeleton() {
  return (
    <div className="staff-details-skeleton" role="status" aria-live="polite" aria-busy="true">
      <span className="visually-hidden">Loading staff profile…</span>
      <div className="staff-detail-card" aria-hidden="true">
        <div className="skeleton staff-detail-skeleton-title" />
        <div className="staff-detail-skeleton-grid">
          {Array.from({ length: 7 }, (_, index) => (
            <div key={index}>
              <span className="skeleton staff-detail-skeleton-label" />
              <span className="skeleton staff-detail-skeleton-value" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProfileField({ label, children }) {
  return (
    <div className="staff-profile-field">
      <dt>{label}</dt>
      <dd>{children || "—"}</dd>
    </div>
  );
}

export default function StaffDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  const [staff, setStaff] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [statusError, setStatusError] = useState("");
  const [pendingAction, setPendingAction] = useState("");
  const [confirmDeactivation, setConfirmDeactivation] = useState(false);
  const isMountedRef = useRef(false);
  const requestIdRef = useRef(0);
  const statusLockRef = useRef(false);

  const loadStaffMember = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setNotFound(false);
    setError("");

    try {
      const record = await getStaffById(id);
      if (!record || typeof record !== "object" || Array.isArray(record)) {
        throw new TypeError("Staff profile response must be an object.");
      }
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      setStaff(record);
    } catch (requestError) {
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      if (requestError.response?.status === 404) setNotFound(true);
      else setError(getDetailsError(requestError));
    } finally {
      if (isMountedRef.current && requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [id]);

  async function changeAccountStatus(action) {
    if (!staff || statusLockRef.current) return;
    const activating = action === "activate";
    if (!canManageStaffActivation(staff, activating)) return;

    statusLockRef.current = true;
    setPendingAction(action);
    setStatusMessage("");
    setStatusError("");
    setConfirmDeactivation(false);

    try {
      const response = activating
        ? await activateStaff(id)
        : await deactivateStaff(id);
      if (
        !response ||
        !response.user ||
        typeof response.user !== "object" ||
        Array.isArray(response.user) ||
        String(response.user.id) !== String(id) ||
        typeof response.user.is_active !== "boolean"
      ) {
        throw new TypeError("Unexpected staff status response");
      }
      if (isMountedRef.current) {
        setStaff(response.user);
        setStatusMessage(
          typeof response.message === "string" && response.message.trim()
            ? response.message
            : activating ? "Account activated." : "Account deactivated.",
        );
      }
    } catch (requestError) {
      if (isMountedRef.current) {
        const status = requestError.response?.status;
        if (status === 401) setStatusError("Your session expired. Sign in again before managing this account.");
        else if (status === 403 || status === 404) {
          setStatusError("You are not allowed to change this account’s status, or it is no longer available.");
        } else if (requestError instanceof TypeError) {
          setStatusError("The server response was unexpected. The displayed account status was not changed.");
        } else {
          setStatusError("We couldn’t update this account. Check your connection and try again.");
        }
      }
    } finally {
      statusLockRef.current = false;
      if (isMountedRef.current) setPendingAction("");
    }
  }

  useEffect(() => {
    isMountedRef.current = true;
    Promise.resolve().then(() => loadStaffMember());
    return () => {
      isMountedRef.current = false;
    };
  }, [loadStaffMember]);

  return (
    <section className="staff-details-page" aria-labelledby="staff-details-title">
      <Link className="staff-form-back-link" to="/dashboard/staff">
        <ArrowLeft size={16} aria-hidden="true" /> Back to Staff Management
      </Link>

      {location.state?.successMessage && (
        <div className="staff-form-alert is-success" role="status">
          <strong>{location.state.successMessage}</strong>
        </div>
      )}

      <header className="staff-details-heading">
        <span className="dashboard-eyebrow">PEOPLE &amp; ACCESS</span>
        <h1 id="staff-details-title">Staff Details</h1>
        <p>Account profile information.</p>
      </header>

      {isLoading ? (
        <StaffDetailsSkeleton />
      ) : notFound ? (
        <div className="staff-details-state" role="status">
          <span className="staff-empty-icon"><UserRound size={22} aria-hidden="true" /></span>
          <h2>Staff account not found</h2>
          <p>This account may not exist or may not be available to your branch.</p>
          <Link className="staff-form-secondary-link" to="/dashboard/staff">Return to directory</Link>
        </div>
      ) : error ? (
        <div className="staff-details-state staff-details-error" role="alert">
          <span className="staff-details-error-icon"><AlertCircle size={20} aria-hidden="true" /></span>
          <h2>Unable to load staff details</h2>
          <p>{error}</p>
          <div className="staff-details-state-actions">
            <button className="staff-form-secondary-button" type="button" onClick={() => void loadStaffMember()}>
              Try again
            </button>
            <Link className="staff-form-secondary-link" to="/dashboard/staff">Return to directory</Link>
          </div>
        </div>
      ) : staff ? (
        <article className="staff-detail-card">
          <header className="staff-detail-card-header">
            <span className="staff-detail-avatar" aria-hidden="true">
              {(staff.full_name || staff.username || "S").charAt(0).toUpperCase()}
            </span>
            <div>
              <h2>{staff.full_name || staff.username || "Staff member"}</h2>
              <p>{staff.username ? `@${staff.username}` : "—"}</p>
            </div>
            {canEditStaffTarget(staff) && (
              <Link
                className="staff-form-secondary-link staff-details-edit-link"
                to={`/dashboard/staff/${encodeURIComponent(id)}/edit`}
              >
                <Pencil size={15} aria-hidden="true" /> Edit profile
              </Link>
            )}
          </header>
          {(statusMessage || statusError) && (
            <div className={`staff-status-feedback ${statusError ? "is-error" : "is-success"}`} role={statusError ? "alert" : "status"}>
              {statusError ? <AlertCircle size={17} aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />}
              <span>{statusError || statusMessage}</span>
              <button
                type="button"
                className="staff-status-feedback-dismiss"
                aria-label="Dismiss status message"
                onClick={() => { setStatusError(""); setStatusMessage(""); }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          )}
          {((staff.is_active && canManageStaffActivation(staff, false)) ||
            (!staff.is_active && canManageStaffActivation(staff, true))) && (
            <div className="staff-lifecycle-controls" aria-label="Account status actions">
              {staff.is_active ? (
                <>
                  {!confirmDeactivation ? (
                    <button
                      className="staff-lifecycle-button is-deactivate"
                      type="button"
                      onClick={() => { setStatusError(""); setStatusMessage(""); setConfirmDeactivation(true); }}
                      disabled={Boolean(pendingAction)}
                    >
                      <Power size={16} aria-hidden="true" /> Deactivate account
                    </button>
                  ) : (
                    <div className="staff-deactivation-confirm" role="group" aria-labelledby="staff-deactivation-title">
                      <div>
                        <h3 id="staff-deactivation-title">Deactivate this account?</h3>
                        <p>While inactive, this account cannot authenticate. Previously issued access tokens may continue to work according to the backend token policy.</p>
                      </div>
                      <div className="staff-deactivation-actions">
                        <button
                          className="staff-form-cancel"
                          type="button"
                          onClick={() => setConfirmDeactivation(false)}
                          disabled={Boolean(pendingAction)}
                        >
                          Keep active
                        </button>
                        <button
                          className="staff-lifecycle-button is-confirm-deactivate"
                          type="button"
                          onClick={() => void changeAccountStatus("deactivate")}
                          disabled={Boolean(pendingAction)}
                        >
                          {pendingAction === "deactivate" ? <LoaderCircle className="staff-edit-spinner" size={15} aria-hidden="true" /> : <Power size={15} aria-hidden="true" />}
                          {pendingAction === "deactivate" ? "Deactivating…" : "Confirm deactivation"}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <button
                  className="staff-lifecycle-button is-activate"
                  type="button"
                  onClick={() => void changeAccountStatus("activate")}
                  disabled={Boolean(pendingAction)}
                >
                  {pendingAction === "activate" ? <LoaderCircle className="staff-edit-spinner" size={15} aria-hidden="true" /> : <Power size={16} aria-hidden="true" />}
                  {pendingAction === "activate" ? "Activating…" : "Activate account"}
                </button>
              )}
            </div>
          )}
          <dl className="staff-detail-grid">
            <ProfileField label="Username">{staff.username}</ProfileField>
            <ProfileField label="Full name">{staff.full_name}</ProfileField>
            <ProfileField label="Email">{staff.email}</ProfileField>
            <ProfileField label="Application role">
              <span className={`staff-role-badge role-${staff.role?.toLowerCase().replaceAll("_", "-") || "unknown"}`}>
                {ROLE_LABELS[staff.role] || "Staff"}
              </span>
            </ProfileField>
            <ProfileField label="Branch">{staff.branch_name || "Unassigned"}</ProfileField>
            <ProfileField label="Account status">
              <span className={`staff-status-badge ${staff.is_active ? "is-active" : "is-inactive"}`}>
                <span className="staff-status-dot" aria-hidden="true" />
                {staff.is_active ? "Active" : "Inactive"}
              </span>
            </ProfileField>
            <ProfileField label="Date joined">{formatDate(staff.date_joined)}</ProfileField>
          </dl>
        </article>
      ) : null}
    </section>
  );
}
