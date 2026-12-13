import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Home,
  Boxes,
  LayoutDashboard,
  ShoppingCart,
  Smartphone,
  UsersRound,
} from "lucide-react";
import CartSummary from "../components/CartSummary";
import { useAuth } from "../context/AuthContext";
import { canAccessStaffManagement, canViewInventory } from "../utils/permissions";

export default function MainLayout() {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  const isStaffWorkspace =
    location.pathname === "/dashboard" ||
    location.pathname.startsWith("/dashboard/");
  const isStaffManagement = location.pathname.startsWith("/dashboard/staff");
  const isInventory = location.pathname.startsWith("/dashboard/inventory");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to="/" className="brand">
          <span className="brand-mark">
            <Smartphone size={20} />
          </span>
          <span>
            ZAN<span className="brand-light">PHONES</span>
          </span>
        </Link>
        <div className="side-label">STORE</div>
        <nav className="side-nav">
          <NavLink to="/" end>
            <Home size={18} />
            Discover
          </NavLink>
          <NavLink to="/products">
            <Smartphone size={18} />
            All products
          </NavLink>
          <NavLink to="/cart">
            <ShoppingCart size={18} />
            Your bag <CartSummary />
          </NavLink>
        </nav>
        {isAuthenticated && (
          <>
            <div className="side-label workspace-side-label">WORKSPACE</div>
            <nav className="side-nav" aria-label="Staff workspace">
              <NavLink to="/dashboard" end>
                <LayoutDashboard size={18} />
                Staff workspace
              </NavLink>
              {canViewInventory(user) && (
                <NavLink to="/dashboard/inventory">
                  <Boxes size={18} />
                  Inventory
                </NavLink>
              )}
              {canAccessStaffManagement(user) && (
                <NavLink to="/dashboard/staff">
                  <UsersRound size={18} />
                  Staff management
                </NavLink>
              )}
            </nav>
          </>
        )}
        {/* <div className="sidebar-note">
          <Sparkles size={18} />
          <strong>Find your next favorite.</strong>
          <span>Thoughtful tech, made easy.</span>
        </div> */}
        <div className="sidebar-footer">
          Zanzibar · Tanzania
          <br />© 2025 Zan Phones & Accessories
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div>
            <span className="eyebrow">
              {isStaffWorkspace ? "STAFF WORKSPACE" : "YOUR EVERYDAY TECH STORE"}
            </span>
            <div className="topbar-title">
              {isStaffManagement
                ? "Staff management"
                : isInventory
                  ? "Branch inventory"
                : isStaffWorkspace
                  ? "Workspace overview"
                  : "Good tech. Great prices."}
            </div>
          </div>
          <Link className="header-cart" to="/cart">
            <ShoppingCart size={18} />
            <span>Bag</span>
            <CartSummary />
          </Link>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
