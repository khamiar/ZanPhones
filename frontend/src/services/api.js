import axios from "axios";

const LOCAL_API_BASE_URL = "http://localhost:8000/api/v1/";
const DEFAULT_API_BASE_URL = import.meta.env.DEV
  ? LOCAL_API_BASE_URL
  : "/api/v1/";

function resolveApiBaseUrl(configuredValue) {
  const value = configuredValue?.trim() || DEFAULT_API_BASE_URL;
  const isAbsoluteUrl = /^[a-z][a-z\d+.-]*:\/\//i.test(value);

  if (import.meta.env.PROD && value.startsWith("//")) {
    throw new Error("Production VITE_API_BASE_URL must be an HTTPS or same-origin URL.");
  }

  if (import.meta.env.PROD && isAbsoluteUrl) {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const isLocalHost =
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname === "::1" ||
      hostname === "0.0.0.0" ||
      hostname.startsWith("127.");
    if (url.protocol !== "https:" || isLocalHost || url.username || url.password) {
      throw new Error(
        "Production VITE_API_BASE_URL must use HTTPS and cannot point to localhost.",
      );
    }
  }

  return value.endsWith("/") ? value : `${value}/`;
}

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
const REFRESH_TOKEN_KEY = "zanphones-refresh-token";
export const AUTH_SESSION_EXPIRED_EVENT = "zanphones:auth-session-expired";

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

let accessToken = null;
let refreshPromise = null;

export function getAccessToken() {
  return accessToken;
}

export function getRefreshToken() {
  try {
    return window.sessionStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthTokens({ access, refresh }) {
  if (!access || !refresh) {
    throw new Error("Authentication response did not include both tokens.");
  }

  accessToken = access;
  try {
    window.sessionStorage.setItem(REFRESH_TOKEN_KEY, refresh);
  } catch {
    accessToken = null;
    throw new Error("Could not store the authentication session in this browser.");
  }
}

export function clearAuthTokens() {
  accessToken = null;
  try {
    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // The in-memory access token is still cleared if browser storage is blocked.
  }
}

function notifySessionExpired() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT));
  }
}

export function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;

  const refresh = getRefreshToken();
  if (!refresh) {
    clearAuthTokens();
    notifySessionExpired();
    return Promise.reject(new Error("Authentication session expired."));
  }

  refreshPromise = axios
    .post(
      `${API_BASE_URL}auth/refresh/`,
      { refresh },
      { headers: { "Content-Type": "application/json" } },
    )
    .then(({ data }) => {
      setAuthTokens({ access: data.access, refresh: data.refresh });
      return data.access;
    })
    .catch((error) => {
      clearAuthTokens();
      notifySessionExpired();
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

api.interceptors.request.use((config) => {
  if (config.skipAuth) {
    delete config.headers.Authorization;
    config.__accessToken = null;
    return config;
  }

  config.__accessToken = accessToken;
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    if (error.response?.status !== 401 || !config || config.skipAuthRefresh) {
      return Promise.reject(error);
    }

    if (config.__authRetry) {
      clearAuthTokens();
      notifySessionExpired();
      return Promise.reject(error);
    }

    // Public storefront requests opt out. Requests made without an access
    // token also have nothing to refresh.
    if (config.skipAuth || !config.__accessToken) {
      return Promise.reject(error);
    }

    config.__authRetry = true;
    try {
      // A parallel request may already have refreshed the token while this
      // request was in flight. Reuse that token instead of refreshing twice.
      const token =
        accessToken && config.__accessToken !== accessToken
          ? accessToken
          : await refreshAccessToken();
      config.headers.Authorization = `Bearer ${token}`;
      return api.request(config);
    } catch {
      return Promise.reject(error);
    }
  },
);

export default api;
