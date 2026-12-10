import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, LoaderCircle, Save, UserRoundPen } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { getStaffById, updateStaff } from "../services/staffService";
import { canEditStaffTarget } from "../utils/permissions";
import { buildStaffProfileUpdatePayload } from "../utils/staffProfile";
import "./StaffManagementPage.css";

const EDITABLE_FIELDS = ["email", "first_name", "last_name"];

function getApiErrors(error) {
  const status = error.response?.status;
  if (status === 401) return { fields: {}, general: "Your session has expired. Sign in again." };
  if (status === 403) return { fields: {}, general: "Your account is not allowed to edit this profile." };

  const data = error.response?.data;
  const fields = {};
  const general = [];
  if (data && typeof data === "object" && !Array.isArray(data)) {
    for (const [key, value] of Object.entries(data)) {
      const messages = (Array.isArray(value) ? value : [value])
        .filter((message) => typeof message === "string");
      if (EDITABLE_FIELDS.includes(key)) fields[key] = messages.join(" ");
      else general.push(...messages);
    }
  }
  return {
    fields,
    general: general.join(" ") || "We couldn't save these changes. Check the fields and try again.",
  };
}

function Field({ id, label, value, error, type = "text", onChange, hint }) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className="staff-form-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={id}
        type={type}
        value={value}
        onChange={onChange}
        autoComplete={id === "email" ? "email" : "off"}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
      />
      {hint && <small className="staff-form-help" id={hintId}>{hint}</small>}
      {error && <p className="staff-form-field-error" id={errorId}>{error}</p>}
    </div>
  );
}

export default function StaffEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [staff, setStaff] = useState(null);
  const [form, setForm] = useState({ email: "", first_name: "", last_name: "" });
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [errorMessage, setErrorMessage] = useState("");
  const [notFound, setNotFound] = useState(false);
  const isMountedRef = useRef(false);
  const submitLockRef = useRef(false);
  const requestIdRef = useRef(0);

  const loadStaff = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setErrorMessage("");
    setNotFound(false);
    try {
      const record = await getStaffById(id);
      if (!record || typeof record !== "object" || Array.isArray(record)) {
        throw new TypeError("Unexpected staff profile response");
      }
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      setStaff(record);
      setForm({ email: record.email || "", first_name: "", last_name: "" });
    } catch (error) {
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      if (error.response?.status === 404) setNotFound(true);
      else setErrorMessage("We couldn't load this staff profile. Check your connection and try again.");
    } finally {
      if (isMountedRef.current && requestId === requestIdRef.current) setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    isMountedRef.current = true;
    Promise.resolve().then(() => void loadStaff());
    return () => {
      isMountedRef.current = false;
    };
  }, [loadStaff]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
    setErrorMessage("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!staff || !canEditStaffTarget(staff) || submitLockRef.current) return;

    submitLockRef.current = true;
    setIsSubmitting(true);
    setFieldErrors({});
    setErrorMessage("");
    try {
      // Explicit allowlist: no role, branch, status, password, or permission fields.
      await updateStaff(id, buildStaffProfileUpdatePayload(form));
      navigate(`/dashboard/staff/${encodeURIComponent(id)}`, {
        replace: true,
        state: { successMessage: "Staff profile updated successfully." },
      });
    } catch (error) {
      const result = getApiErrors(error);
      if (isMountedRef.current) {
        setFieldErrors(result.fields);
        setErrorMessage(result.general);
      }
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) setIsSubmitting(false);
    }
  }

  const canEdit = staff && canEditStaffTarget(staff);

  return (
    <section className="staff-form-page staff-edit-page" aria-labelledby="staff-edit-title">
      <Link className="staff-form-back-link" to={staff ? `/dashboard/staff/${encodeURIComponent(id)}` : "/dashboard/staff"}>
        <ArrowLeft size={16} aria-hidden="true" /> Back to staff details
      </Link>

      <header className="staff-form-page-heading">
        <span className="dashboard-eyebrow">PEOPLE &amp; ACCESS</span>
        <h1 id="staff-edit-title">Edit Staff Profile</h1>
        <p>Update the permitted contact and name details for this account.</p>
      </header>

      {isLoading ? (
        <div className="staff-edit-state" role="status" aria-live="polite" aria-busy="true">
          <LoaderCircle className="staff-edit-spinner" size={22} aria-hidden="true" />
          <span>Loading staff profile…</span>
        </div>
      ) : notFound ? (
        <div className="staff-details-state" role="status">
          <span className="staff-empty-icon"><UserRoundPen size={22} aria-hidden="true" /></span>
          <h2>Staff account not found</h2>
          <p>This account may not exist or may not be available to your branch.</p>
          <Link className="staff-form-secondary-link" to="/dashboard/staff">Return to directory</Link>
        </div>
      ) : errorMessage && !staff ? (
        <div className="staff-details-state staff-details-error" role="alert">
          <AlertCircle size={22} aria-hidden="true" />
          <h2>Unable to load profile</h2>
          <p>{errorMessage}</p>
          <button className="staff-form-secondary-button" type="button" onClick={() => void loadStaff()}>Try again</button>
        </div>
      ) : staff && !canEdit ? (
        <div className="staff-details-state" role="alert">
          <h2>Profile editing is unavailable</h2>
          <p>Your role does not allow editing this account. The backend will also enforce this restriction.</p>
          <Link className="staff-form-secondary-link" to={`/dashboard/staff/${encodeURIComponent(id)}`}>Return to staff details</Link>
        </div>
      ) : staff ? (
        <form className="staff-create-form" onSubmit={handleSubmit} noValidate>
          {errorMessage && (
            <div className="staff-form-alert is-error" role="alert">
              <strong>Changes could not be saved.</strong>
              <p>{errorMessage}</p>
            </div>
          )}

          <div className="staff-form-section-heading">
            <span className="staff-form-section-icon"><UserRoundPen size={18} aria-hidden="true" /></span>
            <div>
              <h2>{staff.full_name || staff.username || "Staff member"}</h2>
              <p>Only email and name fields are editable here.</p>
            </div>
          </div>

          <div className="staff-edit-name-note" role="note">
            The profile API provides a combined full name, not separate first and last names. These inputs start blank; leave a name field blank to keep its current value. Enter only the name part you want to change.
          </div>

          <div className="staff-form-grid">
            <Field id="email" label="Email" type="email" value={form.email} onChange={updateField} error={fieldErrors.email} />
            <Field id="first_name" label="First name" value={form.first_name} onChange={updateField} error={fieldErrors.first_name} hint="Optional. Blank keeps the existing first name." />
            <Field id="last_name" label="Last name" value={form.last_name} onChange={updateField} error={fieldErrors.last_name} hint="Optional. Blank keeps the existing last name." />
          </div>

          <div className="staff-form-actions">
            <Link className="staff-form-cancel" to={`/dashboard/staff/${encodeURIComponent(id)}`}>Cancel</Link>
            <button className="staff-form-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting ? <LoaderCircle className="staff-edit-spinner" size={16} aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
              {isSubmitting ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
