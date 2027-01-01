import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Cloud, CloudUpload, LogOut, Check, Download, Trash2 } from "lucide-react";
import { validateLedgerBackup } from "./ledgerCore.js";

// Only a publishable/anon key belongs in this browser client. RLS scopes rows to auth.uid().
const url = import.meta.env.VITE_SUPABASE_URL || "https://vknfzovucjburprkxdds.supabase.co";
const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const client = url && anonKey ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

export default function CloudBackups({ data, onRestore }) {
  const [session,setSession] = useState(null);
  const [email,setEmail] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [backups,setBackups] = useState([]);
  const [lastSync,setLastSync] = useState("");
  const [ready,setReady] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const currentUser = session?.user?.id;

  useEffect(() => {
    mounted.current = true;
    if (!client) { setReady(true); return () => { mounted.current = false; }; }
    let alive = true;
    const init = async () => {
      try {
        const {data,error} = await client.auth.getSession();
        if(error) throw error;
        if(alive) setSession(data.session);
      } catch(error) {
        if(alive) setMessage("Could not check cloud sign-in: "+(error?.message||"connection error"));
      } finally {
        if(alive) setReady(true);
      }
    };
    init();
    const {data:listener}=client.auth.onAuthStateChange((_event,next)=>{ if(alive) setSession(next); });
    return () => { alive=false;mounted.current=false;listener.subscription.unsubscribe(); };
  }, []);

  const loadBackups = async userId => {
    if(!client || !userId) return false;
    try {
      const {data:rows,error}=await client.from("ledger_backups").select("id,created_at,payload").eq("user_id",userId).order("created_at",{ascending:false}).limit(10);
      if(error) throw error;
      if(mounted.current && session?.user?.id===userId) setBackups(rows||[]);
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

  const signIn = async event => {
    event.preventDefault();
    if(!client || !email.trim() || inFlight.current) return;
    inFlight.current=true;setBusy(true);setMessage("");
    try {
      const {error}=await client.auth.signInWithOtp({email:email.trim(),options:{emailRedirectTo:window.location.origin+window.location.pathname}});
      if(error) throw error;
      setMessage("Check your email for a secure sign-in link.");
    } catch(error) {
      setMessage("Sign-in failed: "+(error?.message||"connection error"));
    } finally {
      inFlight.current=false;if(mounted.current)setBusy(false);
    }
  };

  const signOut = async () => {
    if(!client || inFlight.current) return;
    inFlight.current=true;setBusy(true);setMessage("");
    try {
      const {error}=await client.auth.signOut();
      if(error) throw error;
      setSession(null);setBackups([]);setMessage("Signed out.");
    } catch(error) {
      setMessage("Could not sign out: "+(error?.message||"connection error"));
    } finally {
      inFlight.current=false;if(mounted.current)setBusy(false);
    }
  };

  const saveCloudBackup = async (automatic=false) => {
    const userId=currentUser;
    if(!client || !userId || inFlight.current) return false;
    inFlight.current=true;setBusy(true);setMessage("");
    try {
      const payload={...data,backupVersion:2,app:"Ledger",exportedAt:new Date().toISOString()};
      const validation=validateLedgerBackup(payload);
      if(!validation.valid) throw new Error("Local data failed backup validation: "+validation.error);
      const {error}=await client.from("ledger_backups").insert({user_id:userId,payload});
      if(error) throw error;
      const {data:oldRows,error:pruneError}=await client.from("ledger_backups").select("id").eq("user_id",userId).order("created_at",{ascending:false}).range(10,99);
      if(pruneError) throw pruneError;
      if(oldRows?.length) {
        const {error:deleteError}=await client.from("ledger_backups").delete().eq("user_id",userId).in("id",oldRows.map(row=>row.id));
        if(deleteError) throw deleteError;
      }
      if(mounted.current && session?.user?.id===userId) {
        await loadBackups(userId);
        setLastSync(new Date().toISOString());
        setMessage(automatic?"Automatic cloud backup saved.":"Cloud backup created.");
      }
      return true;
    } catch(error) {
      if(mounted.current && session?.user?.id===userId) setMessage("Cloud backup failed: "+(error?.message||"connection error")+". Your on-device data is unchanged.");
      return false;
    } finally {
      inFlight.current=false;if(mounted.current)setBusy(false);
    }
  };

  useEffect(() => {
    if(!currentUser || !ready) return;
    const timer=setTimeout(()=>{saveCloudBackup(true);},1800);
    return ()=>clearTimeout(timer);
  }, [data,currentUser,ready]);

  const downloadBackup = backup => {
    if(!backup?.payload) return;
    const validation=validateLedgerBackup(backup.payload);
    if(!validation.valid) { setMessage("This cloud backup cannot be downloaded as a valid Ledger backup: "+validation.error);return; }
    const blob=new Blob([JSON.stringify(backup.payload,null,2)],{type:"application/json"});
    const href=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=href;
    link.download="ledger-cloud-backup-"+new Date(backup.created_at).toISOString().slice(0,10)+".json";
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(href),1000);
    setMessage("Cloud backup downloaded.");
  };

  const deleteBackup = async backup => {
    const userId=currentUser;
    if(!backup?.id || !userId || !client || inFlight.current) return;
    if(!window.confirm("Permanently delete this cloud backup? This cannot be undone.")) return;
    inFlight.current=true;setBusy(true);setMessage("");
    try {
      const {error}=await client.from("ledger_backups").delete().eq("id",backup.id).eq("user_id",userId);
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

  const restore = backup => {
    if(!backup?.payload) return;
    const validation=validateLedgerBackup(backup.payload);
    if(!validation.valid) { setMessage("Restore blocked: "+validation.error);return; }
    if(!window.confirm("Restore this cloud backup to this device? Your current device data will first be saved as an on-device restore point.")) return;
    try {
      const restored=onRestore?.(backup.payload);
      if(restored===true) setMessage("Cloud backup restored to this device.");
      else setMessage("Restore was not completed. Your current device data was left unchanged.");
    } catch(error) {
      setMessage("Restore failed: "+(error?.message||"could not save to this device"));
    }
  };

  if(!client) return <section className="settings-card cloud-backup-card"><h3><Cloud size={17}/> Cloud backups</h3><p>Cloud backups are not configured in this build. Add the GitHub Actions secrets <strong>VITE_SUPABASE_URL</strong> and <strong>VITE_SUPABASE_ANON_KEY</strong> to enable them. Never use a service-role key in the browser.</p></section>;
  if(!ready) return <section className="settings-card cloud-backup-card"><h3><Cloud size={17}/> Cloud backups</h3><p>Connecting…</p></section>;
  if(!session) return <section className="settings-card cloud-backup-card"><h3><Cloud size={17}/> Cloud backups</h3><p>Sign in with your email to keep private backups in your Supabase account. Your device copy remains available if cloud sync is offline.</p><form className="cloud-signin" onSubmit={signIn}><label>Email address<input type="email" required autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} placeholder="you@example.com"/></label><button className="primary" type="submit" disabled={busy}>{busy?"Sending…":"Send secure sign-in link"}</button></form>{message&&<p className="import-help">{message}</p>}</section>;
  return <section className="settings-card cloud-backup-card"><div className="cloud-head"><h3><Cloud size={17}/> Cloud backups</h3><button type="button" className="text-button" disabled={busy} onClick={signOut}><LogOut size={15}/> Sign out</button></div><p>Signed in as <strong>{session.user.email}</strong>. Ledger automatically saves a cloud restore point when your data changes and keeps the 10 latest backups.</p><div className="backup-status"><strong><Check size={15}/> {backups.length} cloud backup{backups.length===1?"":"s"}</strong><span>{lastSync?"Last sync "+new Date(lastSync).toLocaleString():"Your cloud backup history is available below."}</span></div><button className="secondary cloud-manual" type="button" disabled={busy} onClick={()=>saveCloudBackup(false)}><CloudUpload size={16}/> {busy?"Saving…":"Back up now"}</button>{message&&<p className="import-help">{message}</p>}<div className="backup-history"><strong>Latest cloud backups</strong>{backups.length?backups.map(item=><div className="backup-row" key={item.id}><span>{new Date(item.created_at).toLocaleString()}<small>{item.payload?.entries?.length||0} transactions</small></span><div className="backup-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>downloadBackup(item)} aria-label="Download backup"><Download size={15}/> Download</button><button type="button" className="secondary" disabled={busy} onClick={()=>restore(item)}>Restore</button><button type="button" className="secondary danger" disabled={busy} onClick={()=>deleteBackup(item)} aria-label="Delete backup"><Trash2 size={15}/></button></div></div>):<p className="import-help">No cloud backups yet. One will be created after your data is saved.</p>}</div><p className="import-help">Backups are private to your signed-in account. Keep your exported file backup as an additional fallback.</p></section>;
}
