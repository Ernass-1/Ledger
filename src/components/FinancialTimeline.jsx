import React, { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, CalendarClock, PiggyBank, HandCoins, Bell, ReceiptText } from "lucide-react";

const dateLabel = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value||""))) return "Date not set";
  return new Date(value+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
};
export default function FinancialTimeline({data,money,today}) {
  const [kind,setKind]=useState("all");
  const events=useMemo(()=>{
    const list=[];
    (data.entries||[]).forEach(item=>list.push({id:"tx-"+item.id,date:item.date,title:item.title||"Transaction",detail:item.category||item.type,amount:Number(item.amount)||0,kind:item.type==="income"?"income":item.type==="expense"?"expense":"transfer",icon:item.type==="income"?ArrowDownLeft:item.type==="expense"?ArrowUpRight:ReceiptText,source:"Transaction"}));
    (data.goals||[]).forEach(goal=>(goal.history||goal.activity||[]).forEach((item,index)=>list.push({id:"goal-"+goal.id+"-"+(item.id||index),date:item.date,title:goal.name||"Savings goal",detail:item.type==="withdrawal"?"Goal withdrawal":"Goal contribution",amount:Number(item.amount)||0,kind:"saving",icon:PiggyBank,source:"Savings goal"})));
    (data.pots||[]).forEach(pot=>(pot.history||pot.activity||[]).forEach((item,index)=>list.push({id:"pot-"+pot.id+"-"+(item.id||index),date:item.date,title:pot.name||"Savings pot",detail:item.type==="withdrawal"?"Pot withdrawal":"Pot deposit",amount:Number(item.amount)||0,kind:"saving",icon:PiggyBank,source:"Savings pot"})));
    (data.peopleBalances||[]).forEach(person=>(person.history||[]).forEach((item,index)=>list.push({id:"people-"+person.id+"-"+(item.id||index),date:item.date,title:person.person||"Balance",detail:item.type==="repayment"?"Repayment":"Balance adjustment",amount:Number(item.amount)||0,kind:"repayment",icon:HandCoins,source:"People & balances"})));
    (data.recurring||[]).forEach(item=>{if(item.nextDate)list.push({id:"recurring-"+item.id+"-"+item.nextDate,date:item.nextDate,title:item.title||"Scheduled item",detail:"Recurring "+item.type,amount:Number(item.amount)||0,kind:"bill",icon:CalendarClock,source:"Recurring schedule"});});
    (data.subscriptions||[]).filter(item=>item.status!=="paused"&&item.active!==false).forEach(item=>{if(item.nextDate)list.push({id:"subscription-"+item.id+"-"+item.nextDate,date:item.nextDate,title:item.name||"Subscription",detail:"Subscription renewal",amount:Number(item.amount)||0,kind:"bill",icon:CalendarClock,source:"Subscription"});});
    (data.reminders||[]).forEach(item=>{if(item.date||item.dueDate)list.push({id:"reminder-"+item.id,date:item.date||item.dueDate,title:item.title||"Reminder",detail:item.note||"Reminder",amount:0,kind:"event",icon:Bell,source:"Reminder"});});
    (data.plannedCashflow||[]).forEach(item=>list.push({id:"plan-"+item.id,date:item.date,title:item.title||"Planned cash flow",detail:"Planned "+item.type,amount:Number(item.amount)||0,kind:item.type==="income"?"income":"bill",icon:CalendarClock,source:"Plan"}));
    return list.filter(item=>item.date&&/^\d{4}-\d{2}-\d{2}$/.test(item.date)).sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title));
  },[data]);
  const filtered=kind==="all"?events:events.filter(item=>item.kind===kind);
  const groups=filtered.reduce((out,item)=>{(out[item.date]??=[]).push(item);return out;},{});
  return <section className="monthly-panel financial-timeline">
    <div className="section-head"><div><h2>Financial timeline</h2><p>Transactions, savings activity, repayments and upcoming events in date order.</p></div><span className="timeline-count">{filtered.length} events</span></div>
    <div className="timeline-filters" aria-label="Filter timeline">{[["all","All"],["income","Income"],["expense","Expenses"],["saving","Savings"],["repayment","Repayments"],["bill","Bills"],["event","Events"]].map(([value,label])=><button type="button" key={value} className={kind===value?"active":""} aria-pressed={kind===value} onClick={()=>setKind(value)}>{label}</button>)}</div>
    {filtered.length?Object.entries(groups).map(([date,items])=><section className="timeline-day" key={date}><h3>{dateLabel(date)}{date===today()?" · Today":""}</h3>{items.map(item=>{const Icon=item.icon;return <article className={"timeline-event timeline-"+item.kind} key={item.id}><span className="timeline-icon"><Icon size={17}/></span><div className="timeline-copy"><strong>{item.title}</strong><span>{item.detail} · {item.source}</span></div><strong className="timeline-amount">{item.amount?money(item.amount,data.currency):"—"}</strong></article>;})}</section>):<div className="chart-empty">No events in this view yet. Transactions, savings activity and scheduled items will appear here automatically.</div>}
  </section>;
}
