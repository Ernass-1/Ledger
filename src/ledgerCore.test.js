import test from "node:test";
import assert from "node:assert/strict";
import { advanceCalendarDate, validISODate, dueDatesThrough, calculateFinancialSummary, calculateBalanceAsOf, classifyTransactionAccount, calculateNetWorth, validateLedgerBackup, mergeImportedTransactions, mergeRecordsById, isRecurringOccurrenceRecorded, upsertMonthlyBudgetSnapshot, mergeSnapshotsByPeriod, isSubscriptionOccurrenceRecorded, getSelectionSummary, restrictSelectionToVisible, detectSpreadsheetImportKind, getMissingTransactionMappings, validBudgetMonth, calculateBudgetAllowance, mergeBudgetOverrides, advanceCalendarMonths, summarizeScenarioAssumptions, isActualRecordedEntry, isFutureDatedEntry } from "./ledgerCore.js";
import { readFileSync } from "node:fs";
test("validates real ISO calendar dates",()=>{assert.equal(validISODate("2024-02-29"),true);assert.equal(validISODate("2025-02-29"),false);assert.equal(validISODate("2025-13-01"),false);assert.equal(validISODate("2025-2-01"),false);});
test("monthly dates retain original anchor across short months",()=>{assert.equal(advanceCalendarDate("2025-01-31","monthly",31),"2025-02-28");assert.equal(advanceCalendarDate("2025-02-28","monthly",31),"2025-03-31");assert.equal(advanceCalendarDate("2024-01-31","monthly",31),"2024-02-29");assert.equal(advanceCalendarDate("2024-02-29","monthly",31),"2024-03-31");});
test("weekly, biweekly and yearly schedules advance correctly",()=>{assert.equal(advanceCalendarDate("2025-12-29","weekly",29),"2026-01-05");assert.equal(advanceCalendarDate("2025-12-29","biweekly",29),"2026-01-12");assert.equal(advanceCalendarDate("2024-02-29","yearly",29),"2025-02-28");});
test("due date catch-up includes all due dates and returns next future date",()=>{assert.deepEqual(dueDatesThrough("2025-01-31","monthly",31,"2025-03-31"),{dates:["2025-01-31","2025-02-28","2025-03-31"],nextDate:"2025-04-30"});});
test("income, expenses and transfers reconcile without double-counting",()=>{const x=calculateFinancialSummary([{type:"income",amount:1000,account:"card"},{type:"expense",amount:250,account:"card"},{type:"income",amount:100,account:"cash"},{type:"expense",amount:30,account:"cash"},{type:"transfer",amount:200,fromAccount:"card",toAccount:"cash"}]);assert.equal(x.income,1100);assert.equal(x.expenses,280);assert.equal(x.total,820);assert.equal(x.cardBalance,550);assert.equal(x.cashBalance,270);assert.equal(x.transfers,200);});
test("net worth includes assets and receivables and subtracts liabilities and payables",()=>{assert.equal(calculateNetWorth({cardBalance:550,cashBalance:270,assets:[{amount:300}],liabilities:[{amount:120}],peopleBalances:[{direction:"owed",remaining:80,status:"open"},{direction:"owe",remaining:50,status:"open"},{direction:"owed",remaining:20,status:"settled"}]}),1030);});

