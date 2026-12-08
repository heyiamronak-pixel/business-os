// JSON object property order can change on PostgreSQL jsonb round trips.
// Array order remains significant. No data is discarded by this comparison.
export function canonicalSnapshot(value: unknown): string {
  function normalize(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(normalize);
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,x])=>[k,normalize(x)]));
    }
    return v;
  }
  return JSON.stringify(normalize(value)) ?? "null";
}
export function canEnableAutoBackup(local: unknown, remote: unknown | null): boolean {
  return remote === null || canonicalSnapshot(local) === canonicalSnapshot(remote);
}
