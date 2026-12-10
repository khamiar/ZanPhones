import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Headphones,
  LoaderCircle,
  LockKeyhole,
  Smartphone,
  Sparkles,
  Watch,
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import "./LoginPage.css";

function Brand({ compact = false }) {
  return (
    <Link className={`auth-brand${compact ? " auth-brand-compact" : ""}`} to="/" aria-label="Zan Phones home">
      <span className="auth-brand-mark"><Smartphone size={20} strokeWidth={2.2} /></span>
      <span className="auth-brand-name">ZAN<span>PHONES</span></span>
    </Link>
  );
}

function getLoginDestination(requestedLocation) {
  const pathname = requestedLocation?.pathname;
  const isInternalPath =
    pathname?.startsWith("/") &&
    !pathname.startsWith("//") &&
    pathname !== "/login";

  return isInternalPath
    ? `${pathname}${requestedLocation.search || ""}${requestedLocation.hash || ""}`
    : "/dashboard";
}

export default function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const returnTo = getLoginDestination(location.state?.from);

  if (isLoading) {
    return (
      <main className="auth-loading-screen" aria-live="polite">
        <Brand />
        <LoaderCircle className="auth-loading-spinner" size={24} aria-hidden="true" />
        <span>Checking your session…</span>
      </main>
    );
  }

  if (isAuthenticated) return <Navigate to={returnTo} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    const identifier = username.trim();
    if (!identifier || !password) {
      setError("Enter your username or email and password to continue.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    try {
      await login(identifier, password);
      navigate(returnTo, { replace: true });
    } catch (loginError) {
      setError(loginError.message || "Unable to sign in. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="login-panel" aria-labelledby="login-heading">
        <div className="login-panel-top">
          <Brand />
          <Link className="back-to-store" to="/">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to store</span>
          </Link>
        </div>

        <div className="login-content">
          <div className="login-heading-group">
            <span className="login-eyebrow">STAFF WORKSPACE</span>
            <h1 id="login-heading">Welcome Back</h1>
            <p>Sign in to access your staff workspace.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            <div className="login-field">
              <label htmlFor="staff-username">Username or email</label>
              <input
                autoComplete="username"
                autoCapitalize="none"
                id="staff-username"
                name="username"
                type="text"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  if (error) setError("");
                }}
                placeholder="Enter your username or email"
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
              />
            </div>

            <div className="login-field">
              <label htmlFor="staff-password">Password</label>
              <div className="password-input-wrap">
                <input
                  autoComplete="current-password"
                  id="staff-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError("");
                  }}
                  placeholder="Enter your password"
                  required
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "login-error" : undefined}
                />
                <button
                  className="password-visibility-toggle"
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && <p className="login-error" id="login-error" role="alert">{error}</p>}

            <button
              className="sign-in-button"
              type="submit"
              disabled={isSubmitting || !username.trim() || !password}
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className="auth-loading-spinner" size={18} aria-hidden="true" />
                  Signing in…
                </>
              ) : (
                <>Sign In <ArrowRight size={17} aria-hidden="true" /></>
              )}
            </button>
          </form>

          <div className="login-security-note">
            <LockKeyhole size={15} aria-hidden="true" />
            <span>Authorized staff only.</span>
          </div>
        </div>

        <div className="login-panel-footer">Zan Phones &amp; Accessories</div>
      </section>

      <aside className="auth-promo-panel" aria-label="Zan Phones brand promotion">
        <div className="promo-glow promo-glow-one" aria-hidden="true" />
        <div className="promo-glow promo-glow-two" aria-hidden="true" />
        <div className="promo-panel-inner">
          <div className="promo-topline">
            <Brand compact />
            <span className="promo-mark"><Sparkles size={15} aria-hidden="true" /> EVERYDAY TECH</span>
          </div>

          <div className="promo-copy">
            <span className="promo-kicker">MADE FOR THE WAY YOU LIVE</span>
            <h2>Technology Meets Your <em>Lifestyle.</em></h2>
            <p>Discover smartphones, accessories and everyday technology.</p>
          </div>

          {/* CSS product illustration placeholder; replace with approved store imagery when available. */}
          <div className="promo-visual" aria-hidden="true">
            <div className="promo-orbit promo-orbit-large" />
            <div className="promo-orbit promo-orbit-small" />
            <div className="promo-phone-shadow" />
            <div className="promo-phone">
              <div className="promo-phone-camera"><i /><i /><i /></div>
              <div className="promo-phone-screen">
                <span className="promo-screen-mark">Z</span>
                <span className="promo-screen-line" />
                <span className="promo-screen-line promo-screen-line-short" />
              </div>
              <span className="promo-phone-side-button" />
            </div>
            <div className="promo-floating-card promo-audio-card"><Headphones size={27} /></div>
            <div className="promo-floating-card promo-watch-card"><Watch size={24} /></div>
            <div className="promo-visual-caption">
              <span className="promo-caption-dot" />
              <span>Smartphones · Accessories · More</span>
            </div>
          </div>

          <div className="promo-footer">
            <span>Thoughtful tech for everyday moments.</span>
            <span className="promo-footer-rule" />
          </div>
        </div>
      </aside>
    </main>
  );
}
