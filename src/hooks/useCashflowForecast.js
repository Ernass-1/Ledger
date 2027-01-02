import { useMemo } from "react";
import { isFutureDatedEntry, dueDatesThrough, summarizeScenarioAssumptions, advanceCalendarMonths, calculateBalanceAsOf } from "../ledgerCore.js";

export default function useCashflowForecast(data, upcomingSchedules, today, scenarioHorizon) {
const forecastEnd = (()=>{const d=new Date(today()+"T12:00:00");d.setDate(d.getDate()+30);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");})();
  const futureForecastEntries=data.entries.filter(entry=>isFutureDatedEntry(entry,today())&&entry.date<=forecastEnd);
  const matchesFutureOccurrence=(entry,item,date)=>entry.date===date&&entry.type===(item.type||"expense")&&Math.round(Number(entry.amount||0)*100)===Math.round(Number(item.amount||0)*100)&&(
    (item.source==="recurring"&&entry.recurringId===item.id&&entry.scheduledDate===date)||
    (item.source==="subscription"&&entry.subscriptionId===item.id&&entry.scheduledDate===date)||
    (String(entry.title||"").trim().toLowerCase()===String(item.title||item.name||"").trim().toLowerCase()&&String(entry.category||"").trim().toLowerCase()===String(item.category||"").trim().toLowerCase()&&(entry.account||"card")===(item.account||"card"))
  );
  const scheduledForecastItems=upcomingSchedules.flatMap(item=>dueDatesThrough(item.nextDate||today(),item.frequency||"monthly",item.billingDay||Number((item.nextDate||today()).slice(8,10)),forecastEnd,5000).dates.filter(date=>date>=today()&&!futureForecastEntries.some(entry=>matchesFutureOccurrence(entry,item,date))).map(date=>({...item,forecastDate:date,source:item.source,forecastKey:item.source+":"+item.id+":"+date})));
  const recordedFutureForecastItems=futureForecastEntries.map(entry=>({...entry,forecastDate:entry.date,source:"recorded-future",forecastKey:"recorded:"+entry.id}));
  const plannedForecastItems=(data.plannedCashflow||[]).filter(item=>item.date>=today()&&item.date<=forecastEnd&&!futureForecastEntries.some(entry=>entry.date===item.date&&entry.type===item.type&&Math.round(Number(entry.amount||0)*100)===Math.round(Number(item.amount||0)*100)&&String(entry.title||"").trim().toLowerCase()===String(item.title||"").trim().toLowerCase())&&!scheduledForecastItems.some(schedule=>schedule.forecastDate===item.date&&schedule.type===item.type&&Math.round(Number(schedule.amount||0)*100)===Math.round(Number(item.amount||0)*100)&&String(schedule.title||"").trim().toLowerCase()===String(item.title||"").trim().toLowerCase())).map(item=>({...item,forecastDate:item.date,source:"planned",forecastKey:"planned:"+item.id+":"+item.date}));
  const forecastItemsAll=[...recordedFutureForecastItems,...scheduledForecastItems,...plannedForecastItems].filter(item=>item.type==="income"||item.type==="expense");
  const forecastExclusions=new Set(data.forecastExclusions||[]);
  const forecastItems=forecastItemsAll.filter(item=>!forecastExclusions.has(item.forecastKey));

  const forecastIncome = forecastItems.filter(item=>item.type==="income").reduce((sum,item)=>sum+Number(item.amount||0),0);
  const forecastExpenses = forecastItems.filter(item=>item.type==="expense").reduce((sum,item)=>sum+Number(item.amount||0),0);
  const forecastNet = forecastIncome-forecastExpenses;
  const forecastBaseBalance = calculateBalanceAsOf(data.entries, today());
  const forecastBalance = forecastBaseBalance+forecastNet;
  const scenarioHorizonMonths = scenarioHorizon==="12m"?12:6;
  const scenarioHorizonEnd = advanceCalendarMonths(today(),scenarioHorizonMonths);
  const scenarioHorizonLabel = scenarioHorizonMonths+" months";
  const scenarioBaseBalance = calculateBalanceAsOf(data.entries, today());
  const futureScenarioEntries=data.entries.filter(entry=>isFutureDatedEntry(entry,today())&&entry.date<=scenarioHorizonEnd);
  const scheduledScenarioItems=upcomingSchedules.flatMap(item=>dueDatesThrough(item.nextDate||today(),item.frequency||"monthly",item.billingDay||Number((item.nextDate||today()).slice(8,10)),scenarioHorizonEnd,5000).dates.filter(date=>date>=today()&&!futureScenarioEntries.some(entry=>matchesFutureOccurrence(entry,item,date))).map(date=>({...item,date})));
  const plannedScenarioItems=(data.plannedCashflow||[]).filter(item=>item.date>=today()&&item.date<=scenarioHorizonEnd&&!futureScenarioEntries.some(entry=>entry.date===item.date&&entry.type===item.type&&Math.round(Number(entry.amount||0)*100)===Math.round(Number(item.amount||0)*100)&&String(entry.title||"").trim().toLowerCase()===String(item.title||"").trim().toLowerCase()));
  const scenarioBaseItems = [...futureScenarioEntries,...scheduledScenarioItems,...plannedScenarioItems];
  const scenarioBaseAssumptions = summarizeScenarioAssumptions(scenarioBaseItems,today(),scenarioHorizonEnd);
  const scenarioBaseNet = scenarioBaseAssumptions.net;
  const scenarioBaseResult = {id:"scheduled-baseline",name:"Scheduled baseline",items:scenarioBaseAssumptions.items,net:scenarioBaseNet,projectedBalance:scenarioBaseBalance+scenarioBaseNet,assumptionIncome:0,assumptionExpenses:0,baselineIncome:scenarioBaseAssumptions.income,baselineExpenses:scenarioBaseAssumptions.expenses};
  const scenarioResults = (data.cashflowScenarios||[]).filter(scenario=>!scenario.archived).map(scenario=>{const assumptions=summarizeScenarioAssumptions(scenario.items,today(),scenarioHorizonEnd);const net=scenarioBaseNet+assumptions.net;return {id:scenario.id,name:scenario.name,items:assumptions.items,net,assumptionIncome:assumptions.income,assumptionExpenses:assumptions.expenses,assumptionNet:assumptions.net,baselineIncome:scenarioBaseAssumptions.income,baselineExpenses:scenarioBaseAssumptions.expenses,projectedBalance:scenarioBaseBalance+net};});
  const scenarioComparisonMax = Math.max(1,Math.abs(scenarioBaseResult.projectedBalance),...scenarioResults.map(result=>Math.abs(result.projectedBalance)));
  const scenarioHorizonComparisons=useMemo(()=>[1,3,6,12].map(months=>{const end=advanceCalendarMonths(today(),months);const future=data.entries.filter(entry=>isFutureDatedEntry(entry,today())&&entry.date<=end);const schedules=[...(data.recurring||[]).map(item=>({...item,source:"recurring"})),...(data.subscriptions||[]).filter(item=>item.active!==false).map(item=>({...item,title:item.name,type:"expense",source:"subscription"}))];const scheduled=schedules.flatMap(item=>dueDatesThrough(item.nextDate||today(),item.frequency||"monthly",item.billingDay||Number((item.nextDate||today()).slice(8,10)),end,5000).dates.filter(date=>date>=today()&&!future.some(entry=>matchesFutureOccurrence(entry,item,date))).map(date=>({...item,date})));const planned=(data.plannedCashflow||[]).filter(item=>item.date>=today()&&item.date<=end&&!future.some(entry=>entry.date===item.date&&entry.type===item.type&&Math.round(Number(entry.amount||0)*100)===Math.round(Number(item.amount||0)*100)&&String(entry.title||"").trim().toLowerCase()===String(item.title||"").trim().toLowerCase())&&!scheduled.some(item2=>item2.date===item.date&&item2.type===item.type&&Math.round(Number(item2.amount||0)*100)===Math.round(Number(item.amount||0)*100)&&String(item2.title||"").trim().toLowerCase()===String(item.title||"").trim().toLowerCase()));const baseline=summarizeScenarioAssumptions([...future,...scheduled,...planned],today(),end).net;const start=calculateBalanceAsOf(data.entries,today());const rows=[{id:"baseline",name:"Scheduled baseline",balance:start+baseline},...(data.cashflowScenarios||[]).filter(item=>!item.archived).map(item=>({id:item.id,name:item.name,balance:start+baseline+summarizeScenarioAssumptions(item.items,today(),end).net}))];return {months,rows};}),[data.entries,data.recurring,data.subscriptions,data.plannedCashflow,data.cashflowScenarios]);
  return {
    forecastEnd, futureForecastEntries, scheduledForecastItems, recordedFutureForecastItems,
    plannedForecastItems, forecastItemsAll, forecastExclusions, forecastItems, forecastIncome,
    forecastExpenses, forecastNet, forecastBaseBalance, forecastBalance, scenarioHorizonMonths,
    scenarioHorizonEnd, scenarioHorizonLabel, scenarioBaseBalance, futureScenarioEntries,
    scheduledScenarioItems, plannedScenarioItems, scenarioBaseItems, scenarioBaseAssumptions,
    scenarioBaseNet, scenarioBaseResult, scenarioResults, scenarioComparisonMax,
    scenarioHorizonComparisons
  };
}