test("backup validation accepts valid data and rejects malformed transaction or settings data",()=>{
  const valid={entries:[{date:"2025-03-01",type:"expense",amount:12.5,title:"Lunch"}],goals:[],pots:[],templates:[],budgets:{Food:50},categories:{expense:["Food"],income:[]}};
  assert.equal(validateLedgerBackup(valid).valid,true);
  assert.equal(validateLedgerBackup({...valid,entries:[{date:"2025-02-30",type:"expense",amount:10}]}).valid,false);
  assert.equal(validateLedgerBackup({...valid,templates:{bad:true}}).valid,false);
  assert.equal(validateLedgerBackup({...valid,budgets:{Food:-1}}).valid,false);
});
test("import merge skips exact ID duplicates and only matching counts of legacy duplicates",()=>{
  const existing=[{id:"a",date:"2025-03-01",type:"expense",amount:10,title:"Bus",category:"Transport",account:"card"},{date:"2025-03-02",type:"expense",amount:5,title:"Snack",category:"Food",account:"cash"}];
  const incoming=[{id:"a",date:"2025-03-01",type:"expense",amount:10,title:"Bus",category:"Transport",account:"card"},{date:"2025-03-02",type:"expense",amount:5,title:"Snack",category:"Food",account:"cash"},{date:"2025-03-02",type:"expense",amount:5,title:"Snack",category:"Food",account:"cash"},{id:"b",date:"2025-03-03",type:"income",amount:20,title:"Gift"}];
  const result=mergeImportedTransactions(existing,incoming);
  assert.equal(result.duplicates,2);
  assert.equal(result.entries.length,2);
  assert.equal(result.entries.find(entry=>entry.id==="b")?.id,"b");
});
test("validates nested financial records and rejects invalid amounts and dates",()=>{
  const base={entries:[{date:"2025-03-01",type:"expense",amount:12.5}],goals:[{id:"g",name:"Trip",target:500,current:25,deadline:"2025-12-01",plannedMonthly:20}],pots:[{id:"p",name:"Buffer",target:200,balance:50,history:[{id:"h",type:"add",amount:50,date:"2025-03-01"}]}],recurring:[{id:"r",title:"Rent",amount:700,type:"expense",frequency:"monthly",nextDate:"2025-04-01",account:"card",active:true}],subscriptions:[{id:"s",name:"Music",amount:10,frequency:"monthly",nextDate:"2025-04-02",account:"card",active:true}],assets:[{id:"a",name:"Laptop",amount:300}],liabilities:[{id:"l",name:"Loan",amount:100}],peopleBalances:[{id:"b",person:"Alex",amount:20,remaining:10,direction:"owed",status:"open",dueDate:"2025-04-01"}],templates:[{id:"t",name:"Bus ticket",title:"Bus",amount:2,type:"expense"}]};
  assert.equal(validateLedgerBackup(base).valid,true);
  assert.equal(validateLedgerBackup({...base,goals:[{...base.goals[0],target:"NaN"}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,pots:[{...base.pots[0],balance:-1}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,recurring:[{...base.recurring[0],nextDate:"2025-02-30"}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,subscriptions:[{...base.subscriptions[0],amount:Infinity}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,assets:[{...base.assets[0],amount:"not-a-number"}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,peopleBalances:[{...base.peopleBalances[0],direction:"unknown"}]}).valid,false);
});
test("backup JSON round-trip and record restoration preserve supported data",()=>{
  const backup={entries:[{id:"x",date:"2025-03-01",type:"income",amount:100}],goals:[{id:"g",name:"Trip",target:500,current:20}],pots:[{id:"p",name:"Buffer",target:200,balance:40}],templates:[{id:"t",name:"Bus"}]};
  const restored=JSON.parse(JSON.stringify(backup));
  assert.equal(validateLedgerBackup(restored).valid,true);
  assert.deepEqual(mergeRecordsById([{id:"g",name:"Old"}],restored.goals),restored.goals);
  assert.deepEqual(restored.pots,backup.pots);
  assert.deepEqual(restored.templates,backup.templates);
});
test("offline worker has navigation fallback and runtime asset caching; CSS includes mobile breakpoints",()=>{
  const worker=readFileSync(new URL("../public/sw.js",import.meta.url),"utf8");
  const css=readFileSync(new URL("./style.css",import.meta.url),"utf8");
  assert.match(worker,/request\.method !== "GET"/);
  assert.match(worker,/API_PATHS\.some/);
  assert.match(worker,/request\.mode === "navigate"/);
  assert.match(worker,/STATIC_FILE\.test/);
  assert.match(worker,/cache\.put\(request, response\.clone\(\)\)/);
  assert.match(css,/@media\(max-width:760px\)/);
  assert.match(css,/@media\(max-width:390px\)/);
});

test("validates named cash-flow scenarios and their future assumptions",()=>{
  const base={entries:[],cashflowScenarios:[{id:"s1",name:"More income",items:[{id:"i1",title:"Weekend work",date:"2027-02-01",type:"income",amount:250},{id:"i2",title:"Trip",date:"2027-02-10",type:"expense",amount:80}]}]};
  assert.equal(validateLedgerBackup(base).valid,true);
  assert.equal(validateLedgerBackup({...base,cashflowScenarios:[{...base.cashflowScenarios[0],items:[{title:"Bad date",date:"2027-02-30",type:"expense",amount:20}]}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,cashflowScenarios:[{...base.cashflowScenarios[0],items:[{title:"Bad type",date:"2027-02-10",type:"transfer",amount:20}]}]}).valid,false);
});
test("validates historical snapshots, reminders and planned cashflow records",()=>{
  const base={entries:[],budgetSnapshots:[{month:"2027-01",budgets:{Food:120}}],netWorthSnapshots:[{date:"2027-01-02",value:1500}],reminders:[{id:"r1",title:"Electricity bill",date:"2027-01-10",amount:45,done:false}],plannedCashflow:[{id:"p1",title:"Pay day",date:"2027-01-15",type:"income",amount:500}]};
  assert.equal(validateLedgerBackup(base).valid,true);
  assert.equal(validateLedgerBackup({...base,budgetSnapshots:[{month:"2027-13",budgets:{Food:120}}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,netWorthSnapshots:[{date:"2027-02-30",value:1500}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,reminders:[{title:"Bad date",date:"2027-02-30"}]}).valid,false);
  assert.equal(validateLedgerBackup({...base,plannedCashflow:[{title:"Income",date:"2027-01-15",type:"transfer",amount:50}]}).valid,false);
});

test("shared account classifier gives explicit account priority and handles legacy labels",()=>{
  assert.equal(classifyTransactionAccount({type:"expense",account:"card",category:"Cash",title:"Opening cash balance"}),"card");
  assert.equal(classifyTransactionAccount({type:"income",account:"cash",category:"Card",title:"Opening card balance"}),"cash");
  assert.equal(classifyTransactionAccount({type:"income",category:"Cash"}),"cash");
  assert.equal(classifyTransactionAccount({type:"expense",category:"Card"}),"card");
  assert.equal(classifyTransactionAccount({type:"expense",title:"Opening cash balance"}),"cash");
  assert.equal(classifyTransactionAccount({type:"transfer",fromAccount:"card",toAccount:"cash"}),null);
  assert.equal(classifyTransactionAccount({type:"expense",account:"cash"}),"cash");
  assert.equal(classifyTransactionAccount({type:"expense"}),null);
});
test("explicit account classification takes precedence over conflicting legacy labels",()=>{
  const result=calculateFinancialSummary([
    {type:"income",amount:100,account:"cash",category:"Card",title:"Opening card balance"},
    {type:"expense",amount:25,account:"card",category:"Cash",title:"Opening cash balance"},
    {type:"income",amount:40,category:"Cash"},
    {type:"expense",amount:10,category:"Card"}
  ]);
  assert.equal(result.cardBalance,-35);
  assert.equal(result.cashBalance,140);
});

test("recurring legacy duplicates match only an exact scheduled occurrence",()=>{
  const schedule={title:"Monthly rent",amount:700,type:"expense",category:"Home",account:"card",note:"Recurring transaction"};
  const legacy={date:"2027-01-01",type:"expense",amount:700,title:"Monthly rent",category:"Home",account:"card",note:"Recurring transaction"};
  assert.equal(isRecurringOccurrenceRecorded([legacy],schedule,"2027-01-01","r1"),true);
  assert.equal(isRecurringOccurrenceRecorded([{...legacy,date:"2027-01-02"}],schedule,"2027-01-01","r1"),false);
  assert.equal(isRecurringOccurrenceRecorded([{...legacy,amount:701}],schedule,"2027-01-01","r1"),false);
  assert.equal(isRecurringOccurrenceRecorded([{...legacy,recurringId:"other",scheduledDate:"2027-01-01"}],schedule,"2027-01-01","r1"),false);
  assert.equal(isRecurringOccurrenceRecorded([{...legacy,recurringId:"r1",scheduledDate:"2027-01-01"}],schedule,"2027-01-01","r1"),true);
});

test("cloud backup confirmations use accessible in-app dialogs, not browser prompts",()=>{
  const component=readFileSync(new URL("./CloudBackups.jsx",import.meta.url),"utf8");
  assert.doesNotMatch(component,/window\.confirm\s*\(/);
  assert.match(component,/role="dialog"/);
  assert.match(component,/aria-modal="true"/);
});


test("dated financial summaries separate current, future and historical balances",()=>{
  const entries=[
    {id:"past",date:"2026-12-30",type:"income",amount:100,account:"card"},
    {id:"today",date:"2027-01-02",type:"expense",amount:25,account:"cash"},
    {id:"future",date:"2027-01-10",type:"income",amount:50,account:"card"},
    {id:"later",date:"2027-02-01",type:"expense",amount:15,account:"cash"}
  ];
  const current=calculateFinancialSummary(entries,"2027-01-02");
  const future=calculateFinancialSummary(entries);
  assert.equal(current.total,75);
  assert.equal(current.cardBalance,100);
  assert.equal(current.cashBalance,-25);
  assert.equal(future.total,110);
  assert.equal(calculateBalanceAsOf(entries,"2027-01-09"),75);
  assert.equal(calculateBalanceAsOf(entries,"2027-01-10"),125);
  assert.throws(()=>calculateBalanceAsOf(entries,"2027-02-30"),/valid YYYY-MM-DD/);
});


test("monthly budget snapshot updates to the latest saved budget in that month",()=>{
 const first=upsertMonthlyBudgetSnapshot([], "2027-01", {Food:100,Bills:50}, "2027-01-02T10:00:00.000Z");
 const revised=upsertMonthlyBudgetSnapshot(first, "2027-01", {Food:150,Bills:40}, "2027-01-18T10:00:00.000Z");
 assert.equal(revised.length,1);
 assert.deepEqual(revised[0].budgets,{Food:150,Bills:40});
 assert.equal(revised[0].capturedAt,"2027-01-18T10:00:00.000Z");
 assert.equal(revised[0].policy,"latest-saved-during-month");
 const nextMonth=upsertMonthlyBudgetSnapshot(revised,"2027-02",{Food:160},"2027-02-01T10:00:00.000Z");
 assert.equal(nextMonth.length,2);
 assert.deepEqual(nextMonth.find(row=>row.month==="2027-01").budgets,{Food:150,Bills:40});
});


test("snapshot imports merge by month and date using the newest timestamp",()=>{
 const budgets=mergeSnapshotsByPeriod(
  [{month:"2027-01",budgets:{Food:100},capturedAt:"2027-01-20T10:00:00.000Z"},{month:"2027-02",budgets:{Food:120},capturedAt:"2027-02-01T10:00:00.000Z"}],
  [{month:"2027-01",budgets:{Food:90},capturedAt:"2027-01-10T10:00:00.000Z"},{month:"2027-02",budgets:{Food:130},capturedAt:"2027-02-02T10:00:00.000Z"}],
  "month","capturedAt");
 assert.equal(budgets.length,2);
 assert.deepEqual(budgets.find(row=>row.month==="2027-01").budgets,{Food:100});
 assert.deepEqual(budgets.find(row=>row.month==="2027-02").budgets,{Food:130});
 const netWorth=mergeSnapshotsByPeriod(
  [{date:"2027-01-01",value:1000,createdAt:"2027-01-01T09:00:00.000Z"}],
  [{date:"2027-01-01",value:1100,createdAt:"2027-01-01T10:00:00.000Z"},{date:"2027-01-02",value:1200}],
  "date","createdAt");
 assert.equal(netWorth.length,2);
 assert.equal(netWorth.find(row=>row.date==="2027-01-01").value,1100);
 assert.equal(netWorth.find(row=>row.date==="2027-01-02").value,1200);
});


test("subscription legacy duplicate matching requires exact identifying fields",()=>{
 const subscription={name:"Music Plus",amount:9.99,category:"Subscriptions",account:"card"};
 const legacy={date:"2027-01-01",type:"expense",title:"Music Plus",amount:9.99,category:"Subscriptions",account:"card",note:"Subscription payment"};
 assert.equal(isSubscriptionOccurrenceRecorded([legacy],subscription,"2027-01-01","sub-1"),true);
 assert.equal(isSubscriptionOccurrenceRecorded([{...legacy,date:"2027-01-02"}],subscription,"2027-01-01","sub-1"),false);
 assert.equal(isSubscriptionOccurrenceRecorded([{...legacy,title:"Different service"}],subscription,"2027-01-01","sub-1"),false);
 assert.equal(isSubscriptionOccurrenceRecorded([{...legacy,category:"Entertainment"}],subscription,"2027-01-01","sub-1"),false);
 assert.equal(isSubscriptionOccurrenceRecorded([{...legacy,account:"cash"}],subscription,"2027-01-01","sub-1"),false);
 assert.equal(isSubscriptionOccurrenceRecorded([{...legacy,note:"Unrelated purchase"}],subscription,"2027-01-01","sub-1"),false);
 assert.equal(isSubscriptionOccurrenceRecorded([{...legacy,amount:19.99}],subscription,"2027-01-01","sub-1"),false);
 assert.equal(isSubscriptionOccurrenceRecorded([{...legacy,subscriptionId:"other-sub",scheduledDate:"2027-01-01"}],subscription,"2027-01-01","sub-1"),false);
});


test("bulk selection summary exposes hidden selections and can restrict to visible rows",()=>{
 const summary=getSelectionSummary(["a","b","c","a"],["a","c"]);
 assert.equal(summary.totalCount,3);
 assert.equal(summary.visibleCount,2);
 assert.equal(summary.hiddenCount,1);
 assert.deepEqual(summary.hiddenSelectedIds,["b"]);
 assert.deepEqual(restrictSelectionToVisible(["a","b","c","a"],["a","c"]),["a","c"]);
});


test("transaction spreadsheet detection never falls through to balance import when mappings are incomplete",()=>{
 const kind=detectSpreadsheetImportKind({date:0,type:1,description:2,amount:3,card:-1,cash:-1});
 assert.equal(kind,"transactions");
 assert.deepEqual(getMissingTransactionMappings({date:0,type:1,description:2,amount:3,category:-1,account:-1}),["category","account"]);
 assert.deepEqual(getMissingTransactionMappings({date:0,type:1,description:2,amount:3,category:4,account:5}),[]);
 assert.equal(detectSpreadsheetImportKind({date:0,card:1,cash:2}),"balances");
});


test("budget rollover uses the previous month's saved limit and never rolls overspending",()=>{
 assert.deepEqual(calculateBudgetAllowance({baseBudget:120,previousBudget:100,previousSpent:70,rolloverEnabled:true}),{baseBudget:120,previousBudget:100,previousSpent:70,rollover:30,budget:150});
 assert.equal(calculateBudgetAllowance({baseBudget:120,previousBudget:100,previousSpent:130,rolloverEnabled:true}).rollover,0);
 assert.equal(calculateBudgetAllowance({baseBudget:120,previousBudget:100,previousSpent:20,rolloverEnabled:false}).budget,120);
});
test("temporary budgets validate months and merge by month and category",()=>{
 assert.equal(validBudgetMonth("2027-02"),true);assert.equal(validBudgetMonth("2027-13"),false);assert.equal(validBudgetMonth("2027-2"),false);
 assert.deepEqual(mergeBudgetOverrides({"2027-01":{Food:100,Bills:50}},{"2027-01":{Food:130},"2027-02":{Travel:200}}),{"2027-01":{Food:130,Bills:50},"2027-02":{Travel:200}});
});


test("planning horizons advance by calendar months and preserve month-end anchors",()=>{
 assert.equal(advanceCalendarMonths("2027-01-31",6),"2027-07-31");
 assert.equal(advanceCalendarMonths("2027-01-31",12),"2028-01-31");
 assert.equal(advanceCalendarMonths("2027-01-31",0),"2027-01-31");
});
test("scenario assumptions are summarized separately from the shared baseline",()=>{
 const result=summarizeScenarioAssumptions([{date:"2027-02-01",type:"income",amount:500,title:"Extra work"},{date:"2027-03-01",type:"expense",amount:120,title:"Trip"},{date:"2028-02-01",type:"income",amount:900,title:"Outside horizon"}],"2027-01-02","2027-12-31");
 assert.equal(result.income,500);assert.equal(result.expenses,120);assert.equal(result.net,380);assert.equal(result.items.length,2);
});

test("spreadsheet import detection requires transaction-specific columns", () => {
  assert.equal(detectSpreadsheetImportKind({ date: 0, amount: 1, description: -1, type: -1, account: -1, card: 2, cash: 3 }), "balances");
  assert.equal(detectSpreadsheetImportKind({ date: 0, amount: 1, description: 2, type: 3, account: -1 }), "transactions");
  assert.equal(detectSpreadsheetImportKind({ date: 0, amount: 1, description: 2, type: -1, account: 3 }), "transactions");
});


test("shared date semantics separate actual and future-dated transactions", () => {
  const today = "2027-01-02";
  assert.equal(isActualRecordedEntry({ date: "2027-01-02" }, today), true);
  assert.equal(isActualRecordedEntry({ date: "2027-01-03" }, today), false);
  assert.equal(isActualRecordedEntry({ date: "2026-12-31" }, today), true);
  assert.equal(isFutureDatedEntry({ date: "2027-01-03" }, today), true);
  assert.equal(isFutureDatedEntry({ date: "2027-01-02" }, today), false);
});
