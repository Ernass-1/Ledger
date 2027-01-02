import React, { useMemo } from "react";
import { Sparkles, Check } from "lucide-react";

const monthKey=date=>String(date||"").slice(0,7);
const shiftMonth=(date,delta)=>{const [year,month]=date.split("-").map(Number);const value=new Date(year,month-1+delta,1);return value.getFullYear()+"-"+String(value.getMonth()+1).padStart(2,"0");};
const roundBudget=value=>Math.max(5,Math.ceil(value/5)*5);
export default function BudgetRecommendations({data,money,today,applyBudgetRecommendation}) {
  const recommendations=useMemo(()=>{
    const current=monthKey(today());
    const months=[1,2,3].map(offset=>shiftMonth(current,-offset));
    const categories=[...new Set((data.entries||[]).filter(item=>item.type==="expense"&&months.includes(monthKey(item.date))).map(item=>item.category||"Other"))];
    return categories.map(category=>{
      const totals=months.map(month=>(data.entries||[]).filter(item=>item.type==="expense"&&monthKey(item.date)===month&&(item.category||"Other")===category).reduce((sum,item)=>sum+Number(item.amount||0),0));
      const active=totals.filter(value=>value>0);
      const average=active.length?active.reduce((sum,value)=>sum+value,0)/months.length:0;
      const recommended=roundBudget(average*1.05);
      return {category,average,recommended,months:active.length,current:Number(data.budgetOverrides?.[current]?.[category]??data.budgets?.[category]??0)};
    }).filter(item=>item.average>0).sort((a,b)=>b.average-a.average);
  },[data,today]);
  return <section className="monthly-panel budget-recommendations"><div className="section-head"><div><h2><Sparkles size={17}/> Budget recommendations</h2><p>Suggested monthly limits from your last three completed months, with a small buffer.</p></div></div>{recommendations.length?<div className="recommendation-list">{recommendations.map(item=><article className="recommendation-row" key={item.category}><div className="recommendation-main"><strong>{item.category}</strong><span>Average {money(item.average,data.currency)} · {item.months} active {item.months===1?"month":"months"}</span></div><div className="recommendation-values"><span>Suggested</span><strong>{money(item.recommended,data.currency)}</strong></div><button type="button" className={item.current===item.recommended?"secondary":"primary"} disabled={item.current===item.recommended} onClick={()=>applyBudgetRecommendation(item.category,item.recommended)}>{item.current===item.recommended?<><Check size={14}/> Applied</>:"Use suggestion"}</button></article>)}</div>:<div className="chart-empty">Add a few months of expense transactions to get category budget suggestions. Your current budgets will never be changed automatically.</div>}<p className="budget-hint">Suggestions are estimates based on recorded expenses. You choose whether to apply each one, and can edit it later in Settings.</p></section>;
}
