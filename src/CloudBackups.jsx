import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Cloud, CloudUpload, LogOut, Check, Download, Trash2 } from "lucide-react";

// Publishable keys are intended for browser clients; row-level security protects user data.
const url = import.meta.env.VITE_SUPABASE_URL || "https://vknfzovucjburprkxdds.supabase.co";
const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6jUmn4jV8-GcsCQpavRTzg_NInsU--V";
const client = url && anonKey ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

export default function CloudBackups({ data, onRestore }) {
  const [session,setSession] = useState(null);
  const [email,setEmail] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [backups,setBackups] = useState([]);
  const [lastSync,setLastSync] = useState("");
  const [ready,setReady] = useState(false);
  const currentUser = session?.user?.id;

  useEffect(() => {
    if (!client) { setReady(true); return; }
    let alive = true;
    client.auth.getSession().then(({data}) => { if(alive){setSession(data.session);setReady(true);} });
    const {data:listener}=client.auth.onAuthStateChange((_event,next)=>{ if(alive)setSession(next); });
    return () => { alive=false; listener.subscription.unsubscribe(); };
  }, []);

  const loadBackups = async () => {
    if(!client || !currentUser)return;
    const {data,error}=await client.from("ledger_backups").select("id,created_at,payload").eq("user_id",currentUser).order("created_at",{ascending:false}).limit(10);
    if(error){setMessage("Could not load cloud backups: "+error.message);return;}
    setBackups(data||[]);
  };

  useEffect(() => { loadBackups(); }, [currentUser]);

  const signIn = async e => {
    e.preventDefault();
    if(!client || !email.trim())return;
    setBusy(true);setMessage("");
    const {error}=await client.auth.signInWithOtp({email:email.trim(),options:{emailRedirectTo:window.location.origin+window.location.pathname}});
    setBusy(false);setMessage(error?"Sign-in failed: "+error.message:"Check your email for a secure sign-in link.");
  };
  const signOut = async () => { if(!client)return; await client.auth.signOut();setSession(null);setBackups([]);setMessage("Signed out."); };
  const saveCloudBackup = async (automatic=false) => {
    if(!client || !currentUser)return;
    setBusy(true);setMessage("");
    const payload={...data,backupVersion:2,app:"Ledger",exportedAt:new Date().toISOString()};
    const {error}=await client.from("ledger_backups").insert({user_id:currentUser,payload});
    if(error){setMessage("Cloud backup failed: "+error.message+". Your on-device data is unchanged.");setBusy(false);return;}
    const {data:oldRows}=await client.from("ledger_backups").select("id").eq("user_id",currentUser).order("created_at",{ascending:false}).range(10,99);
    if(oldRows?.length)await client.from("ledger_backups").delete().eq("user_id",currentUser).in("id",oldRows.map(row=>row.id));
    await loadBackups();
    setLastSync(new Date().toISOString());
    setMessage(automatic?"Cloud backup updated.":"Cloud backup created.");
    setBusy(false);
  };

  useEffect(() => {
    if(!currentUser || !ready)return;
    const timer=setTimeout(()=>saveCloudBackup(true),1800);
    return ()=>clearTimeout(timer);
  }, [data,currentUser,ready]);

  const downloadBackup = backup => {
    if(!backup?.payload)return;
    const blob=new Blob([JSON.stringify(backup.payload,null,2)],{type:"application/json"});
    const href=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=href;
    link.download="ledger-cloud-backup-"+new Date(backup.created_at).toISOString().slice(0,10)+".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(href);
    setMessage("Cloud backup downloaded.");
  };

  const deleteBackup = async backup => {
    if(!backup?.id || !currentUser)return;
    if(!window.confirm("Permanently delete this cloud backup? This cannot be undone."))return;
    setBusy(true);setMessage("");
    const {error}=await client.from("ledger_backups").delete().eq("id",backup.id).eq("user_id",currentUser);
    if(error)setMessage("Could not delete backup: "+error.message);
    else {setBackups(items=>items.filter(item=>item.id!==backup.id));setMessage("Cloud backup deleted.");}
    setBusy(false);
  };

  const restore = backup => {
    if(!backup?.payload || !Array.isArray(backup.payload.entries))return;
    if(!window.confirm("Restore this cloud backup? Your current device data will be replaced. Export a file backup first if you may need it."))return;
    onRestore(backup.payload);
    setMessage("Cloud backup restored to this device.");
  };

  if(!url || !anonKey) return <section className="settings-card cloud-backup-card"><h3><Cloud size={17}/> Cloud backups</h3><p>Cloud backup is ready to configure, but the Supabase project settings are not connected to this build yet.</p><div className="backup-reminder">Add the GitHub Actions secrets <strong>VITE_SUPABASE_URL</strong> and <strong>VITE_SUPABASE_ANON_KEY</strong> after creating your Supabase project. Never use a service-role key here.</div></section>;
  if(!ready) return <section className="settings-card cloud-backup-card"><h3><Cloud size={17}/> Cloud backups</h3><p>Connecting…</p></section>;
  if(!session) return <section className="settings-card cloud-backup-card"><h3><Cloud size={17}/> Cloud backups</h3><p>Sign in with your email to keep private backups in your Supabase account. Your device copy remains available if cloud sync is offline.</p><form className="cloud-signin" onSubmit={signIn}><label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><button className="primary" type="submit" disabled={busy}>{busy?"Sending…":"Send secure sign-in link"}</button></form>{message&&<p className="import-help">{message}</p>}</section>;
  return <section className="settings-card cloud-backup-card"><div className="cloud-head"><h3><Cloud size={17}/> Cloud backups</h3><button type="button" className="text-button" onClick={signOut}><LogOut size={15}/> Sign out</button></div><p>Signed in as <strong>{session.user.email}</strong>. Ledger automatically saves a cloud restore point when your data changes and keeps the 10 latest backups.</p><div className="backup-status"><strong><Check size={15}/> {backups.length} cloud backup{backups.length===1?"":"s"}</strong><span>{lastSync?"Last sync "+new Date(lastSync).toLocaleString():"Your cloud backup history is available below."}</span></div><button className="secondary cloud-manual" type="button" disabled={busy} onClick={()=>saveCloudBackup(false)}><CloudUpload size={16}/> {busy?"Saving…":"Back up now"}</button>{message&&<p className="import-help">{message}</p>}<div className="backup-history"><strong>Latest cloud backups</strong>{backups.length?backups.map(item=><div className="backup-row" key={item.id}><span>{new Date(item.created_at).toLocaleString()}<small>{item.payload?.entries?.length||0} transactions</small></span><div className="backup-actions"><button type="button" className="secondary" onClick={()=>downloadBackup(item)} aria-label="Download backup"><Download size={15}/> Download</button><button type="button" className="secondary" disabled={busy} onClick={()=>restore(item)}>Restore</button><button type="button" className="secondary danger" disabled={busy} onClick={()=>deleteBackup(item)} aria-label="Delete backup"><Trash2 size={15}/></button></div></div>):<p className="import-help">No cloud backups yet. One will be created after your data is saved.</p>}</div><p className="import-help">Backups are private to your signed-in account. Keep your exported file backup as an additional fallback.</p></section>;
}
