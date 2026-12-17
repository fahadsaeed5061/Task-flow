const API = "/api";

async function request(path, options = {}) {
  const token = localStorage.getItem("taskflow_token");
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}

export const api = {
  captcha: () => request("/auth/captcha"),
  login: (email, password, captchaToken, captchaAnswer) => request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password, captchaToken, captchaAnswer }),
  }),
  requestPasswordReset: (email) => request("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  }),
  resetPassword: (token, password, confirmPassword) => request("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password, confirmPassword }),
  }),
  dashboard: () => request("/dashboard"),
  employees: {
    list: (search = "") => request(`/employees${search ? `?search=${encodeURIComponent(search)}` : ""}`),
    create: (body) => request("/employees", { method: "POST", body: JSON.stringify(body) }),
    update: (id, body) => request(`/employees/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    delete: (id) => request(`/employees/${id}`, { method: "DELETE" }),
  },
  tasks: {
    list: (params = {}) => {
      const query = new URLSearchParams(params).toString();
      return request(`/tasks${query ? `?${query}` : ""}`);
    },
    create: (body) => request("/tasks", { method: "POST", body: JSON.stringify(body) }),
    update: (id, body) => request(`/tasks/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    setStatus: (id, status) => request(`/tasks/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
    complete: (id) => request(`/tasks/${id}/complete`, { method: "PATCH" }),
    delete: (id) => request(`/tasks/${id}`, { method: "DELETE" }),
  },
};
