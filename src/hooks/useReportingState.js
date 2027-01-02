import { useMemo, useState } from "react";
import { isActualRecordedEntry } from "../ledgerCore.js";

export default function useReportingState(today, data) {
  const [reportMonth,setReportMonth] = useState(today().slice(0,7));
  const [reportFrom,setReportFrom] = useState("");
  const [reportTo,setReportTo] = useState("");
  const [reportType,setReportType] = useState("All");
  const [reportCategory,setReportCategory] = useState("All");
  const [recapYear,setRecapYear] = useState(String(new Date().getFullYear()));
  const [categoryCompareMode,setCategoryCompareMode] = useState("month");
  const categoryComparison = useMemo(() => {
    const currentDate=today(), year=Number(currentDate.slice(0,4)), month=Number(currentDate.slice(5,7));
    const currentStart=categoryCompareMode==="year"?String(year):currentDate.slice(0,7);
    const previousStart=categoryCompareMode==="year"?String(year-1):(()=>{const d=new Date(year,month-2,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");})();
    const cutoff=categoryCompareMode==="year"?currentDate.slice(5):currentDate.slice(8);
    const collect=(start,limit)=>data.entries.filter(e=>e.type==="expense"&&e.date&&(categoryCompareMode==="year"?e.date.slice(0,4)===start&&e.date.slice(5)<=limit:e.date.slice(0,7)===start&&(categoryCompareMode==="year"||start!==currentDate.slice(0,7)||e.date<=currentDate))).reduce((groups,e)=>{const key=e.category||"Other";groups[key]=(groups[key]||0)+Number(e.amount||0);return groups;},{});
    const current=collect(currentStart,cutoff), previous=collect(previousStart,cutoff);
    const rows=[...new Set([...Object.keys(current),...Object.keys(previous)])].map(category=>{const now=current[category]||0,before=previous[category]||0,diff=now-before;return {category,current:now,previous:before,diff,percent:before>0?diff/before*100:null};}).sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff));
    const currentLabel=categoryCompareMode==="year"?String(year)+" year to date":new Date(currentStart+"-01T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"});
    const previousLabel=categoryCompareMode==="year"?String(year-1)+" same period":new Date(previousStart+"-01T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"});
    return {rows,currentLabel,previousLabel,totalCurrent:rows.reduce((sum,row)=>sum+row.current,0),totalPrevious:rows.reduce((sum,row)=>sum+row.previous,0)};
  },[data.entries,categoryCompareMode]);
  const yearlyRecap = useMemo(() => {
    const year=String(recapYear), entries=data.entries.filter(e=>e.date?.slice(0,4)===year&&isActualRecordedEntry(e,today()));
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
  return { reportMonth, reportFrom, reportTo, reportType, reportCategory, recapYear, categoryCompareMode, categoryComparison, yearlyRecap, setReportMonth, setReportFrom, setReportTo, setReportType, setReportCategory, setRecapYear, setCategoryCompareMode };
}
