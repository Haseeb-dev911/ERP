export class ApiError extends Error {
  constructor(message: string, public status: number, public errors: { field?: string; message: string }[] = [], public code?: string) {
    super(message);
  }
}

const csrf = () => document.cookie.match(/(?:^|; )erp_csrf=([^;]*)/)?.[1] ?? "";

function send(path: string, method: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET") headers["x-csrf-token"] = csrf();
  return fetch(`/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin" });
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

async function call(path: string, method: string, body?: unknown) {
  let res = await send(path, method, body);
  if (res.status === 401 && !["/auth/login", "/auth/register"].includes(path)) {
    if (await refresh()) res = await send(path, method, body);
    if (res.status === 401) window.location.assign("/login");
  }
  return res;
}

async function failure(res: Response) {
  const json = await res.json().catch(() => null);
  return new ApiError(json?.message ?? "The server could not be reached.", res.status, json?.errors, json?.code);
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await call(path, method, body);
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
