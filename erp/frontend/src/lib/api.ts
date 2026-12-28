export class ApiError extends Error {
  constructor(message: string, public status: number, public errors: { field?: string; message: string }[] = [], public code?: string) {
    super(message);
  }
}

// These answer 401/400 on their own terms; refreshing the session would not help.
const NO_REFRESH = ["/auth/login", "/auth/refresh", "/auth/signup", "/auth/verify-email", "/auth/forgot-password",
  "/auth/reset-password", "/auth/resend-verification"];

const csrfCookie = () => document.cookie.match(/(?:^|; )erp_csrf_token=([^;]*)/)?.[1];

async function csrfToken() {
  return csrfCookie() ?? (await fetch("/api/v1/auth/csrf", { credentials: "same-origin" }).then((r) => r.json()).then((j) => j.data.csrfToken as string).catch(() => ""));
}

async function send(path: string, method: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET") headers["x-csrf-token"] = await csrfToken();
  return fetch(`/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin" })
    .catch(() => { throw new ApiError("The server could not be reached. Check your connection and try again.", 0); });
}

/**
 * Refresh tokens rotate and a reused one revokes the session, so only one refresh may run
 * at a time, across tabs too. Whoever waited first checks whether it is still needed.
 */
let refreshing: Promise<boolean> | null = null;
function refresh() {
  const run = async (): Promise<boolean> => (await send("/auth/me", "GET")).ok || (await send("/auth/refresh", "POST")).ok;
  if (refreshing) return refreshing;
  const locked = navigator.locks ? (navigator.locks.request("erp-refresh", run) as unknown as Promise<boolean>) : run();
  refreshing = locked.finally(() => (refreshing = null));
  return refreshing;
}

let onSessionExpired: () => void = () => {};
export const setOnSessionExpired = (handler: () => void) => { onSessionExpired = handler; };

async function call(path: string, method: string, body?: unknown, quiet = false) {
  let res = await send(path, method, body);
  if (res.status === 403 && method !== "GET" && (await res.clone().json().catch(() => null))?.code === "CSRF_INVALID") {
    document.cookie = "erp_csrf_token=; Max-Age=0; path=/";
    res = await send(path, method, body);
  }
  if (res.status === 401 && !NO_REFRESH.includes(path)) {
    if (await refresh()) res = await send(path, method, body);
    if (res.status === 401 && !quiet) onSessionExpired();
  }
  return res;
}

async function failure(res: Response) {
  const json = await res.json().catch(() => null);
  const message = res.status >= 500 || !json?.message ? "Something went wrong on our end. Please try again." : (json.message as string);
  return new ApiError(message, res.status, json?.errors, json?.code);
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown, quiet = false): Promise<T> {
  const res = await call(path, method, body, quiet);
  if (!res.ok) throw await failure(res);
  return (await res.json()).data as T;
}

/** A file from the API (PDF, spreadsheet, image), with the same session handling. */
export async function apiFile(path: string, method = "GET", body?: unknown) {
  const res = await call(path, method, body);
  if (!res.ok) throw await failure(res);
  return res.blob();
}

export async function download(path: string, fileName: string) {
  const url = URL.createObjectURL(await apiFile(path));
  const link = Object.assign(document.createElement("a"), { href: url, download: fileName });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
