import { LoaderCircle } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ authorize }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <section className="protected-route-loading" aria-live="polite">
        <LoaderCircle size={22} aria-hidden="true" />
        <span>Checking your staff session…</span>
      </section>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (authorize && !authorize(user)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
