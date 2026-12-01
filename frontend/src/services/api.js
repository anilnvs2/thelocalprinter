import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000/api",
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthEndpoint = error.config?.url?.includes("/auth/login") || error.config?.url?.includes("/auth/signup") || error.config?.url?.includes("/auth/send-otp") || error.config?.url?.includes("/auth/verify-otp");
    if (error.response?.status === 401 && !isAuthEndpoint) {
      localStorage.removeItem("token");
      window.location.href = "/login";
    }
    // Subscription paywall: send the user to /search, where the gate shows
    // the plan cards. If already there, reload so the gate re-checks status
    // (it may have expired mid-session while children were mounted).
    if (
      error.response?.status === 402 &&
      error.response?.data?.code === "SUBSCRIPTION_REQUIRED"
    ) {
      const path = window.location.pathname;
      if (!path.startsWith("/search")) {
        window.location.href = "/search";
      } else {
        window.location.reload();
      }
    }
    return Promise.reject(error);
  }
);

export default api;
