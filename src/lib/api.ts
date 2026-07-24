import axios from "axios";

const api = axios.create({
  baseURL: "/api",
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("admin_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      console.error("[API Error]", {
        status: error.response.status,
        url: error.config?.url ?? error.message,
        method: error.config?.method ?? "unknown",
        responseBody: JSON.stringify(error.response.data).substring(0, 500),
        message: error.message,
        timestamp: new Date().toISOString(),
      });
      if (error.response.status === 401) {
        if (typeof window !== "undefined") {
          localStorage.removeItem("admin_token");
          window.location.href = "/admin/login";
        }
      }
    } else if (error.request) {
      console.error("[API Error] No response received:", {
        url: error.config?.url ?? error.message,
        method: error.config?.method ?? "unknown",
        message: error.message,
        timestamp: new Date().toISOString(),
      });
    }
    return Promise.reject(error);
  }
);

export default api;
