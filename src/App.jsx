import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { ArrowDownLeft, ArrowUpRight, Wallet, Plus, Search, Download, Upload, Trash2, Pencil, X, LayoutDashboard, List, Settings, Check, ChevronDown, BarChart3 } from "lucide-react";

const KEY = "ledger.data.v1";
const currencies = ["EUR","USD","GBP","PLN","SEK","NOK","DKK"];
const expenseCategories = ["Everyday","Food & drink","Transport","Shopping","Home","Bills","Health","Education","Entertainment","Subscriptions","Travel","Gifts","Other"];
const incomeCategories = ["Desk","School","Bottles","Interest","Work","Competition","Debt","Allowance","Gift","Refund","Sale","Bonus","Scholarship","Investment","Other"];
const read = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || "{}"); return { currency: x.currency || "EUR", entries: Array.isArray(x.entries) ? x.entries : [], budgets: x.budgets && typeof x.budgets === "object" ? x.budgets : {} }; } catch { return { currency:"EUR", entries:[], budgets:{} }; } };
const money = (n,c) => new Intl.NumberFormat(undefined,{style:"currency",currency:c,maximumFractionDigits:2}).format(n);
const today = () => { const d = new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-"); };

export default function App() {
  const [data,setData] = useState(read);
  const [tab,setTab] = useState("Overview");
  const [showForm,setShowForm] = useState(false);
  const [editingId,setEditingId] = useState(null);
  const [search,setSearch] = useState("");
  const [filter,setFilter] = useState("All");
  const [form,setForm] = useState({title:"",amount:"",type:"expense",category:"Everyday",account:"card",fromAccount:"card",toAccount:"cash",date:today(),note:""});
  const [notice,setNotice] = useState("");
  const [saveState,setSaveState] = useState("saved");
  const save = next => {
    setData(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); setSaveState("saved"); }
    catch { setSaveState("error"); setNotice("Could not save: device storage may be full"); }
  };
  const total = data.entries.reduce((s,e)=>s+(e.type==="transfer"?0:(e.type==="income"?1:-1)*Number(e.amount)),0);
  const income = data.entries.filter(e=>e.type==="income").reduce((s,e)=>s+Number(e.amount),0);
  const expenses = data.entries.filter(e=>e.type==="expense").reduce((s,e)=>s+Number(e.amount),0);
  const cardBalance = data.entries.reduce((sum,e)=>{const amount=Number(e.amount||0);if(e.type==="transfer")return sum+(e.fromAccount==="card"?-amount:e.toAccount==="card"?amount:0);return sum+(e.account==="card" || e.category==="Card" || /opening card balance/i.test(e.title||"") ? (e.type==="income"?1:-1)*amount : 0);},0);
  const cashBalance = data.entries.reduce((sum,e)=>{const amount=Number(e.amount||0);if(e.type==="transfer")return sum+(e.fromAccount==="cash"?-amount:e.toAccount==="cash"?amount:0);return sum+(e.account==="cash" || e.category==="Cash" || /opening cash balance/i.test(e.title||"") ? (e.type==="income"?1:-1)*amount : 0);},0);
  const [selectedChartIndex,setSelectedChartIndex] = useState(null);
  const [chartMetrics,setChartMetrics] = useState(["total"]);
  const monthKey = today().slice(0,7);
  const monthEntries = data.entries.filter(e=>e.date?.slice(0,7)===monthKey);
  const monthIncome = monthEntries.filter(e=>e.type==="income").reduce((s,e)=>s+Number(e.amount),0);
  const monthExpenses = monthEntries.filter(e=>e.type==="expense").reduce((s,e)=>s+Number(e.amount),0);
  const previousMonthKey = (() => { const d=new Date(); d.setDate(1); d.setMonth(d.getMonth()-1); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"); })();
  const previousMonthEntries = data.entries.filter(e=>e.date?.slice(0,7)===previousMonthKey);
  const previousIncome = previousMonthEntries.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount),0);
  const previousExpenses = previousMonthEntries.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount),0);
  const expenseByCategory = Object.entries(monthEntries.filter(e=>e.type==="expense").reduce((groups,e)=>{groups[e.category||"Other"]=(groups[e.category||"Other"]||0)+Number(e.amount);return groups;},{})).map(([category,amount])=>({category,amount})).sort((a,b)=>b.amount-a.amount);
  const maxCategorySpend = Math.max(1,...expenseByCategory.map(x=>x.amount));
  const budgetRows = Object.entries(data.budgets || {}).filter(([,v])=>Number(v)>0).map(([category,budget])=>({category,budget:Number(budget),spent:monthEntries.filter(e=>e.type==="expense"&&e.category===category).reduce((s,e)=>s+Number(e.amount),0)})).sort((a,b)=>b.spent/b.budget-a.spent/a.budget);
  const balanceHistory = useMemo(() => {
    const ordered = [...data.entries].sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt||0)-(b.createdAt||0));
    let total=0, card=0, cash=0;
    const byDate = new Map();
    ordered.forEach(e => {
      const change=e.type==="transfer"?0:(e.type==="income"?1:-1)*Number(e.amount||0);
      total+=change;
      const account=e.account==="cash"||e.category==="Cash"||/opening cash balance/i.test(e.title||"")?"cash":e.account==="card"||e.category==="Card"||/opening card balance/i.test(e.title||"")?"card":null;
      if(e.type==="transfer"){if(e.fromAccount==="card")card-=Number(e.amount||0);if(e.toAccount==="card")card+=Number(e.amount||0);if(e.fromAccount==="cash")cash-=Number(e.amount||0);if(e.toAccount==="cash")cash+=Number(e.amount||0);}else{if(account==="card")card+=change;if(account==="cash")cash+=change;}
      byDate.set(e.date,{date:e.date,total,card,cash});
    });
    return [...byDate.values()];
  },[data.entries]);
  const chart = useMemo(() => {
    const w=720,h=220,left=12,right=12,top=16,bottom=28;
    if(!balanceHistory.length) return null;
    const colors={total:"#397653",card:"#4776b8",cash:"#c17a45"};
    const keys=chartMetrics.length?chartMetrics:["total"];
    const vals=balanceHistory.flatMap(p=>keys.map(k=>p[k]));
    const min=Math.min(0,...vals),max=Math.max(0,...vals),span=max-min||1;
    const x=i=>left+(balanceHistory.length===1?(w-left-right)/2:i*(w-left-right)/(balanceHistory.length-1));
    const y=v=>top+(max-v)/span*(h-top-bottom);
    const series=keys.map(key=>{
      const coords=balanceHistory.map((p,i)=>[x(i),y(p[key])]);
      const path=coords.length<3?coords.map((p,i)=>(i?"L":"M")+p[0]+","+p[1]).join(" "):coords.slice(1).reduce((d,p,i)=>{const prev=coords[i],mid=(prev[0]+p[0])/2;return d+" Q"+prev[0]+","+prev[1]+" "+mid+","+((prev[1]+p[1])/2);},"M"+coords[0][0]+","+coords[0][1])+" T"+coords[coords.length-1][0]+","+coords[coords.length-1][1];
      return {key,color:colors[key],coords,path};
    });
    return {w,h,series,first:balanceHistory[0],last:balanceHistory[balanceHistory.length-1]};
  },[balanceHistory,chartMetrics]);
  const filtered = useMemo(()=>data.entries.filter(e=>(filter==="All"||e.type===filter.toLowerCase()) && (e.title+" "+e.category+" "+(e.note||"")).toLowerCase().includes(search.toLowerCase())).sort((a,b)=>b.date.localeCompare(a.date)),[data.entries,filter,search]);
  const add = e => { e.preventDefault(); if(!form.title.trim()||!(Number(form.amount)>0)|| (form.type==="transfer"&&form.fromAccount===form.toAccount))return; const record={...form,amount:Number(form.amount)}; if(editingId){save({...data,entries:data.entries.map(item=>item.id===editingId?{...item,...record}:item)});setNotice("Transaction updated");}else{save({...data,entries:[{...record,id:crypto.randomUUID(),createdAt:Date.now()},...data.entries]});setNotice(form.type==="transfer"?"Money transferred":"Transaction saved");} setForm({title:"",amount:"",type:"expense",category:"Everyday",account:"card",fromAccount:"card",toAccount:"cash",date:today(),note:""});setEditingId(null);setShowForm(false);setTimeout(()=>setNotice(""),2200); };
  const edit = item => {setForm({title:item.title||"",amount:String(item.amount??""),type:item.type||"expense",category:item.category||"Everyday",account:item.account||((item.category==="Cash"||/opening cash balance/i.test(item.title||""))?"cash":"card"),fromAccount:item.fromAccount||"card",toAccount:item.toAccount||"cash",date:item.date||today(),note:item.note||""});setEditingId(item.id);setShowForm(true);};
  const remove = id => save({...data,entries:data.entries.filter(e=>e.id!==id)});
  const exportData = () => { const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}); const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="ledger-backup.json"; a.click(); URL.revokeObjectURL(a.href); };
  const importData = async file => {
    try {
      if (file.name.toLowerCase().endsWith(".json")) {
        const x=JSON.parse(await file.text());
        if(!Array.isArray(x.entries)) throw Error("Invalid backup");
        if(!confirm("Import this Ledger backup and replace the data currently in this browser?")) return;
        save({currency:currencies.includes(x.currency)?x.currency:data.currency,entries:x.entries,budgets:x.budgets||data.budgets||{}});
        setNotice("Ledger backup imported");
      } else {
        const bytes = await file.arrayBuffer();
        const book = XLSX.read(bytes,{type:"array",cellDates:true});
        const sheet = book.Sheets[book.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet,{header:1,defval:null,raw:true});
        const headers = (rows[0]||[]).map(v=>String(v||"").trim().toLowerCase());
        const required = ["date","type","category","description","amount","account"];
        if(required.every(h=>headers.includes(h))){
          const col = name => headers.indexOf(name);
          const imported = rows.slice(1).filter(row=>row[col("date")] && row[col("type")] && Number(row[col("amount")])>0).map((row,index)=>{
            const rawDate=row[col("date")];
            const date=rawDate instanceof Date?rawDate.toISOString().slice(0,10):typeof rawDate==="number"?new Date(Math.round((rawDate-25569)*86400*1000)).toISOString().slice(0,10):String(rawDate).slice(0,10);
            const type=String(row[col("type")]).trim().toLowerCase();
            return {id:"ledger-import-"+date+"-"+index,date,type,category:String(row[col("category")]||"Other"),title:String(row[col("description")]||"Imported transaction"),amount:Number(row[col("amount")]),account:String(row[col("account")]||"card").toLowerCase(),fromAccount:String(row[col("from account")]||"").toLowerCase(),toAccount:String(row[col("to account")]||"").toLowerCase(),note:"Imported from Ledger spreadsheet",createdAt:Date.now()+index};
          }).filter(e=>["income","expense","transfer"].includes(e.type)&&Number.isFinite(e.amount));
          if(!imported.length) throw Error("No usable Ledger transaction rows found");
          if(!confirm("Found "+imported.length+" Ledger transactions in "+file.name+". OK adds them to your current data; Cancel leaves existing data unchanged.")) return;
          save({...data,entries:[...imported,...data.entries]});
          setNotice("Imported "+imported.length+" Ledger transactions");
          setTimeout(()=>setNotice(""),3200);
          return;
        }
        const parsedDate = v => {
          if (v instanceof Date && !isNaN(v)) return [v.getFullYear(),String(v.getMonth()+1).padStart(2,"0"),String(v.getDate()).padStart(2,"0")].join("-");
          if (typeof v === "number") return new Date(Math.round((v-25569)*86400*1000)).toISOString().slice(0,10);
          const d = new Date(v); return v && !isNaN(d) ? d.toISOString().slice(0,10) : null;
        };
        const num = v => typeof v==="number" ? v : (typeof v==="string" ? Number(v.replace(",", ".")) : NaN);
        const records=[];
        let previous=null;
        rows.forEach((row,index)=>{
          const date=parsedDate(row[0]), card=num(row[1]), cash=num(row[2]);
          if(!date || (!Number.isFinite(card)&&!Number.isFinite(cash))) return;
          const current={card:Number.isFinite(card)?card:(previous?.card||0),cash:Number.isFinite(cash)?cash:(previous?.cash||0)};
          const addRecord=(amount,title,category)=>{
            if(Math.abs(amount)<0.005) return;
            records.push({id:"sheet-"+date+"-"+category.toLowerCase().replace(/[^a-z0-9]+/g,"-"),title,amount:Math.round(Math.abs(amount)*100)/100,type:amount>0?"income":"expense",category,date,note:"Imported from spreadsheet",createdAt:Date.now()+index});
          };
          if(!previous) { addRecord(current.card,"Opening card balance","Opening balance"); addRecord(current.cash,"Opening cash balance","Opening balance"); }
          else { addRecord(current.card-previous.card,"Card balance change","Card"); addRecord(current.cash-previous.cash,"Cash balance change","Cash"); }
          previous=current;
        });
        if(!records.length) throw Error("No usable date/card/cash rows found");
        if(!confirm("Found "+records.length+" balance records in "+file.name+". OK adds or updates these imported records; Cancel leaves existing data unchanged.")) return;
        const byId=new Map(data.entries.map(e=>[e.id,e]));
        records.forEach(e=>byId.set(e.id,e));
        save({...data,entries:[...byId.values()]});
        setNotice("Imported "+records.length+" spreadsheet records");
      }
    } catch (err) { setNotice("Import failed: "+(err.message||"check the file format")); }
    setTimeout(()=>setNotice(""),3200);
  };
  const visibleEntries = tab==="Overview" ? filtered.slice(0,3) : filtered;
  const grouped = visibleEntries.reduce((acc,e)=>{(acc[e.date] ||= []).push(e);return acc;},{});
  return <div className="shell">
    <aside className="sidebar"><a className="brand" href="#"><span className="brand-mark">L</span><span>ledger<small>PERSONAL FINANCE</small></span></a><div className="nav-label">WORKSPACE</div>{[["Overview",LayoutDashboard],["Transactions",List],["Insights",BarChart3],["Settings",Settings]].map(([name,Icon])=><button key={name} className={"nav-item "+(tab===name?"active":"")} onClick={()=>setTab(name)}><Icon size={18}/>{name}</button>)}<div className="side-bottom"><div className="privacy-dot"/><span>Private by design<small>Your data stays on this device.</small></span></div></aside>
    <main className="main"><header className="topbar"><div className="mobile-brand"><span className="brand-mark">L</span> ledger</div><div className="top-actions"><span className="local-pill"><i/> {saveState==="saving"?"Saving…":saveState==="error"?"Save error":"Saved on this device"}</span><button className="icon-btn" title="Export backup" onClick={exportData}><Download size={18}/></button></div></header>
    <div className="content">{tab==="Settings"?<><div className="eyebrow">PREFERENCES</div><h1>Settings</h1><p className="subhead">Make Ledger work the way you like.</p><section className="settings-card"><h3>Display currency</h3><p>Used for balances and transaction amounts.</p><select value={data.currency} onChange={e=>save({...data,currency:e.target.value})}>{currencies.map(c=><option key={c}>{c}</option>)}</select></section><section className="settings-card"><h3>Monthly category budgets</h3><p>Set optional spending limits. Ledger tracks expenses against each limit for the current month.</p><div className="budget-settings">{["Everyday","Food & drink","Transport","Shopping","Home","Bills","Health","Education","Other"].map(category=><label key={category}>{category}<div className="amount-input"><span>{data.currency}</span><input aria-label={category+" monthly budget"} type="number" min="0" step="0.01" placeholder="No limit" value={data.budgets?.[category]??""} onChange={e=>save({...data,budgets:{...(data.budgets||{}),[category]:e.target.value===""?"":Number(e.target.value)}})}/></div></label>)}</div></section><section className="settings-card"><h3>Your data</h3><p>Changes are automatically saved on this device as you use Ledger. Export a backup regularly before clearing browser data or switching devices.</p><div className="setting-actions"><button className="secondary" onClick={exportData}><Download size={16}/> Export backup</button><label className="secondary file-label"><Upload size={16}/> Import backup / spreadsheet<input type="file" accept=".json,.xlsx,.xls,.csv,application/json,text/csv" onChange={e=>{if(e.target.files[0]) importData(e.target.files[0]);e.target.value="";}}/></label></div><p className="import-help">Spreadsheet import reads the first sheet: column A = date, B = card balance, C = cash balance. CSV and Excel files are supported.</p></section><section className="settings-card danger-zone"><h3>Clear all transactions</h3><p>This permanently removes the transactions stored on this device.</p><button className="danger" onClick={()=>{if(confirm("Delete all Ledger transactions on this device?"))save({...data,entries:[]})}}><Trash2 size={16}/> Clear transactions</button></section></>:<>
    <div className="page-heading"><div><div className="eyebrow">{tab==="Overview"?"YOUR FINANCES":tab==="Insights"?"ANALYTICS":"ACTIVITY"}</div><h1>{tab==="Overview"?"Good to see you.":tab==="Insights"?"Your money, explained.":"Transactions"}</h1><p className="subhead">{tab==="Overview"?"A clearer picture of where things stand.":tab==="Insights"?"Explore spending patterns and compare months.":"Every movement, all in one place."}</p></div><button className="primary" onClick={()=>setShowForm(true)}><Plus size={17}/> Add transaction</button></div>
    {tab==="Overview"&&<><section className="balance-card"><div className="balance-top"><span>NET BALANCE</span><span className="balance-icon"><Wallet size={19}/></span></div><div className="balance-amount">{money(total,data.currency)}</div><div className="balance-foot"><span>Across {data.entries.length} transaction{data.entries.length===1?"":"s"}</span><span className="balance-note">Your money, in view.</span></div><div className="balance-orb orb-one"/><div className="balance-orb orb-two"/></section><div className="stats-grid account-balances"><div className="stat-card"><div className="stat-head"><span>On card</span><span className="stat-icon income"><Wallet size={17}/></span></div><strong>{money(cardBalance,data.currency)}</strong></div><div className="stat-card"><div className="stat-head"><span>In cash</span><span className="stat-icon expense"><Wallet size={17}/></span></div><strong>{money(cashBalance,data.currency)}</strong></div></div></>}
    {tab==="Overview"&&<section className="history-panel"><div className="section-head"><div><h2>Finances over time</h2><p>Choose which balances to compare</p></div></div><div className="chart-choices">{[["total","Total balance"],["card","Card balance"],["cash","Cash balance"]].map(([key,label])=><button type="button" key={key} className={chartMetrics.includes(key)?"active":""} onClick={()=>setChartMetrics(current=>current.includes(key)?(current.length>1?current.filter(x=>x!==key):current):[...current,key])}><i className={"legend-dot "+key}/>{label}</button>)}</div>{chart?<><div className="chart-legend">{chart.series.map(item=><span key={item.key}><i className={"legend-dot "+item.key}/>{item.key==="total"?"Total":item.key==="card"?"Card":"Cash"}: {money(chart.last[item.key],data.currency)}</span>)}</div><div className="history-chart" onPointerMove={e=>{const rect=e.currentTarget.getBoundingClientRect();const x=(e.clientX-rect.left)/rect.width*chart.w;let nearest=0;for(let i=1;i<balanceHistory.length;i++){const pointX=chart.series[0].coords[i][0];if(Math.abs(pointX-x)<Math.abs(chart.series[0].coords[nearest][0]-x))nearest=i;}setSelectedChartIndex(nearest);}} onPointerLeave={()=>setSelectedChartIndex(null)}><svg viewBox={`0 0 ${chart.w} ${chart.h}`} role="img" aria-label="Selected account balances over time"><line x1="12" x2="708" y1={chart.h-28} y2={chart.h-28} className="chart-axis"/><line x1="12" x2="708" y1="16" y2="16" className="chart-grid"/>{chart.series.map(item=><g key={item.key}><path d={item.path} className="chart-line" style={{stroke:item.color}}/>{item.coords.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="3" className="chart-point" style={{fill:item.color}}/>)}</g>)}{selectedChartIndex!==null&&chart.series.map(item=><circle key={item.key} cx={item.coords[selectedChartIndex][0]} cy={item.coords[selectedChartIndex][1]} r="5" className="chart-hover-point" style={{fill:item.color}}/>)}</svg>{selectedChartIndex!==null&&<div className="chart-tooltip"><strong>{balanceHistory[selectedChartIndex].date}</strong>{chart.series.map(item=><span key={item.key}>{item.key==="total"?"Total":item.key==="card"?"Card":"Cash"}: {money(balanceHistory[selectedChartIndex][item.key],data.currency)}</span>)}</div>}</div><div className="history-labels"><span>{chart.first.date}</span><span>{chart.last.date}</span></div><p className="chart-note">Touch or move across the graph to see each selected balance on a date.</p></>:<div className="chart-empty">Your balance graph will appear once you add transactions.</div>}</section>}
    {tab==="Overview"&&<section className="monthly-panel"><div className="section-head"><div><h2>This month</h2><p>{new Date().toLocaleDateString(undefined,{month:"long",year:"numeric"})}</p></div><span className={"month-net "+(monthIncome-monthExpenses>=0?"income":"expense")}>{monthIncome-monthExpenses>=0?"+":"−"}{money(Math.abs(monthIncome-monthExpenses),data.currency)}</span></div><div className="month-bars"><div><span>Income</span><strong>{money(monthIncome,data.currency)}</strong></div><div><span>Expenses</span><strong>{money(monthExpenses,data.currency)}</strong></div></div>{budgetRows.length>0?<div className="budget-list"><h3>Budget progress</h3>{budgetRows.map(b=><div className="budget-row" key={b.category}><div><span>{b.category}</span><strong>{money(b.spent,data.currency)} / {money(b.budget,data.currency)}</strong></div><div className="budget-track"><i className={b.spent>b.budget?"over":""} style={{width:Math.min(100,b.spent/b.budget*100)+"%"}}/></div></div>)}</div>:<p className="budget-hint">Set category budgets in Settings to track your spending limits.</p>}</section>}
    {tab==="Insights"&&<><section className="monthly-panel insights-summary"><div className="section-head"><div><h2>This month at a glance</h2><p>{new Date().toLocaleDateString(undefined,{month:"long",year:"numeric"})}</p></div><span className={"month-net "+(monthIncome-monthExpenses>=0?"income":"expense")}>{monthIncome-monthExpenses>=0?"+":"−"}{money(Math.abs(monthIncome-monthExpenses),data.currency)}</span></div><div className="month-bars"><div><span>Income</span><strong>{money(monthIncome,data.currency)}</strong></div><div><span>Expenses</span><strong>{money(monthExpenses,data.currency)}</strong></div></div><p className="budget-hint">Net change is income minus expenses. Transfers between card and cash are excluded.</p></section><section className="monthly-panel"><div className="section-head"><div><h2>Compared with last month</h2><p>{previousMonthKey}</p></div></div><div className="month-bars"><div><span>Income last month</span><strong>{money(previousIncome,data.currency)}</strong><small className={monthIncome>=previousIncome?"trend-up":"trend-down"}>{monthIncome>=previousIncome?"▲ ":"▼ "}{money(Math.abs(monthIncome-previousIncome),data.currency)} vs last month</small></div><div><span>Expenses last month</span><strong>{money(previousExpenses,data.currency)}</strong><small className={monthExpenses<=previousExpenses?"trend-up":"trend-down"}>{monthExpenses<=previousExpenses?"▼ ":"▲ "}{money(Math.abs(monthExpenses-previousExpenses),data.currency)} vs last month</small></div></div></section><section className="monthly-panel"><div className="section-head"><div><h2>Where your money goes</h2><p>Expense categories this month</p></div><strong>{money(monthExpenses,data.currency)}</strong></div>{expenseByCategory.length?<div className="insight-categories">{expenseByCategory.map(item=><div className="budget-row" key={item.category}><div><span>{item.category}</span><strong>{money(item.amount,data.currency)} · {Math.round(item.amount/(monthExpenses||1)*100)}%</strong></div><div className="budget-track"><i style={{width:(item.amount/maxCategorySpend*100)+"%"}}/></div></div>)}</div>:<div className="chart-empty">No expenses recorded this month yet.</div>}</section></>}
    {tab!=="Insights"&&<section className="transactions-section"><div className="section-head"><div><h2>{tab==="Overview"?"Recent activity":"All transactions"}</h2><p>{tab==="Overview"?Math.min(filtered.length,3):filtered.length} of {filtered.length} record{filtered.length===1?"":"s"}</p></div>{tab==="Overview"&&<button className="text-button" onClick={()=>setTab("Transactions")}>View all <span>→</span></button>}</div><div className="toolbar"><div className="searchbox"><Search size={16}/><input placeholder="Search transactions..." value={search} onChange={e=>setSearch(e.target.value)}/></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Income</option><option>Expense</option><option>Transfer</option></select></div>
    {filtered.length===0?<div className="empty"><div className="empty-icon"><Wallet size={22}/></div><h3>{data.entries.length?"No matching transactions":"Your ledger starts here."}</h3><p>{data.entries.length?"Try a different search or filter.":"Add your first transaction to see your finances take shape."}</p>{!data.entries.length&&<button className="primary" onClick={()=>setShowForm(true)}><Plus size={16}/> Add transaction</button>}</div>:<div className="transaction-list">{Object.entries(grouped).map(([date,items])=><div className="day-group" key={date}><div className="day-label">{new Date(date+"T12:00:00").toLocaleDateString(undefined,{weekday:"short",month:"long",day:"numeric",year:"numeric"})}</div>{items.map(e=><div className="transaction" key={e.id}><div className={"transaction-icon "+e.type}>{e.type==="income"?<ArrowDownLeft size={18}/>:e.type==="transfer"?<Wallet size={18}/>:<ArrowUpRight size={18}/>}</div><div className="transaction-info"><strong>{e.title}</strong><span>{e.category}{e.note?" · "+e.note:""}</span></div><div className={"transaction-amount "+e.type}>{e.type==="income"?"+":e.type==="transfer"?"↔":"−"}{money(e.amount,data.currency)}</div><button className="edit-btn" title="Edit transaction" aria-label={"Edit "+e.title} onClick={()=>edit(e)}><Pencil size={15}/></button><button className="delete-btn" title="Delete transaction" aria-label={"Delete "+e.title} onClick={()=>remove(e.id)}><Trash2 size={15}/></button></div>)}</div>)}</div>}</section>}
    </>}
    <footer>Ledger <span>·</span> A little more clarity, every day.</footer></div></main>
    {showForm&&<div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setShowForm(false)}><form className="modal" onSubmit={add}><div className="modal-head"><div><div className="eyebrow">{editingId?"EDIT RECORD":"NEW RECORD"}</div><h2>{editingId?"Edit transaction":"Add transaction"}</h2></div><button type="button" className="icon-btn" onClick={()=>{setShowForm(false);setEditingId(null);setForm({title:"",amount:"",type:"expense",category:"Everyday",account:"card",date:today(),note:""});}}><X size={19}/></button></div><div className="type-toggle"><button type="button" className={form.type==="expense"?"selected":""} onClick={()=>setForm({...form,type:"expense",category:expenseCategories.includes(form.category)?form.category:expenseCategories[0]})}>Expense</button><button type="button" className={form.type==="income"?"selected":""} onClick={()=>setForm({...form,type:"income",category:incomeCategories.includes(form.category)?form.category:incomeCategories[0]})}>Income</button><button type="button" className={form.type==="transfer"?"selected":""} onClick={()=>setForm({...form,type:"transfer",title:form.title||"Transfer"})}>Transfer</button></div><label>Description<input autoFocus required placeholder="e.g. Grocery shopping" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label><label>Amount<div className="amount-input"><span>{data.currency}</span><input required type="number" min="0.01" step="0.01" placeholder="0.00" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></div></label>{form.type==="transfer"?<div className="form-row transfer-row"><label>From<select value={form.fromAccount||"card"} onChange={e=>setForm({...form,fromAccount:e.target.value})}><option value="card">Card</option><option value="cash">Cash</option></select></label><label>To<select value={form.toAccount||"cash"} onChange={e=>setForm({...form,toAccount:e.target.value})}><option value="card">Card</option><option value="cash">Cash</option></select></label></div>:<div className="form-row"><label>Account<select value={form.account||"card"} onChange={e=>setForm({...form,account:e.target.value})}><option value="card">Card</option><option value="cash">Cash</option></select></label><label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{[...(form.type==="income"?incomeCategories:expenseCategories),...(form.category&&!(form.type==="income"?incomeCategories:expenseCategories).includes(form.category)?[form.category]:[])].map(x=><option key={x}>{x}</option>)}</select></label></div>}<label>Date<input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label><label>Note <span className="optional">OPTIONAL</span><input placeholder="Add a little context..." value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label><button className="primary submit" type="submit"><Check size={17}/> {editingId?"Save changes":form.type==="transfer"?"Transfer money":"Save transaction"}</button></form></div>}
    {notice&&<div className="toast"><Check size={16}/>{notice}</div>}
    <nav className="mobile-nav">{[["Overview",LayoutDashboard],["Transactions",List],["Insights",BarChart3],["Settings",Settings]].map(([name,Icon])=><button key={name} className={tab===name?"active":""} onClick={()=>setTab(name)}><Icon size={19}/><span>{name}</span></button>)}</nav>
  </div>;
}