import { emptyDb, type WorkspaceDB } from "./domain";
import type { PersistedState } from "./repo";
import { authErrorMessage, AuthRequestError, retryDelaySeconds, newPasswordError } from "./auth-errors";

const url = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, "");
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloudPilotConfigured = Boolean(url && key?.startsWith("sb_publishable_"));
const sessionKey = "business-sutra.pilot.session.v1";
export type Identity = { id: string; email?: string };
type Session = { access_token: string; refresh_token: string; expires_at?: number; expires_in?: number };
export type Backup = { revision: number; payload: PersistedState; updated_at: string };
let pendingRefresh: Promise<Session | null> | null = null;
let sessionEpoch = 0;

function readSession(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(sessionKey) ?? "null") as Session | null;
    return s?.access_token && s?.refresh_token ? s : null;
  } catch { return null; }
}

function storeSession(value: Session | null) {
  if (!value) { sessionStorage.removeItem(sessionKey); return; }
  const expires_at = value.expires_at ?? (Math.floor(Date.now() / 1000) + (value.expires_in ?? 0));
  sessionStorage.setItem(sessionKey, JSON.stringify({ ...value, expires_at }));
}

async function request(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  if (!cloudPilotConfigured) throw new Error("Cloud pilot is not configured.");
  const headers = new Headers(init.headers);
  headers.set("apikey", key!);
  if (token) headers.set("authorization", "Bearer " + token);
  if (init.body) headers.set("content-type", "application/json");
  const res = await fetch(url + path, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(15000) });
  return res;
}

async function auth(path: string, body: object): Promise<Session> {
  const res = await request("/auth/v1/" + path, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error_code?: string; code?: string };
    const code = body.error_code ?? body.code;
    throw new AuthRequestError(code, res.status, retryDelaySeconds(code, res.status, res.headers.get("Retry-After")));
  }
  return await res.json().catch(() => ({})) as Session;
}

async function validSession(): Promise<Session | null> {
  const s = readSession();
  if (!s) return null;
  if ((s.expires_at ?? 0) > Math.floor(Date.now() / 1000) + 60) return s;
  if (!pendingRefresh) {
    const epoch = sessionEpoch;
    pendingRefresh = auth("token?grant_type=refresh_token", { refresh_token: s.refresh_token })
      .then(next => {
        if (epoch !== sessionEpoch) return null;
        if (!next.access_token || !next.refresh_token) throw new Error("Incomplete session");
        storeSession(next);
        return next;
      }).catch(() => { if (epoch === sessionEpoch) storeSession(null); return null; })
      .finally(() => { pendingRefresh = null; });
  }
  return pendingRefresh;
}

async function verified(): Promise<{ user: Identity; token: string } | null> {
  const epoch = sessionEpoch;
  const s = await validSession();
  if (!s) return null;
  const res = await request("/auth/v1/user", {}, s.access_token);
  if (epoch !== sessionEpoch) return null;
  if (!res.ok) { if (res.status === 401 || res.status === 403) storeSession(null); return null; }
  const user = await res.json() as Identity;
  if (!/^[0-9a-f-]{36}$/i.test(user.id)) throw new Error("Invalid authenticated identity.");
  return { user, token: s.access_token };
}

export async function getIdentity() { return (await verified())?.user ?? null; }

export async function authenticate(mode: "signin" | "signup", email: string, password: string) {
  if (mode === "signup") { const error = newPasswordError(password); if (error) throw new Error(error); }
  sessionEpoch++;
  const epoch = sessionEpoch;
  storeSession(null);
  const s = await auth(mode === "signin" ? "token?grant_type=password" : "signup?redirect_to=" + encodeURIComponent(window.location.origin + "/"), { email: email.trim().toLowerCase(), password });
  if (epoch !== sessionEpoch) throw new Error("Authentication was interrupted.");
  if (!s.access_token || !s.refresh_token) {
    if (mode === "signup") return null;
    throw new Error("Sign-in did not return a session.");
  }
  storeSession(s);
  const identity = await getIdentity();
  if (!identity) throw new Error("Could not verify your account.");
  return identity;
}

export async function resendConfirmation(email: string) {
  await auth("resend?redirect_to=" + encodeURIComponent(window.location.origin + "/"), { type: "signup", email: email.trim().toLowerCase() });
}

export async function requestPasswordReset(email: string) {
  await auth("recover?redirect_to=" + encodeURIComponent(window.location.origin + "/"), { email: email.trim().toLowerCase() });
}

