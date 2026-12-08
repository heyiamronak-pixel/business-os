import * as React from "react";
import { useAppStore } from "@/lib/store";
import { emptyDb } from "@/lib/domain";
import { setRepositoryUser, saveBeforeRestore, replaceLocalWorkspace } from "@/lib/repo";
import { cloudPilotConfigured, authenticate, getIdentity, signOut, readBackup, writeBackup, type Identity } from "@/lib/cloud-pilot";

export function CloudPilotGate({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<Identity | null>(null);
  const [loading, setLoading] = React.useState(cloudPilotConfigured);
  const [error, setError] = React.useState("");
  const [mode, setMode] = React.useState<"signin" | "signup">("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  function enter(identity: Identity) {
    setRepositoryUser(identity.id);
    useAppStore.setState({ hydrated: false, db: emptyDb(), currentBusinessId: null });
    setUser(identity);
  }

  React.useEffect(() => {
    if (!cloudPilotConfigured) return;
    let active = true;
    getIdentity().then(identity => { if (active && identity) enter(identity); })
      .catch(() => { if (active) setError("Could not verify your session. Sign in again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (!cloudPilotConfigured) return <>{children}</>;
  if (loading) return <main className="p-8 text-center">Checking your account…</main>;
  if (user) return <>
    <BackupBar key={user.id} user={user} onExit={async () => {
      await signOut();
      setUser(null);
      useAppStore.setState({ hydrated: false, db: emptyDb(), currentBusinessId: null });
      setRepositoryUser(null);
      setPassword("");
    }} />
    {children}
  </>;

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const identity = await authenticate(mode, email, password);
      setPassword("");
      if (identity) enter(identity);
      else { setMode("signin"); setError("Check your email to confirm your account, then sign in."); }
    } catch (e) { setError(e instanceof Error ? e.message : "Sign-in failed."); }
    finally { setBusy(false); }
  }

  return <main className="flex min-h-dvh items-center justify-center bg-background p-5">
    <section className="w-full max-w-md rounded-3xl border bg-card p-7 shadow-xl">
      <h1 className="text-2xl font-semibold">Business Sutra</h1>
      <p className="mt-2 text-sm text-muted-foreground">Owner cloud pilot · Use test data only. Shared team access and automatic sync are not enabled.</p>
      <div className="my-5 flex gap-2">
        {(["signin","signup"] as const).map(m => <button type="button" key={m} disabled={busy} className={"flex-1 rounded-lg border p-2 text-sm " + (mode===m ? "bg-primary text-primary-foreground" : "")} onClick={() => {setMode(m);setError("");}}>{m === "signin" ? "Sign in" : "Create account"}</button>)}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm">Email<input className="mt-1 w-full rounded-lg border bg-background p-3" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
        <label className="block text-sm">Password<input className="mt-1 w-full rounded-lg border bg-background p-3" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode==="signup" ? 8 : 1} value={password} onChange={e=>setPassword(e.target.value)} required /></label>
        {error && <p role="status" className="text-sm">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-primary p-3 font-semibold text-primary-foreground" type="submit">{busy ? "Connecting…" : mode==="signin" ? "Sign in" : "Create account"}</button>
      </form>
      <p className="mt-4 text-xs text-muted-foreground">Account passwords are handled by Supabase Auth. The existing unlinked browser workspace is not automatically uploaded or imported.</p>
    </section>
  </main>;
}

function BackupBar({ user, onExit }: { user: Identity; onExit: () => Promise<void> }) {
  const hydrated = useAppStore(s=>s.hydrated);
  const [revision, setRevision] = React.useState<number | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  async function perform(action: "save" | "load" | "exit") {
    setBusy(true); setMessage("");
    try {
      if (action === "exit") {
        if (window.confirm("Sign out? Account-specific local records remain on this device. Save a cloud backup first if needed.")) await onExit();
        return;
      }
      const { db, currentBusinessId } = useAppStore.getState();
      if (action === "save") {
        const next = await writeBackup(user.id, { db, currentBusinessId }, revision);
        setRevision(next);
        setMessage("Cloud backup saved (revision " + next + ").");
      } else {
        const backup = await readBackup(user.id);
        if (!backup) { setMessage("No cloud backup exists for this account."); return; }
        if (!window.confirm("Restore this cloud backup? Your current local workspace will be saved separately on this device before replacement.")) return;
        saveBeforeRestore({ db, currentBusinessId });
        replaceLocalWorkspace(backup.payload);
        useAppStore.setState({ db: backup.payload.db, currentBusinessId: backup.payload.currentBusinessId ?? backup.payload.db.businesses[0]?.id ?? null });
        setRevision(backup.revision);
        setMessage("Cloud backup restored. Previous local state retained in this browser.");
      }
    } catch (e) { setMessage(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
  }
  return <aside className="relative z-50 border-b bg-card px-3 py-2 text-xs text-foreground lg:ml-[264px]">
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-auto min-w-0 break-all">Owner pilot · {user.email ?? "Signed in"}</span>
      <button type="button" disabled={busy||!hydrated} onClick={()=>void perform("save")} className="rounded-lg border px-3 py-2">Save cloud backup</button>
      <button type="button" disabled={busy||!hydrated} onClick={()=>void perform("load")} className="rounded-lg border px-3 py-2">Load cloud backup</button>
      <button type="button" disabled={busy} onClick={()=>void perform("exit")} className="rounded-lg border px-3 py-2">Sign out</button>
    </div>
    <p className="mt-1 text-muted-foreground">Manual backup only. Browser storage is not encrypted; avoid shared devices and real customer data.</p>
    {message && <p role="status" className="mt-1 font-medium">{message}</p>}
  </aside>;
}
