import { emptyDb, type WorkspaceDB } from "@/lib/domain";

export const STORAGE_KEY = "vestra.os.v1";
let repositoryUser: string | null = null;
// The staging demo is ephemeral and never reads/writes browser account storage.
let demoState: PersistedState | null = null;
export function startDemoRepository(state: PersistedState) { demoState = state; }
export function stopDemoRepository() { demoState = null; }
export function setRepositoryUser(userId: string | null) { demoState = null; repositoryUser = userId; }
export function repositoryKey() { return repositoryUser ? `${STORAGE_KEY}.account.${repositoryUser}` : STORAGE_KEY; }
export function saveBeforeRestore(state: PersistedState) {
  if (demoState) throw new Error("Cloud restore is unavailable in demo mode.");
  window.localStorage.setItem(`${repositoryKey()}.before-restore`, JSON.stringify(state));
}
export function replaceLocalWorkspace(state: PersistedState) {
  if (demoState) throw new Error("Cloud restore is unavailable in demo mode.");
  window.localStorage.setItem(repositoryKey(), JSON.stringify(state));
}

export interface PersistedState {
  db: WorkspaceDB;
  currentBusinessId: string | null;
}

export interface Repository {
  load(): PersistedState;
  save(state: PersistedState): void;
  clear(): void;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function migrate(raw: unknown): PersistedState {
  if (!isObject(raw)) return { db: emptyDb(), currentBusinessId: null };
  const saved = isObject(raw.db) ? raw.db : {};
  const db = {
    ...emptyDb(),
    ...saved,
    suppliers: Array.isArray(saved.suppliers) ? saved.suppliers : [],
    purchases: Array.isArray(saved.purchases) ? saved.purchases : [],
    purchaseReturns: Array.isArray(saved.purchaseReturns) ? saved.purchaseReturns : [],
    returns: Array.isArray(saved.returns) ? saved.returns : [],
    invoices: Array.isArray(saved.invoices) ? saved.invoices : [],
    leads: Array.isArray(saved.leads) ? saved.leads : [],
    branches: Array.isArray(saved.branches) ? saved.branches : (Array.isArray(saved.businesses) ? saved.businesses.map((business) => ({
      id: `br-${String(business.id)}-main`,
      businessId: String(business.id),
      name: "Main Branch",
      code: "MAIN",
      isDefault: true,
      isActive: true,
      timezone: typeof business.timezone === "string" ? business.timezone : undefined,
      createdAt: typeof business.createdAt === "string" ? business.createdAt : new Date(0).toISOString(),
      updatedAt: typeof business.updatedAt === "string" ? business.updatedAt : new Date(0).toISOString(),
    })) : []),
    businesses: Array.isArray(saved.businesses) ? saved.businesses.map((entry) => {
      const business = isObject(entry) ? entry : {};
      const enabled = Array.isArray(business.enabledModules) ? business.enabledModules as string[] : [];
      const order = Array.isArray(business.moduleOrder) ? business.moduleOrder as string[] : [];
      return {
        ...business,
        enabledModules: Array.from(new Set([...enabled, "invoices"])),
        moduleOrder: Array.from(new Set([...order, "invoices"])),
      };
    }) as WorkspaceDB["businesses"] : [],
    version: 1,
  } as WorkspaceDB;
  const currentBusinessId =
    typeof raw.currentBusinessId === "string" ? raw.currentBusinessId : null;
  return { db, currentBusinessId };
}

export const localRepository: Repository = {
  load() {
    if (demoState) return demoState;
    if (typeof window === "undefined") return { db: emptyDb(), currentBusinessId: null };
    try {
      const raw = window.localStorage.getItem(repositoryKey());
      if (!raw) return { db: emptyDb(), currentBusinessId: null };
      return migrate(JSON.parse(raw));
    } catch {
      return { db: emptyDb(), currentBusinessId: null };
    }
  },
  save(state) {
    if (demoState) { demoState = state; return; }
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(repositoryKey(), JSON.stringify(state));
    } catch {
      // Quota exceeded — keep working in memory.
    }
  },
  clear() {
    if (demoState) { demoState = { db: emptyDb(), currentBusinessId: null }; return; }
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(repositoryKey());
  },
};
