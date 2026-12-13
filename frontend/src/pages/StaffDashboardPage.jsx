import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  Boxes,
  ClipboardList,
  LoaderCircle,
  LogOut,
  MapPinned,
  PackageSearch,
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import { canViewInventory } from "../utils/permissions";
import "./StaffDashboardPage.css";

const futureSections = [
  { label: "Product catalog", description: "Product information and availability", icon: PackageSearch },
  { label: "Branches", description: "Branch details and assignments", icon: MapPinned },
  { label: "Orders", description: "Order activity and updates", icon: ClipboardList },
];

export default function StaffDashboardPage() {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout() {
    setIsLoggingOut(true);
    await logout();
    navigate("/login", { replace: true });
  }

  if (isLoading) {
    return (
      <section className="dashboard-state" aria-live="polite">
        <LoaderCircle className="dashboard-state-spinner" size={22} aria-hidden="true" />
        <span>Loading staff workspace…</span>
      </section>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <section className="dashboard-empty-state">
        <span className="dashboard-empty-icon"><LogOut size={22} aria-hidden="true" /></span>
        <span className="dashboard-eyebrow">STAFF WORKSPACE</span>
        <h1>Sign in to continue</h1>
        <p>This workspace shell displays staff profile information after sign in.</p>
        <Link className="dashboard-primary-link" to="/login">
          Go to staff sign in <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </section>
    );
  }

  const displayName = user.full_name || user.username;
  const roleLabel = user.role?.replaceAll("_", " ") || "Staff";

  return (
    <div className="dashboard-page">
      <header className="dashboard-welcome-row">
        <div className="dashboard-welcome-copy">
          <span className="dashboard-eyebrow">ZAN PHONES · STAFF</span>
          <h1>Welcome, {displayName}</h1>
          <p>Your staff workspace is ready.</p>
        </div>

        <div className="dashboard-header-actions">
          <div className="dashboard-profile-card">
            <span className="dashboard-avatar" aria-hidden="true">
              {(user.full_name || user.username || "S").trim().charAt(0).toUpperCase()}
            </span>
            <span className="dashboard-profile-text">
              <strong>{user.username}</strong>
              <span>{roleLabel}</span>
              {user.is_superuser === true && (
                <span className="dashboard-super-admin-badge">Super Admin</span>
              )}
              {user.branch_name && <span>{user.branch_name}</span>}
            </span>
          </div>
          <button
            className="dashboard-logout-button"
            onClick={handleLogout}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? (
              <LoaderCircle className="dashboard-state-spinner" size={16} aria-hidden="true" />
            ) : (
              <LogOut size={16} aria-hidden="true" />
            )}
            {isLoggingOut ? "Signing out…" : "Log out"}
          </button>
        </div>
      </header>

      <section className="dashboard-placeholder-section" aria-labelledby="future-tools-heading">
        <div className="dashboard-section-heading">
          <div>
            <span className="dashboard-eyebrow">WORKSPACE OVERVIEW</span>
            <h2 id="future-tools-heading">Management tools</h2>
          </div>
          <span className="dashboard-coming-soon">{canViewInventory(user) ? "Inventory active" : "Coming in a future phase"}</span>
        </div>
        <p className="dashboard-placeholder-intro">
          {canViewInventory(user)
            ? "Inventory is available in your workspace. Other management actions are planned for a future phase."
            : "Management actions are planned for a future phase."}
        </p>

        <div className="dashboard-feature-grid">
          {canViewInventory(user) && (
            <Link className="dashboard-feature-card dashboard-feature-link" to="/dashboard/inventory">
              <span className="dashboard-feature-icon"><Boxes size={20} aria-hidden="true" /></span>
              <div>
                <h3>Branch inventory</h3>
                <p>Current stock and movement history</p>
              </div>
              <span className="dashboard-feature-status">Open</span>
            </Link>
          )}
          {futureSections.map(({ label, description, icon: Icon }) => (
            <article className="dashboard-feature-card" key={label}>
              <span className="dashboard-feature-icon"><Icon size={20} aria-hidden="true" /></span>
              <div>
                <h3>{label}</h3>
                <p>{description}</p>
              </div>
              <span className="dashboard-feature-status">Planned</span>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
