import { useMemo } from "react";

export function useLedgerFinancials({
  data, chartMetrics, categoryCompareMode, recapYear,
  filter, search, dateFrom, dateTo, accountFilter, categoryFilter,
  minAmount, maxAmount, tagFilter
}) {
  const currentDate = new Date();
  const monthKey = currentDate.getFullYear()+"-"+String(currentDate.getMonth()+1).padStart(2,"0");
  const monthEntries = useMemo(() => data.entries.filter(e=>e.date?.slice(0,7)===monthKey),[data.entries,monthKey]);
  const monthIncome = monthEntries.filter(e=>e.type==="income").reduce((s,e)=>s+Number(e.amount||0),0);
  const monthExpenses = monthEntries.filter(e=>e.type==="expense").reduce((s,e)=>s+Number(e.amount||0),0);
  const previousMonthKey = (()=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");})();
  const previousMonthEntries = useMemo(()=>data.entries.filter(e=>e.date?.slice(0,7)===previousMonthKey),[data.entries,previousMonthKey]);
  const previousIncome = previousMonthEntries.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount||0),0);
  const previousExpenses = previousMonthEntries.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount||0),0);
  const expenseByCategory = Object.entries(monthEntries.filter(e=>e.type==="expense").reduce((groups,e)=>{groups[e.category||"Other"]=(groups[e.category||"Other"]||0)+Number(e.amount||0);return groups;},{})).map(([category,amount])=>({category,amount})).sort((a,b)=>b.amount-a.amount);
  const maxCategorySpend = Math.max(1,...expenseByCategory.map(x=>x.amount));

  const monthlyTrend = useMemo(()=>{
    const now=new Date(),months=[];
    for(let offset=5;offset>=0;offset--){
      const d=new Date(now.getFullYear(),now.getMonth()-offset,1);
      const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
      const rows=data.entries.filter(e=>e.date?.slice(0,7)===key);
      const income=rows.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount||0),0);
      const expenses=rows.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount||0),0);
      months.push({key,label:d.toLocaleDateString(undefined,{month:"short"}),income,expenses,net:income-expenses,count:rows.length});
    }
    const scale=Math.max(1,...months.flatMap(m=>[m.income,m.expenses]));
    const average=months.reduce((sum,m)=>sum+m.expenses,0)/months.length;
    return {months,scale,average,highest:months.reduce((best,m)=>m.expenses>best.expenses?m:best,months[0])};
  },[data.entries]);

  const categoryComparison = useMemo(()=>{
    const currentDate=new Date().toISOString().slice(0,10),year=Number(currentDate.slice(0,4)),month=Number(currentDate.slice(5,7));
    const currentStart=categoryCompareMode==="year"?String(year):currentDate.slice(0,7);
    const previousStart=categoryCompareMode==="year"?String(year-1):(()=>{const d=new Date(year,month-2,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");})();
    const cutoff=categoryCompareMode==="year"?currentDate.slice(5):currentDate.slice(8);
    const collect=(start,limit)=>data.entries.filter(e=>e.type==="expense"&&e.date&&(categoryCompareMode==="year"?e.date.slice(0,4)===start&&e.date.slice(5)<=limit:e.date.slice(0,7)===start)).reduce((groups,e)=>{const key=e.category||"Other";groups[key]=(groups[key]||0)+Number(e.amount||0);return groups;},{});
    const current=collect(currentStart,cutoff),previous=collect(previousStart,cutoff);
    const rows=[...new Set([...Object.keys(current),...Object.keys(previous)])].map(category=>{const now=current[category]||0,before=previous[category]||0,diff=now-before;return {category,current:now,previous:before,diff,percent:before>0?diff/before*100:null};}).sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff));
    const currentLabel=categoryCompareMode==="year"?String(year)+" year to date":new Date(currentStart+"-01T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"});
    const previousLabel=categoryCompareMode==="year"?String(year-1)+" same period":new Date(previousStart+"-01T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"});
    return {rows,currentLabel,previousLabel,totalCurrent:rows.reduce((sum,row)=>sum+row.current,0),totalPrevious:rows.reduce((sum,row)=>sum+row.previous,0)};
  },[data.entries,categoryCompareMode]);

  const yearlyRecap = useMemo(()=>{
    const year=String(recapYear),entries=data.entries.filter(e=>e.date?.slice(0,4)===year);
    const income=entries.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount||0),0);
    const expenses=entries.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount||0),0);
    const transfers=entries.filter(e=>e.type==="transfer").reduce((sum,e)=>sum+Number(e.amount||0),0);
    const categories=Object.entries(entries.filter(e=>e.type==="expense").reduce((groups,e)=>{const key=e.category||"Other";groups[key]=(groups[key]||0)+Number(e.amount||0);return groups;},{})).map(([category,amount])=>({category,amount})).sort((a,b)=>b.amount-a.amount);
    const months=Array.from({length:12},(_,i)=>{const key=year+"-"+String(i+1).padStart(2,"0"),rows=entries.filter(e=>e.date?.slice(0,7)===key);const inc=rows.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount||0),0),exp=rows.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount||0),0);return {key,label:new Date(Number(year),i,1).toLocaleDateString(undefined,{month:"short"}),income:inc,expenses:exp,net:inc-exp};});
    const history=[...(data.goals||[]),...(data.pots||[])].flatMap(item=>(item.history||[]).filter(h=>h.date?.slice(0,4)===year));
    const savedIn=history.filter(h=>h.type==="add").reduce((sum,h)=>sum+Number(h.amount||0),0),savedOut=history.filter(h=>h.type==="withdraw").reduce((sum,h)=>sum+Number(h.amount||0),0);
    const goalProgress=(data.goals||[]).reduce((sum,g)=>sum+Math.min(Number(g.current||0),Number(g.target||0)),0);
    const completedGoals=(data.goals||[]).filter(g=>Number(g.target)>0&&Number(g.current||0)>=Number(g.target)).length;
    const max=Math.max(1,...months.flatMap(m=>[m.income,m.expenses]));
    return {income,expenses,transfers,net:income-expenses,categories,months,historyCount:history.length,savedIn,savedOut,savedNet:savedIn-savedOut,goalProgress,completedGoals,max,entryCount:entries.length};
  },[data.entries,data.goals,data.pots,recapYear]);

  const smartInsights = useMemo(()=>{
    const totals=rows=>rows.filter(e=>e.type==="expense").reduce((groups,e)=>{const key=e.category||"Other";groups[key]=(groups[key]||0)+Number(e.amount||0);return groups;},{});
    const currentTotals=totals(monthEntries),previousTotals=totals(previousMonthEntries);
    const categoryChanges=Object.entries(previousTotals).map(([category,previous])=>({category,previous,current:currentTotals[category]||0,change:(currentTotals[category]||0)-previous})).filter(x=>x.previous>0&&x.current>x.previous*1.2).sort((a,b)=>b.change-a.change).slice(0,3);
    const cutoffDate=new Date();cutoffDate.setDate(cutoffDate.getDate()-90);
    const cutoff=[cutoffDate.getFullYear(),String(cutoffDate.getMonth()+1).padStart(2,"0"),String(cutoffDate.getDate()).padStart(2,"0")].join("-");
    const baseline={};
    data.entries.filter(e=>e.type==="expense"&&e.date>=cutoff&&e.date<monthKey+"-01").forEach(e=>{const key=e.category||"Other";(baseline[key]??=[]).push(Number(e.amount||0));});
    const unusual=monthEntries.filter(e=>e.type==="expense").map(e=>{const values=baseline[e.category||"Other"]||[];const average=values.length?values.reduce((sum,n)=>sum+n,0)/values.length:0;return {...e,baselineCount:values.length,baselineAverage:average};}).filter(e=>e.baselineCount>=3&&e.amount>=e.baselineAverage*2).sort((a,b)=>b.amount-a.amount).slice(0,3);
    return {categoryChanges,unusual,topCategory:expenseByCategory[0]||null};
  },[data.entries,monthKey,previousMonthKey]);

  const budgetCategories=[...new Set(["Everyday","Food & drink","Transport","Shopping","Home","Bills","Health","Education","Entertainment","Subscriptions","Travel","Gifts","Other",...(data.categories?.expense||[]),...Object.keys(data.budgets||{}),...data.entries.filter(e=>e.type==="expense").map(e=>e.category||"Other")])].sort((a,b)=>a.localeCompare(b));
  const budgetRows=budgetCategories.filter(category=>Number(data.budgets?.[category])>0).map(category=>{const baseBudget=Number(data.budgets[category]),previousSpent=previousMonthEntries.filter(e=>e.type==="expense"&&e.category===category).reduce((sum,e)=>sum+Number(e.amount||0),0),rollover=data.budgetRollover?.[category]===true?Math.max(0,baseBudget-previousSpent):0;return {category,baseBudget,rollover,budget:baseBudget+rollover,spent:monthEntries.filter(e=>e.type==="expense"&&e.category===category).reduce((sum,e)=>sum+Number(e.amount||0),0)};}).sort((a,b)=>b.spent/b.budget-a.spent/a.budget);

  const budgetHistoryMonths = Array.from({length:6},(_,index)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-(5-index));return {key:d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"),label:d.toLocaleDateString(undefined,{month:"short",year:"2-digit"})};});
  const budgetHistoryRows = [...new Set([...Object.keys(data.budgets||{}),...(data.budgetSnapshots||[]).flatMap(item=>Object.keys(item.budgets||{}))])].sort().map(category=>({category,months:budgetHistoryMonths.map(month=>{const snapshot=(data.budgetSnapshots||[]).find(item=>item.month===month.key);const budget=snapshot?Number(snapshot.budgets?.[category]||0):null;const spent=data.entries.filter(e=>e.type==="expense"&&e.category===category&&e.date?.slice(0,7)===month.key).reduce((sum,e)=>sum+Number(e.amount||0),0);return {...month,spent,budget,percent:budget>0?spent/budget*100:0,saved:!!snapshot};})})).filter(row=>row.months.some(month=>month.saved||month.spent>0));

  const balanceHistory=useMemo(()=>{
    const ordered=[...data.entries].sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt||0)-(b.createdAt||0));
    let total=0,card=0,cash=0;const byDate=new Map();
    ordered.forEach(e=>{
      const change=e.type==="transfer"?0:(e.type==="income"?1:-1)*Number(e.amount||0);total+=change;
      const account=e.account==="cash"||e.category==="Cash"||/opening cash balance/i.test(e.title||"")?"cash":e.account==="card"||e.category==="Card"||/opening card balance/i.test(e.title||"")?"card":null;
      if(e.type==="transfer"){if(e.fromAccount==="card")card-=Number(e.amount||0);if(e.toAccount==="card")card+=Number(e.amount||0);if(e.fromAccount==="cash")cash-=Number(e.amount||0);if(e.toAccount==="cash")cash+=Number(e.amount||0);}else{if(account==="card")card+=change;if(account==="cash")cash+=change;}
      byDate.set(e.date,{date:e.date,total,card,cash});
    });
    return [...byDate.values()];
  },[data.entries]);
  const chart=useMemo(()=>{
    const w=720,h=220,left=12,right=12,top=16,bottom=28;
    if(!balanceHistory.length)return null;
    const colors={total:"#397653",card:"#4776b8",cash:"#c17a45"},keys=chartMetrics.length?chartMetrics:["total"];
    const vals=balanceHistory.flatMap(p=>keys.map(k=>p[k]));
    const min=Math.min(0,...vals),max=Math.max(0,...vals),span=max-min||1;
    const x=i=>left+(balanceHistory.length===1?(w-left-right)/2:i*(w-left-right)/(balanceHistory.length-1));
    const y=v=>top+(max-v)/span*(h-top-bottom);
    const series=keys.map(key=>{const coords=balanceHistory.map((p,i)=>[x(i),y(p[key])]);const path=coords.length<3?coords.map((p,i)=>(i?"L":"M")+p[0]+","+p[1]).join(" "):coords.slice(1).reduce((d,p,i)=>{const prev=coords[i],mid=(prev[0]+p[0])/2;return d+" Q"+prev[0]+","+prev[1]+" "+mid+","+((prev[1]+p[1])/2);},"M"+coords[0][0]+","+coords[0][1])+" T"+coords[coords.length-1][0]+","+coords[coords.length-1][1];return {key,color:colors[key],coords,path};});
    return {w,h,series,first:balanceHistory[0],last:balanceHistory[balanceHistory.length-1]};
  },[balanceHistory,chartMetrics]);

  const filtered=useMemo(()=>data.entries.filter(e=>(filter==="All"||e.type===filter.toLowerCase())&&(e.title+" "+e.category+" "+(e.note||"")+" "+(e.tags||[]).join(" ")).toLowerCase().includes(search.toLowerCase())&&(!dateFrom||e.date>=dateFrom)&&(!dateTo||e.date<=dateTo)&&(accountFilter==="All"||(e.type==="transfer"?(e.fromAccount===accountFilter||e.toAccount===accountFilter):(e.account||"card")===accountFilter))&&(categoryFilter==="All"||(e.category||"Other")===categoryFilter)&&(!minAmount||Number(e.amount)>=Number(minAmount))&&(!maxAmount||Number(e.amount)<=Number(maxAmount))&&(tagFilter==="All"||(e.tags||[]).includes(tagFilter))).sort((a,b)=>b.date.localeCompare(a.date)),[data.entries,filter,search,dateFrom,dateTo,accountFilter,categoryFilter,minAmount,maxAmount,tagFilter]);

  return {monthKey,monthEntries,monthIncome,monthExpenses,previousMonthKey,previousMonthEntries,previousIncome,previousExpenses,expenseByCategory,maxCategorySpend,monthlyTrend,categoryComparison,yearlyRecap,smartInsights,budgetCategories,budgetRows,budgetHistoryMonths,budgetHistoryRows,balanceHistory,chart,filtered};
}
