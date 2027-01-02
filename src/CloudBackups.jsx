import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Cloud, CloudUpload, LogOut, Check, Download, Trash2 } from "lucide-react";
import { validateLedgerBackup } from "./ledgerCore.js";
import { cloudBackupRetryDelay, pruneCloudBackups } from "./cloudBackupUtils.js";

// Only a publishable/anon key belongs in this browser client. RLS scopes rows to auth.uid().
const url = import.meta.env.VITE_SUPABASE_URL || "https://vknfzovucjburprkxdds.supabase.co";
const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const client = url && anonKey ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

export default function CloudBackups({ data, onRestore, clientOverride, autoBackupEnabled = true }) {
  const supabase = clientOverride || client;
  const [session,setSession] = useState(null);
  const [email,setEmail] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [backups,setBackups] = useState([]);
  const [lastSync,setLastSync] = useState("");
  const [ready,setReady] = useState(false);
  const [pendingConfirmation,setPendingConfirmation] = useState(null);
  const inFlight = useRef(false);
  const latestData = useRef(data);
  const retryTimer = useRef(null);
  const retryCount = useRef(0);
  const pendingAuto = useRef(false);
  latestData.current = data;
  const mounted = useRef(true);
  const currentUser = session?.user?.id;

  useEffect(() => {
    mounted.current = true;
    if (!supabase) { setReady(true); return () => { mounted.current = false; }; }
    let alive = true;
    const init = async () => {
      try {
        const {data,error} = await supabase.auth.getSession();
        if(error) throw error;
        if(alive) setSession(data.session);
      } catch(error) {
        if(alive) setMessage("Could not check cloud sign-in: "+(error?.message||"connection error"));
      } finally {
        if(alive) setReady(true);
      }
    };
    init();
    const {data:listener}=supabase.auth.onAuthStateChange((_event,next)=>{ if(alive) setSession(next); });
    return () => { alive=false;mounted.current=false;listener.subscription.unsubscribe(); };
  }, []);

  const loadBackups = async userId => {
    if(!supabase || !userId) return false;
    try {
      const {data:rows,error}=await supabase.from("ledger_backups").select("id,created_at,payload").eq("user_id",userId).order("created_at",{ascending:false}).limit(10);
      if(error) throw error;
      if(mounted.current && session?.user?.id===userId) {
        const enriched=(rows||[]).map(row=>({id:row.id,created_at:row.created_at,sizeBytes:new Blob([JSON.stringify(row.payload||{})]).size}));
        setBackups(enriched);
        if(enriched[0]?.created_at)setLastSync(enriched[0].created_at);
      }
      return true;
    } catch(error) {
      if(mounted.current && session?.user?.id===userId) setMessage("Could not load cloud backups: "+(error?.message||"connection error"));
      return false;
    }
  };

  useEffect(() => {
    if(!currentUser) { setBackups([]); return; }
    loadBackups(currentUser);
  }, [currentUser]);

  const fetchBackupPayload = async backup => {
    if (!backup?.id || !currentUser || !supabase) throw new Error("This cloud backup is no longer available.");
    const { data: record, error } = await supabase.from("ledger_backups")
      .select("payload").eq("id", backup.id).eq("user_id", currentUser).single();
    if (error) throw error;
    if (!record?.payload) throw new Error("The backup payload is missing.");
    return record.payload;
  };

  const signIn = async event => {
    event.preventDefault();
    if(!supabase || !email.trim() || inFlight.current) return;
    inFlight.current=true;setBusy(true);setMessage("");
    try {
      const {error}=await supabase.auth.signInWithOtp({email:email.trim(),options:{emailRedirectTo:window.location.origin+window.location.pathname}});
      if(error) throw error;
      setMessage("Check your email for a secure sign-in link.");
    } catch(error) {
      setMessage("Sign-in failed: "+(error?.message||"connection error"));
    } finally {
      inFlight.current=false;if(mounted.current)setBusy(false);
    }
  };

  const signOut = async () => {
    if(!supabase || inFlight.current) return;
    inFlight.current=true;setBusy(true);setMessage("");
    try {
      const {error}=await supabase.auth.signOut();
      if(error) throw error;
      setSession(null);setBackups([]);setMessage("Signed out.");
    } catch(error) {
      setMessage("Could not sign out: "+(error?.message||"connection error"));
    } finally {
      inFlight.current=false;if(mounted.current)setBusy(false);
    }
  };

  const saveCloudBackup = async (automatic=false, snapshot=latestData.current) => {
    const userId=currentUser;
    if(!supabase || !userId) return false;
    if(inFlight.current) {
      if(automatic) pendingAuto.current=true;
      return false;
    }
    inFlight.current=true;setBusy(true);setMessage("");
    try {
      const payload={...snapshot,backupVersion:2,app:"Ledger",exportedAt:new Date().toISOString()};
      const validation=validateLedgerBackup(payload);
      if(!validation.valid) throw new Error("Local data failed backup validation: "+validation.error);
      const {error}=await supabase.from("ledger_backups").insert({user_id:userId,payload});
      if(error) throw error;
      let retentionWarning="";
      try { await pruneCloudBackups(supabase,userId,10); }
      catch(error) { retentionWarning=" The backup was saved, but old-backup cleanup needs another attempt: "+(error?.message||"connection error"); }
      if(mounted.current && session?.user?.id===userId) {
        await loadBackups(userId);
        setLastSync(new Date().toISOString());
        setMessage((automatic?"Automatic cloud backup saved.":"Cloud backup created.")+retentionWarning);
      }
      retryCount.current=0;
      if(retryTimer.current) { clearTimeout(retryTimer.current);retryTimer.current=null; }
      return true;
    } catch(error) {
      if(mounted.current && session?.user?.id===userId) {
        if(automatic && retryCount.current<3) {
          const delay=cloudBackupRetryDelay(++retryCount.current);
          setMessage("Automatic cloud backup failed. Retrying in "+Math.round(delay/1000)+" seconds. "+(error?.message||"connection error"));
          if(retryTimer.current) clearTimeout(retryTimer.current);
          retryTimer.current=setTimeout(()=>{retryTimer.current=null;saveCloudBackup(true,latestData.current);},delay);
        } else setMessage("Cloud backup failed: "+(error?.message||"connection error")+". Your on-device data is unchanged.");
      }
      return false;
    } finally {
      inFlight.current=false;
      if(mounted.current) setBusy(false);
      if(pendingAuto.current && mounted.current && session?.user?.id===userId) {
        pendingAuto.current=false;
        setTimeout(()=>saveCloudBackup(true,latestData.current),500);
      }
    }
  };

  useEffect(() => {
    if(!currentUser || !ready || !autoBackupEnabled) return;
    retryCount.current=0;
    if(retryTimer.current) { clearTimeout(retryTimer.current);retryTimer.current=null; }
    const timer=setTimeout(()=>{saveCloudBackup(true,latestData.current);},1800);
    return ()=>clearTimeout(timer);
  }, [data,currentUser,ready,autoBackupEnabled]);

  useEffect(()=>()=>{if(retryTimer.current)clearTimeout(retryTimer.current);},[]);

  const downloadBackup = async backup => {
    if (!backup?.id || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      const payload = await fetchBackupPayload(backup);
      const validation = validateLedgerBackup(payload);
      if (!validation.valid) throw new Error("This cloud backup cannot be downloaded as a valid Ledger backup: " + validation.error);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = "ledger-cloud-backup-" + new Date(backup.created_at).toISOString().slice(0, 10) + ".json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      setMessage("Cloud backup downloaded.");
    } catch (error) {
      setMessage("Could not download backup: " + (error?.message || "connection error"));
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const deleteBackup = async backup => {
    const userId=currentUser;
    if(!backup?.id || !userId || !supabase || inFlight.current) return;
    inFlight.current=true;setBusy(true);setMessage("");
    try {
      const {error}=await supabase.from("ledger_backups").delete().eq("id",backup.id).eq("user_id",userId);
      if(error) throw error;
      if(mounted.current && session?.user?.id===userId) {
        setBackups(items=>items.filter(item=>item.id!==backup.id));
        setMessage("Cloud backup deleted.");
      }
    } catch(error) {
      if(mounted.current) setMessage("Could not delete backup: "+(error?.message||"connection error"));
    } finally {
      inFlight.current=false;if(mounted.current)setBusy(false);
    }
  };

  const restore = async backup => {
    if (!backup?.id || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      const payload = await fetchBackupPayload(backup);
      const validation = validateLedgerBackup(payload);
      if (!validation.valid) throw new Error("Restore blocked: " + validation.error);
      const restored = await onRestore?.(payload);
      if (restored === true) setMessage("Cloud backup restored to this device.");
      else setMessage("Restore was not completed. Your current device data was left unchanged.");
    } catch (error) {
      setMessage("Restore failed: " + (error?.message || "could not save to this device"));
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const dialogRef = useRef(null);
  useEffect(() => {
    if (!pendingConfirmation) return;
    const previouslyFocused = document.activeElement;
    const dialog = dialogRef.current;
    const focusable = () => [...(dialog?.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])];
    focusable()[0]?.focus();
    const onKeyDown = event => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPendingConfirmation(null);
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); dialog?.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog?.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [pendingConfirmation]);


  const messageIsError=/failed|could not|blocked|not completed|invalid/i.test(message);
  const backupAge = value => { const ms=Date.now()-new Date(value).getTime(); if(!Number.isFinite(ms))return "Age unavailable"; if(ms<60000)return "Just now"; if(ms<3600000)return Math.floor(ms/60000)+" min ago"; if(ms<86400000)return Math.floor(ms/3600000)+" hr ago"; return Math.floor(ms/86400000)+" days ago"; };
  if(!supabase) return <section className="settings-card cloud-backup-card" aria-label="Cloud backup setup"><h3><Cloud size={17}/> Cloud backups</h3><p>Cloud backups are not configured in this build. Add the GitHub Actions secrets <strong>VITE_SUPABASE_URL</strong> and <strong>VITE_SUPABASE_ANON_KEY</strong> to enable them. Never use a service-role key in the browser.</p></section>;
  if(!ready) return <section className="settings-card cloud-backup-card" aria-busy="true"><h3><Cloud size={17}/> Cloud backups</h3><p className="state-panel loading" role="status" aria-live="polite">Connecting to your cloud backup account…</p></section>;
  if(!session) return <section className="settings-card cloud-backup-card"><h3><Cloud size={17}/> Cloud backups</h3><p>Sign in with your email to keep private backups in your Supabase account. Your device copy remains available if cloud sync is offline. Local restore points stay in this browser; downloaded JSON backups are separate portable files. Cloud backups are stored remotely in your signed-in account.</p><form className="cloud-signin" onSubmit={signIn}><label>Email address<input type="email" required autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} placeholder="you@example.com"/></label><button className="primary" type="submit" disabled={busy}>{busy?"Sending…":"Send secure sign-in link"}</button></form>{message&&<p className="import-help" role={messageIsError?"alert":"status"} aria-live={messageIsError?"assertive":"polite"}>{message}</p>}</section>;
  return <><section className="settings-card cloud-backup-card" aria-busy={busy}><div className="cloud-head"><h3><Cloud size={17}/> Cloud backups</h3><button type="button" className="text-button" disabled={busy} onClick={signOut}><LogOut size={15}/> Sign out</button></div><p>Signed in as <strong>{session.user.email}</strong>. Ledger automatically saves a cloud restore point when your data changes and keeps the 10 latest backups.</p><div className="backup-status"><strong><Check size={15}/> {backups.length} cloud backup{backups.length===1?"":"s"}</strong><span>{lastSync?"Last successful backup "+new Date(lastSync).toLocaleString():"Your cloud backup history is available below."}</span></div><button className="secondary cloud-manual" type="button" disabled={busy} onClick={()=>saveCloudBackup(false)}><CloudUpload size={16}/> {busy?"Saving…":"Back up now"}</button>{message&&<p className="import-help" role={messageIsError?"alert":"status"} aria-live={messageIsError?"assertive":"polite"}>{message}</p>}<div className="backup-history"><strong>Latest cloud backups</strong>{backups.length?backups.map(item=><div className="backup-row" key={item.id}><span>{new Date(item.created_at).toLocaleString()}<small>{backupAge(item.created_at)} · {(Number(item.sizeBytes||0)/1024).toFixed(1)} KB · Saved restore point</small></span><div className="backup-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>downloadBackup(item)} aria-label="Download backup"><Download size={15}/> Download</button><button type="button" className="secondary" disabled={busy} onClick={()=>setPendingConfirmation({kind:"restore",backup:item})}>Restore</button><button type="button" className="secondary danger" disabled={busy} onClick={()=>setPendingConfirmation({kind:"delete",backup:item})} aria-label="Delete backup"><Trash2 size={15}/></button></div></div>):<div className="state-panel"><strong>No cloud backups yet</strong><p>A restore point will appear here after your data is saved.</p></div>}</div><p className="import-help">Backups are private to your signed-in account. Keep your exported file backup as an additional fallback.</p></section>{pendingConfirmation&&<div className="modal-backdrop" onMouseDown={event=>event.target===event.currentTarget&&setPendingConfirmation(null)}><section ref={dialogRef} className="modal delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="cloud-confirm-title" aria-describedby="cloud-confirm-copy" aria-busy={busy} tabIndex={-1}><div className="modal-head"><div><div className="eyebrow">PLEASE CONFIRM</div><h2 id="cloud-confirm-title">{pendingConfirmation.kind==="delete"?"Delete cloud backup?":"Restore cloud backup?"}</h2></div><button type="button" className="icon-btn" aria-label="Close confirmation" onClick={()=>setPendingConfirmation(null)}>×</button></div><p id="cloud-confirm-copy" className="delete-confirm-copy">{pendingConfirmation.kind==="delete"?"Permanently delete this cloud backup from your signed-in cloud account? This cannot be undone, and this cloud copy cannot be restored after deletion. On-device restore points and downloaded JSON files are separate and will not be deleted.":"Restore this cloud backup to this device? Your current device data will first be saved as an on-device restore point."}</p><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>setPendingConfirmation(null)}>Cancel</button><button type="button" className={pendingConfirmation.kind==="delete"?"danger":"primary"} disabled={busy} onClick={()=>{const pending=pendingConfirmation;setPendingConfirmation(null);if(pending.kind==="delete")deleteBackup(pending.backup);else void restore(pending.backup);}}>{pendingConfirmation.kind==="delete"?"Delete backup":"Restore backup"}</button></div></section></div>}</>;
}
