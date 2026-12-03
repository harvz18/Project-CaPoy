import { auth } from "./firebase";

const configuredBaseUrl = import.meta.env.VITE_ADMIN_API_BASE_URL?.trim().replace(/\/$/, "");

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!configuredBaseUrl) throw new Error("The administrator API is not configured. Set VITE_ADMIN_API_BASE_URL for the portal deployment.");
  if (!auth?.currentUser) throw new Error("Sign in to continue.");
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(`${configuredBaseUrl}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "The administrator request could not be completed.");
  return body as T;
}

export async function getAdminBinary(path: string): Promise<Response> {
  if (!configuredBaseUrl) throw new Error("The administrator API is not configured. Set VITE_ADMIN_API_BASE_URL for the portal deployment.");
  if (!auth?.currentUser) throw new Error("Sign in to continue.");
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(`${configuredBaseUrl}${path}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.error === "string" ? body.error : "The administrator document could not be loaded.");
  }
  return response;
}

export function getAdminApi<T>(path: string) {
  return request<T>(path);
}

export function postAdminApi<T>(path: string, body: Record<string, unknown>) {
  return request<T>(path, { method: "POST", body: JSON.stringify(body) });
}