export function consumeAuthCallback(): { kind: "confirmed" | "recovery" | "error"; token?: string; message?: string } | null {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const query = new URLSearchParams(window.location.search);
  const type = hash.get("type");
  const error = hash.get("error_code") ?? query.get("error_code");
  if (!error && type !== "signup" && type !== "recovery" && !hash.has("access_token")) return null;
  // Never leave access or refresh tokens in the address bar.
  const token = hash.get("access_token");
  window.history.replaceState(null, "", window.location.pathname);
  if (error) return { kind: "error", message: authErrorMessage(error, 400) };
  if (type === "recovery" && token) return { kind: "recovery", token };
  if (type === "signup" && token) return { kind: "confirmed" };
  return { kind: "error", message: "This email link is incomplete. Request a new link and try again." };
}

export async function updateRecoveredPassword(token: string, password: string) {
  const error = newPasswordError(password); if (error) throw new Error(error);
  const res = await request("/auth/v1/user", { method: "PUT", body: JSON.stringify({ password }) }, token);
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error_code?: string; code?: string };
    throw new Error(authErrorMessage(body.error_code ?? body.code, res.status));
  }
  await request("/auth/v1/logout?scope=local", { method: "POST" }, token).catch(() => undefined);
}

export async function signOut() {
  const s = readSession();
  sessionEpoch++;
  storeSession(null);
  if (s) await request("/auth/v1/logout?scope=local", { method: "POST" }, s.access_token).catch(() => undefined);
}

export function validateBackup(raw: unknown): PersistedState {
  if (!raw || typeof raw !== "object") throw new Error("Invalid backup.");
  const data = raw as Record<string, unknown>;
  if (!data.db || typeof data.db !== "object") throw new Error("Invalid backup database.");
  const db = data.db as Record<string, unknown>;
  if (db.version !== 1) throw new Error("Unsupported backup version.");
  const template = emptyDb();
  const collections = Object.keys(template).filter(k => k !== "version");
  for (const k of collections) {
    const rows = db[k];
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== "object" || typeof row.id !== "string")) throw new Error("Invalid backup collection: " + k);
  }
  const businessIds = new Set((db.businesses as Array<{ id: string }>).map(b => b.id));
  for (const k of collections.filter(k => k !== "businesses")) {
    if ((db[k] as Array<{ businessId?: string }>).some(row => !row.businessId || !businessIds.has(row.businessId))) throw new Error("Backup contains records outside its businesses.");
  }
  const currentBusinessId = typeof data.currentBusinessId === "string" && businessIds.has(data.currentBusinessId) ? data.currentBusinessId : null;
  return { db: Object.fromEntries(Object.keys(template).map(k => [k, db[k]])) as unknown as WorkspaceDB, currentBusinessId };
}

async function forAccount(expectedId: string) {
  const result = await verified();
  if (!result || result.user.id !== expectedId) throw new Error("Session expired. Sign out and sign in again.");
  return result.token;
}

export async function readBackup(userId: string): Promise<Backup | null> {
  const token = await forAccount(userId);
  const res = await request("/rest/v1/owner_workspace_backups?select=revision,payload,updated_at&user_id=eq." + encodeURIComponent(userId), {}, token);
  if (!res.ok) throw new Error("Cloud backup could not be loaded.");
  const rows = await res.json() as Backup[];
  const row = rows[0];
  if (!row) return null;
  return { ...row, payload: validateBackup(row.payload) };
}

export async function writeBackup(userId: string, payload: PersistedState, previousRevision: number | null): Promise<number> {
  const token = await forAccount(userId);
  const validated = validateBackup(payload);
  const revision = (previousRevision ?? 0) + 1;
  const body = JSON.stringify({ user_id: userId, revision, payload: validated, updated_at: new Date().toISOString() });
  if (new TextEncoder().encode(body).length > 1900000) throw new Error("Backup exceeds the pilot size limit. Export a local backup instead.");
  const query = previousRevision === null ? "" : "?user_id=eq." + encodeURIComponent(userId) + "&revision=eq." + previousRevision;
  const res = await request("/rest/v1/owner_workspace_backups" + query, {
    method: previousRevision === null ? "POST" : "PATCH",
    headers: { prefer: "return=representation" }, body,
  }, token);
  if (res.status === 409) throw new Error("An existing cloud backup was found. Load it before saving a new revision.");
  if (!res.ok) throw new Error("Cloud save failed. Your local records are unchanged.");
  const rows = await res.json() as Array<{ revision: number }>;
  if (rows.length !== 1 || rows[0].revision !== revision) throw new Error("Backup changed on another device. Load the latest version first.");
  return revision;
}
