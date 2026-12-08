import axios from "axios";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Attach JWT token to every request if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ─── Auth API ────────────────────────────────────────────

export const registerUser = (data) => api.post("/auth/register", data);
export const loginUser = (data) => api.post("/auth/login", data);
export const verifyOtp = (otpToken, code) => api.post("/auth/verify-otp", { otpToken, code });
export const resendOtp = (otpToken) => api.post("/auth/resend-otp", { otpToken });
export const getWalletLoginMessage = (walletAddress) => api.post("/auth/wallet/nonce", { walletAddress });
export const walletLogin = (walletAddress, signature) => api.post("/auth/wallet/login", { walletAddress, signature });
export const getMe = () => api.get("/auth/me");

// ─── Profile (investor / property owner) ─────────────────

export const switchAccountType = (accountType) => api.patch("/users/me/account-type", { accountType });
export const getWalletLinkMessage = () => api.post("/users/me/wallet/nonce");
export const linkWallet = (walletAddress, signature) => api.post("/users/me/wallet", { walletAddress, signature });
export const unlinkWallet = () => api.delete("/users/me/wallet");

// ─── Admin verification ──────────────────────────────────

export const getAdminSummary = () => api.get("/admin/summary");
export const getUsers = (status) => api.get("/admin/users", { params: status ? { status } : {} });
export const verifyUser = (id, decision, reason) => api.patch(`/admin/users/${id}/verification`, { decision, reason });
export const verifyProperty = (id, decision, reason) =>
  api.patch(`/admin/properties/${id}/verification`, { decision, reason });

// An owner's change to a live listing: the admin applies it or sends it back
export const reviewChangeRequest = (id, decision, reason) =>
  api.patch(`/admin/properties/${id}/change-request`, { decision, reason });

// ─── Property API ────────────────────────────────────────

export const getProperties = (params) => api.get("/properties", { params });
export const getMyProperties = () => api.get("/properties/mine");
export const getPropertyById = (id) => api.get(`/properties/${id}`);

export const createProperty = (formData) =>
  api.post("/properties", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const updateProperty = (id, formData) =>
  api.put(`/properties/${id}`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const deleteProperty = (id) => api.delete(`/properties/${id}`);

// ─── Blockchain (FYP-1 Final) ────────────────────────────

export const getChainStatus = () => api.get("/blockchain/status");
export const getRecentActivity = (limit) => api.get("/blockchain/activity", { params: limit ? { limit } : undefined });
export const getPropertyOnChain = (id) => api.get(`/properties/${id}/onchain`);
// ─── FYP-2 Mid: dashboard, history, ownership records, transfers ───

export const getMyHoldings = () => api.get("/users/me/holdings");
export const getMyTransactions = () => api.get("/users/me/transactions");
export const getPropertyHolders = (id) => api.get(`/properties/${id}/holders`);

export const getTokenizePreview = (id) => api.get(`/admin/properties/${id}/tokenize-preview`);
export const tokenizeProperty = (id, data) => api.post(`/admin/properties/${id}/tokenize`, data);
export const syncUserChain = (id) => api.post(`/admin/users/${id}/sync-chain`);
export const syncAllUsersChain = () => api.post("/admin/chain/sync-users");
export default api;
