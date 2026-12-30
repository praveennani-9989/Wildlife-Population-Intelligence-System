/**
 * Centralized API service for Wildlife Population Intelligence System.
 * All backend calls go through this module — no hardcoded URLs in components.
 */

const BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

// ============================================================
// AUTH HELPERS
// ============================================================

export const getToken = () => localStorage.getItem("wl_token");
export const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem("wl_user") || "null");
  } catch {
    return null;
  }
};

export const saveAuth = (token, user) => {
  localStorage.setItem("wl_token", token);
  localStorage.setItem("wl_user", JSON.stringify(user));
};

export const clearAuth = () => {
  localStorage.removeItem("wl_token");
  localStorage.removeItem("wl_user");
};

// ============================================================
// BASE FETCH WRAPPER
// ============================================================

async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = { ...options.headers };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      detail = err.detail || JSON.stringify(err);
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail);
  }

  if (res.status === 204) return null;
  return res.json();
}

// ============================================================
// AUTH ENDPOINTS
// ============================================================

export const authAPI = {
  register: (data) =>
    apiFetch("/register", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  login: async (username, password) => {
    const form = new URLSearchParams();
    form.append("username", username);
    form.append("password", password);

    const res = await fetch(`${BASE_URL}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Login failed.");
    }

    return res.json();
  },

  me: () => apiFetch("/me"),

  changePassword: (currentPassword, newPassword) =>
    apiFetch("/change-password", {
      method: "POST",
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    }),
};

// ============================================================
// ADMIN ENDPOINTS
// ============================================================

export const adminAPI = {
  listUsers: () => apiFetch("/admin/users"),
  toggleUserActive: (userId) =>
    apiFetch(`/admin/users/${userId}/toggle-active`, { method: "PATCH" }),
};

// ============================================================
// DETECTION ENDPOINTS
// ============================================================

function _appendMetadata(form, { latitude, longitude, locationName, notes } = {}) {
  if (latitude !== "" && latitude != null) form.append("latitude", String(latitude));
  if (longitude !== "" && longitude != null) form.append("longitude", String(longitude));
  if (locationName) form.append("location_name", locationName);
  if (notes) form.append("notes", notes);
}

export const detectAPI = {
  image: (file, meta = {}) => {
    const form = new FormData();
    form.append("file", file);
    _appendMetadata(form, meta);
    return apiFetch("/sightings/detect/image", { method: "POST", body: form });
  },

  audio: (file, meta = {}) => {
    const form = new FormData();
    form.append("file", file);
    _appendMetadata(form, meta);
    return apiFetch("/sightings/detect/audio", { method: "POST", body: form });
  },
};

// ============================================================
// SIGHTINGS ENDPOINTS
// ============================================================

function _buildFilterQuery(params = {}) {
  const q = new URLSearchParams();
  if (params.species) q.set("species", params.species);
  if (params.detection_type) q.set("detection_type", params.detection_type);
  if (params.date_from) q.set("date_from", params.date_from);
  if (params.date_to) q.set("date_to", params.date_to);
  if (params.min_confidence !== "" && params.min_confidence != null) {
    q.set("min_confidence", params.min_confidence);
  }
  if (params.search) q.set("search", params.search);
  if (params.limit != null) q.set("limit", params.limit);
  if (params.offset != null) q.set("offset", params.offset);
  return q.toString();
}

export const sightingsAPI = {
  getAll: (params = {}) => apiFetch(`/sightings/?${_buildFilterQuery(params)}`),

  getById: (id) => apiFetch(`/sightings/${id}`),

  delete: (id) => apiFetch(`/sightings/${id}`, { method: "DELETE" }),

  analysis: () => apiFetch("/sightings/analysis"),

  statsDaily: (days = 30) => apiFetch(`/sightings/stats/daily?days=${days}`),

  statsWeekly: () => apiFetch("/sightings/stats/weekly"),

  statsByType: () => apiFetch("/sightings/stats/species-by-type"),

  conservation: () => apiFetch("/sightings/stats/conservation"),

  map: () => apiFetch("/sightings/map"),

  exportCSV: (params = {}) => `${BASE_URL}/sightings/export/csv?${_buildFilterQuery(params)}`,

  downloadCSV: async (params = {}) => {
    const token = getToken();
    const res = await fetch(sightingsAPI.exportCSV(params), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wildlife_sightings_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

// ============================================================
// HEALTH CHECK
// ============================================================

export const systemAPI = {
  health: () => apiFetch("/health"),
};

// ============================================================
// UTILITY: Build URL for uploaded files
// ============================================================

export const fileURL = (filePath) => {
  if (!filePath) return null;
  const normalized = filePath.replace(/\\/g, "/");
  if (normalized.includes("uploads/")) {
    const after = normalized.substring(normalized.indexOf("uploads/"));
    return `${BASE_URL}/${after}`;
  }
  return `${BASE_URL}/${normalized}`;
};
