import * as React from "react";
import { Eye, EyeOff, ArrowRight, ArrowLeft, Mail, LockKeyhole, ShieldCheck, LayoutDashboard, Boxes, ChartNoAxesCombined, CircleAlert, CheckCircle2, LoaderCircle } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { emptyDb, CORE_IMPLEMENTED } from "@/lib/domain";
import { createWorkspace, upsertProduct, upsertCustomer } from "@/lib/services";
import { setRepositoryUser, saveBeforeRestore, replaceLocalWorkspace, startDemoRepository, stopDemoRepository } from "@/lib/repo";
import { cloudPilotConfigured, authenticate, getIdentity, signOut, readBackup, writeBackup, resendConfirmation, requestPasswordReset, consumeAuthCallback, updateRecoveredPassword, type Identity } from "@/lib/cloud-pilot";

import { AuthRequestError, newPasswordError } from "@/lib/auth-errors";
import { canonicalSnapshot, canEnableAutoBackup } from "@/lib/backup-sync";
import type { PersistedState } from "@/lib/repo";

type Mode = "signin" | "signup" | "forgot" | "recovery";
const fieldClass = "h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-3 text-[14px] text-slate-900 outline-none transition focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10 placeholder:text-slate-400";
export function CloudPilotGate({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<Identity | null>(null);
  const [demo, setDemo] = React.useState(false);
  const demoAllowed = cloudPilotConfigured && import.meta.env.VITE_ENABLE_DEMO === "true";
  const [loading, setLoading] = React.useState(cloudPilotConfigured);
  const [message, setMessage] = React.useState<{ text: string; ok: boolean } | null>(null);
  const [mode, setMode] = React.useState<Mode>("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [show, setShow] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [recoveryToken, setRecoveryToken] = React.useState("");
  const [needsVerification, setNeedsVerification] = React.useState(false);
  const [resendUntil, setResendUntil] = React.useState(0);
  const [remaining, setRemaining] = React.useState(0);
  const [emailBlockedUntil, setEmailBlockedUntil] = React.useState(0);
  const [clock, setClock] = React.useState(0);
  const emailWait = Math.max(0, Math.ceil((emailBlockedUntil - clock) / 1000));
  React.useEffect(() => {
    const tick = () => setClock(Date.now());
    tick();
    try { setEmailBlockedUntil(Number(sessionStorage.getItem("bs.email.cooldown")) || 0); } catch { /* storage unavailable */ }
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  function recordEmailThrottle(e: unknown) {
    if (!(e instanceof AuthRequestError) || e.status !== 429 || e.code !== "over_email_send_rate_limit") return;
    const until = Date.now() + e.retryAfterSeconds * 1000;
    setClock(Date.now()); setEmailBlockedUntil(until);
    try { sessionStorage.setItem("bs.email.cooldown", String(until)); } catch { /* storage unavailable */ }
  }
  function enter(identity: Identity) {
    setRepositoryUser(identity.id);
    useAppStore.setState({ hydrated: false, db: emptyDb(), currentBusinessId: null });
    setUser(identity);
  }
  React.useEffect(() => {
    if (!cloudPilotConfigured) return;
    let active = true;
    const callback = consumeAuthCallback();
    if (callback) {
      if (callback.kind === "recovery" && callback.token) {
        setRecoveryToken(callback.token); setMode("recovery");
      } else if (callback.kind === "confirmed") {
        setMessage({text:"Email confirmation received. Sign in to continue.",ok:true});
      } else setMessage({text:callback.message ?? "Request a new email link.",ok:false});
      setLoading(false);
      return;
    }
    getIdentity().then(identity => { if (active && identity) enter(identity); })
      .catch(() => { if (active) setMessage({text:"Could not verify your session. Sign in again.",ok:false}); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  React.useEffect(() => {
    if (!resendUntil) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((resendUntil-Date.now())/1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [resendUntil]);

  async function openDemo() {
    if (!demoAllowed || busy) return;
    setBusy(true);
    try {
      await signOut();
      const result = createWorkspace(emptyDb(), {
        name: "Demo Retail Store", industry: "retail", businessType: "Sole proprietor",
        country: "India", currency: "INR", timezone: "Asia/Kolkata",
        brandColors: [], themePreset: "modern", appearance: "light",
        enabledModules: [...CORE_IMPLEMENTED], ownerName: "Demo Owner",
      });
      let db = result.db;
      for (const [name, cost, price, stock] of [
        ["Notebook", 45, 80, 40], ["Desk organizer", 140, 249, 15], ["Water bottle", 180, 299, 5],
      ] as const) {
        db = upsertProduct(db,{ businessId:result.business.id, name, costPrice:cost, sellingPrice:price, stock, minStock:8, unit:"pcs" }).db;
      }
      db = upsertCustomer(db,{businessId:result.business.id,name:"Sample Customer"}).db;
      const snapshot = {db,currentBusinessId:result.business.id};
      setRepositoryUser(null); startDemoRepository(snapshot);
      useAppStore.setState({ ...snapshot, hydrated: true });
      setPassword(""); setShow(false); setRecoveryToken(""); setDemo(true);
    } catch { setMessage({text:"Could not open the demo. Try again.",ok:false}); }
    finally { setBusy(false); }
  }
  function exitDemo() {
    stopDemoRepository();
    useAppStore.setState({ db: emptyDb(), currentBusinessId:null, hydrated:false });
    setDemo(false); changeMode("signin");
  }
  function changeMode(next: Mode) {
    setMode(next); setPassword(""); setConfirm(""); setShow(false); setMessage(null);
    setNeedsVerification(false);
    if (next !== "recovery") setRecoveryToken("");
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || ((mode === "signup" || mode === "forgot") && emailWait > 0)) return;
    if (mode === "signup" || mode === "recovery") { const error = newPasswordError(password); if (error) { setMessage({text:error,ok:false}); return; } }
    setBusy(true); setMessage(null);
    try {
      if (mode === "forgot") {
        await requestPasswordReset(email);
        setMessage({text:"If this email has an account, a reset link has been requested. Check your inbox and spam folder.",ok:true});
        return;
      }
      if (mode === "recovery") {
        if (!recoveryToken || password !== confirm) throw new Error("Passwords do not match, or the recovery link is invalid.");
        await updateRecoveredPassword(recoveryToken,password);
        await signOut();
        changeMode("signin"); setMessage({text:"Password updated. Sign in with your new password.",ok:true});
        return;
      }
      const identity = await authenticate(mode, email, password);
      setPassword("");
      if (identity) enter(identity);
      else { setMode("signin"); setNeedsVerification(true); setMessage({text:"Check your inbox and spam folder for the verification email, then sign in.",ok:true}); }
    } catch (e) {
      const text = e instanceof Error ? e.message : "Could not connect. Check your internet connection.";
      recordEmailThrottle(e);
      if (e instanceof AuthRequestError && (e.code === "email_not_confirmed" || (e.code === "over_email_send_rate_limit" && mode === "signup"))) {
        setMode("signin"); setNeedsVerification(true); setPassword(""); setShow(false);
      }
      setMessage({text,ok:false});
    } finally { setBusy(false); }
  }
  async function resend() {
    if (busy || remaining || emailWait || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      if (!busy && !remaining && !emailWait) setMessage({text:"Enter a valid email address first.",ok:false});
      return;
    }
    setBusy(true); setMessage(null);
    try {
      await resendConfirmation(email);
      setMessage({text:"Verification email requested. Check your inbox and spam folder.",ok:true});
      setResendUntil(Date.now()+60000);
    } catch (e) { recordEmailThrottle(e); setMessage({text:e instanceof Error ? e.message : "Unable to resend the email.",ok:false}); }
    finally { setBusy(false); }
  }
  if (!cloudPilotConfigured) return <>{children}</>;
  if (loading) return <main className="flex min-h-dvh items-center justify-center gap-3 bg-slate-50 text-slate-700"><LoaderCircle className="size-5 animate-spin" /> Checking your account…</main>;
  if (demo && demoAllowed) return <>
    <aside className="relative z-50 flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950 lg:ml-[264px]">
      <span><strong>Demo workspace</strong> · Fictional data only. Changes disappear when you exit or reload. No cloud access.</span>
      <button type="button" className="rounded-lg border border-amber-300 bg-white px-3 py-2 font-semibold" onClick={exitDemo}>Exit demo</button>
    </aside>
    {children}
  </>;
  if (user) return <>
    <BackupBar key={user.id} user={user} onExit={async () => {
      await signOut(); setUser(null);
      useAppStore.setState({ hydrated:false,db:emptyDb(),currentBusinessId:null });
      setRepositoryUser(null); changeMode("signin");
    }} />
    {children}
  </>;
  const title = mode==="signup" ? "Create your account" : mode==="forgot" ? "Reset your password" : mode==="recovery" ? "Choose a new password" : "Welcome back";
  const subtitle = mode==="signup" ? "Start with your own business workspace." : mode==="forgot" ? "Enter your email to request a secure reset link." : mode==="recovery" ? "Use at least 12 characters for your new password." : "Sign in to manage your business.";
  return <main className="min-h-dvh bg-white text-slate-900 lg:grid lg:grid-cols-[minmax(380px,0.85fr)_1.15fr]">
    <aside className="relative hidden min-h-dvh flex-col overflow-hidden bg-[#102033] p-8 text-white lg:flex xl:p-12">
      <div className="pointer-events-none absolute -right-48 -top-48 size-[540px] rounded-full border border-teal-200/10" />
      <div className="pointer-events-none absolute -bottom-40 -left-36 size-[440px] rounded-full bg-teal-400/5" />
      <div className="relative flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-[#16747A] text-xl font-bold">B</span><span className="text-xl font-semibold tracking-tight">Business Sutra</span></div>
      <div className="relative my-auto max-w-md py-9">
        <p className="mb-5 text-xs font-semibold uppercase tracking-[0.22em] text-teal-300">Your business, connected</p>
        <h1 className="text-4xl font-semibold leading-[1.13] tracking-tight xl:text-5xl">Run your business.<br/>Stay in control.</h1>
        <p className="mt-5 text-base leading-7 text-slate-300">Sales, inventory, customers and everyday operations in one workspace.</p>
        <div className="mt-7 space-y-3">
          {([{Icon:LayoutDashboard,title:"One connected workspace",detail:"Organize your daily operations."},{Icon:Boxes,title:"Sales & inventory",detail:"Track your stock and business activity."},{Icon:ChartNoAxesCombined,title:"Clear business insights",detail:"Understand your numbers at a glance."}]).map(({Icon,title,detail})=><div key={title} className="flex items-center gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5"><Icon className="size-5 text-teal-300"/></span><div><p className="text-sm font-medium">{title}</p><p className="mt-1 text-xs text-slate-400">{detail}</p></div></div>)}
        </div>
      </div>
      <p className="relative text-xs text-slate-400">Business Sutra · Owner preview</p>
    </aside>
    <section className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 sm:px-12">
      <div className="w-full max-w-[400px]">
        <div className="mb-10 flex items-center gap-3 lg:hidden"><span className="grid size-10 place-items-center rounded-xl bg-[#16747A] text-lg font-bold text-white">B</span><span className="text-lg font-semibold tracking-tight">Business Sutra</span></div>
        {(mode==="forgot"||mode==="recovery") && <button type="button" onClick={()=>changeMode("signin")} className="mb-5 flex items-center gap-2 text-sm font-medium text-teal-700"><ArrowLeft className="size-4"/> Back to sign in</button>}
        <h2 className="text-[30px] font-semibold leading-tight tracking-[-0.04em]">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">{subtitle}</p>
        {demoAllowed && (mode==="signin" || mode==="signup") && <button type="button" disabled={busy} onClick={()=>void openDemo()} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-900 disabled:opacity-50"><LayoutDashboard className="size-4"/> Explore demo workspace <ArrowRight className="size-4"/></button>}
        <form onSubmit={submit} className="mt-8 space-y-5">
          {mode!=="recovery" && <label className="block text-sm font-medium">Email address<span className="relative mt-2 block"><Mail className="pointer-events-none absolute left-3.5 top-3.5 size-5 text-slate-400"/><input type="email" autoComplete="email" placeholder="you@company.com" className={fieldClass} value={email} onChange={e=>{setEmail(e.target.value);setNeedsVerification(false);}} required disabled={busy}/></span></label>}
          {mode!=="forgot" && <label className="block text-sm font-medium">{mode==="recovery"?"New password":"Password"}<span className="relative mt-2 block"><LockKeyhole className="pointer-events-none absolute left-3.5 top-3.5 size-5 text-slate-400"/><input type={show?"text":"password"} autoComplete={mode==="signin"?"current-password":"new-password"} minLength={mode==="signin"?1:12} placeholder={mode==="signin"?"Enter password":"At least 12 characters"} className={fieldClass+" pr-12"} value={password} onChange={e=>setPassword(e.target.value)} required disabled={busy}/><button type="button" aria-label={show?"Hide password":"Show password"} onClick={()=>setShow(!show)} className="absolute right-1 top-1 grid size-10 place-items-center rounded-lg text-slate-500 hover:bg-slate-50">{show?<EyeOff className="size-4"/>:<Eye className="size-4"/>}</button></span></label>}
          {mode==="recovery" && <label className="block text-sm font-medium">Confirm new password<input type={show?"text":"password"} autoComplete="new-password" minLength={12} className={fieldClass+" mt-2 !pl-3"} value={confirm} onChange={e=>setConfirm(e.target.value)} required disabled={busy}/></label>}
          {mode==="signin" && <div className="flex justify-end"><button type="button" disabled={busy} onClick={()=>changeMode("forgot")} className="text-sm font-semibold text-teal-700 hover:underline">Forgot password?</button></div>}
          {message && <div role={message.ok?"status":"alert"} className={"flex items-start gap-2 rounded-xl border p-3 text-[13px] leading-5 "+(message.ok?"border-teal-200 bg-teal-50 text-teal-900":"border-rose-200 bg-rose-50 text-rose-800")}>{message.ok?<CheckCircle2 className="mt-0.5 size-4 shrink-0"/>:<CircleAlert className="mt-0.5 size-4 shrink-0"/>}<span>{message.text}</span></div>}
          {emailWait > 0 && <p className="text-xs leading-5 text-slate-500" role="status">Email sending is temporarily limited. Existing confirmation links can still be used. Try a new email request in about {Math.ceil(emailWait/60)} min.</p>}
          {(needsVerification || mode==="signin") && <button type="button" disabled={busy||remaining>0||emailWait>0} onClick={()=>void resend()} className="w-full rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-teal-800 disabled:opacity-50">{remaining>0?"Resend in "+remaining+"s":"Resend verification email"}</button>}
          <button type="submit" disabled={busy||((mode==="signup"||mode==="forgot")&&emailWait>0)} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16747A] px-4 text-sm font-semibold text-white transition hover:bg-[#105f64] disabled:opacity-60">{busy?<LoaderCircle className="size-4 animate-spin"/>:null}{busy?"Please wait…":mode==="signin"?"Sign in":mode==="signup"?"Create account":mode==="forgot"?"Send reset link":"Update password"}{!busy&&<ArrowRight className="size-4"/>}</button>
        </form>
        {(mode==="signin"||mode==="signup") && <p className="mt-7 text-center text-sm text-slate-500">{mode==="signin"?"New to Business Sutra?":"Already have an account?"} <button type="button" disabled={busy} onClick={()=>changeMode(mode==="signin"?"signup":"signin")} className="font-semibold text-teal-700 hover:underline">{mode==="signin"?"Create account":"Sign in"}</button></p>}
        <div className="mt-6 flex items-start gap-2 border-t border-slate-100 pt-5 text-xs leading-5 text-slate-500"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal-700"/><p>Owner preview · Test data only. Shared team access is not yet enabled. Owner auto-backup is available after sign-in.</p></div>
      </div>
    </section>
  </main>;
}

function currentSnapshot(): PersistedState {
  const { db, currentBusinessId } = useAppStore.getState();
  return { db, currentBusinessId };
}

function BackupBar({ user, onExit }: { user: Identity; onExit: () => Promise<void> }) {
  const hydrated = useAppStore(s=>s.hydrated);
  const [auto, setAuto] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [status, setStatus] = React.useState("Manual");
  const revision = React.useRef<number | null>(null);
  const baseline = React.useRef<string | null>(null);
  const locked = React.useRef(false);
  const active = React.useRef(false);
  const mounted = React.useRef(true);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  function cancelTimer() { if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; } }
  function pause() { active.current = false; cancelTimer(); setAuto(false); setStatus("Manual"); }
  React.useEffect(() => { mounted.current = true; return () => { mounted.current = false; active.current = false; cancelTimer(); }; }, []);

  async function save(snapshot: PersistedState) {
    const fingerprint = canonicalSnapshot(snapshot);
    const next = await writeBackup(user.id, snapshot, revision.current);
    revision.current = next;
    baseline.current = fingerprint;
    return next;
  }

  React.useEffect(() => {
    if (!auto || !hydrated) return;
    let disposed = false;
    function schedule() {
      if (!active.current || disposed) return;
      cancelTimer();
      timer.current = setTimeout(() => { void flush(); }, 1800);
    }
    async function flush() {
      if (!active.current || disposed) return;
      if (locked.current) { schedule(); return; }
      const snapshot = currentSnapshot();
      if (canonicalSnapshot(snapshot) === baseline.current) return;
      locked.current = true; setBusy(true); setStatus("Saving…");
      try {
        await save(snapshot);
        if (!disposed && mounted.current) { setStatus("Saved"); setMessage(""); }
      } catch (e) {
        active.current = false; cancelTimer();
        if (!disposed && mounted.current) {
          setAuto(false); setStatus("Paused");
          setMessage((e instanceof Error ? e.message : "Cloud backup failed.") + " Your local workspace is retained. Export it before resolving any conflict.");
        }
      } finally {
        locked.current = false;
        if (!disposed && mounted.current) {
          setBusy(false);
          if (active.current && canonicalSnapshot(currentSnapshot()) !== baseline.current) schedule();
        }
      }
    }
    const unsubscribe = useAppStore.subscribe((state,previous)=>{
      if (state.db !== previous.db || state.currentBusinessId !== previous.currentBusinessId) {
        if (active.current) setStatus("Unsaved changes");
        schedule();
      }
    });
    schedule();
    return () => { disposed = true; unsubscribe(); cancelTimer(); };
  }, [auto, hydrated, user.id]);

  async function perform(action: "save" | "load" | "exit" | "auto") {
    if (locked.current) return;
    if (action === "auto" && active.current) { pause(); return; }
    locked.current = true; setBusy(true); setMessage("");
    try {
      if (action === "exit") {
        if (window.confirm("Sign out? Local records remain on this device. Export or save changes before leaving.")) {
          pause(); await onExit();
        }
        return;
      }
      if (action === "auto") {
        // Never adopt a remote revision over different local contents.
        // First require an explicit user decision to restore/export.
        const remote = await readBackup(user.id);
        const local = currentSnapshot();
        if (!canEnableAutoBackup(local, remote?.payload ?? null)) throw new Error("Cloud and local workspaces differ. Export your local backup, then use Load cloud backup to resolve the difference.");
        revision.current = remote?.revision ?? null;
        baseline.current = remote ? canonicalSnapshot(remote.payload) : null;
        if (!remote) await save(local);
        active.current = true; setAuto(true); setStatus("Saved");
        setMessage("Automatic owner backup enabled for this session.");
      } else if (action === "save") {
        const next = await save(currentSnapshot());
        setStatus("Saved"); setMessage("Cloud backup saved (revision " + next + ").");
      } else {
        const backup = await readBackup(user.id);
        if (!backup) { revision.current=null; baseline.current=null; setMessage("No cloud backup exists for this account."); return; }
        if (!window.confirm("Restore this cloud backup? Your current local workspace will be saved separately on this device before replacement.")) return;
        saveBeforeRestore(currentSnapshot());
        replaceLocalWorkspace(backup.payload);
        useAppStore.setState({ db: backup.payload.db, currentBusinessId: backup.payload.currentBusinessId ?? backup.payload.db.businesses[0]?.id ?? null });
        revision.current = backup.revision;
        baseline.current = canonicalSnapshot(backup.payload);
        setStatus("Saved"); setMessage("Cloud backup restored. Previous local state retained in this browser.");
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Action failed.");
      setStatus("Action needed");
    } finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  function exportBackup() {
    try {
      const data = new Blob([JSON.stringify(currentSnapshot(),null,2)],{type:"application/json"});
      const url = URL.createObjectURL(data);
      const link = document.createElement("a"); link.href=url; link.download="business-sutra-backup-"+new Date().toISOString().slice(0,10)+".json";
      document.body.appendChild(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage("Backup export started. Store this file privately; it contains workspace data.");
    } catch { setMessage("Could not export backup. Please try again."); }
  }
  const button = "rounded-lg border border-border bg-background px-3 py-2 font-medium transition hover:bg-muted disabled:opacity-50";
  return <aside className="relative z-50 border-b border-border bg-card px-4 py-2.5 text-xs text-foreground lg:ml-[264px]">
    <div className="flex flex-wrap items-center gap-2">
      <div className="mr-auto min-w-0"><p className="font-semibold">Cloud workspace <span className="ml-1 rounded-md bg-muted px-2 py-0.5 font-normal">{status}</span></p><p className="mt-0.5 truncate text-muted-foreground">{user.email ?? "Signed in"}</p></div>
      <button type="button" disabled={busy||!hydrated} onClick={()=>void perform("auto")} className={button}>{auto?"Pause auto-backup":"Enable auto-backup"}</button>
      <button type="button" disabled={busy||!hydrated||auto} onClick={()=>void perform("save")} className={button}>Save</button>
      <button type="button" disabled={busy||!hydrated||auto} onClick={()=>void perform("load")} className={button}>Restore</button>
      <button type="button" disabled={!hydrated} onClick={exportBackup} className={button}>Export JSON</button>
      <button type="button" disabled={busy} onClick={()=>void perform("exit")} className={button}>Sign out</button>
    </div>
    <p className="mt-1.5 text-muted-foreground">Owner-only backup, not shared-team sync. Test data only. Unsaved changes may remain local if you close the app.</p>
    {message && <p role="status" className="mt-1.5 font-medium">{message}</p>}
  </aside>;
}
