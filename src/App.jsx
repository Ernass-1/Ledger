import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import CloudBackups from "./CloudBackups.jsx";
import TransactionDialog from "./components/TransactionDialog.jsx";
import ActionConfirmationDialog from "./components/ActionConfirmationDialog.jsx";
import CalendarScreen from "./components/CalendarScreen.jsx";
import RemindersScreen from "./components/RemindersScreen.jsx";
import PlanningScreen from "./components/PlanningScreen.jsx";
import UpcomingScreen from "./components/UpcomingScreen.jsx";
import RecurringScreen from "./components/RecurringScreen.jsx";
import SubscriptionsScreen from "./components/SubscriptionsScreen.jsx";
import DashboardScreen from "./components/DashboardScreen.jsx";
import GoalsScreen from "./components/GoalsScreen.jsx";
import SettingsScreen from "./components/SettingsScreen.jsx";
import TransactionsScreen from "./components/TransactionsScreen.jsx";
import InsightsScreen from "./components/InsightsScreen.jsx";
import { validISODate, advanceCalendarDate, dueDatesThrough, calculateFinancialSummary, calculateBalanceAsOf, classifyTransactionAccount, calculateNetWorth, validateLedgerBackup, mergeImportedTransactions, mergeRecordsById, isRecurringOccurrenceRecorded, upsertMonthlyBudgetSnapshot, mergeSnapshotsByPeriod, isSubscriptionOccurrenceRecorded, getSelectionSummary, restrictSelectionToVisible, detectSpreadsheetImportKind, getMissingTransactionMappings, validBudgetMonth, calculateBudgetAllowance, mergeBudgetOverrides, advanceCalendarMonths, summarizeScenarioAssumptions, isActualRecordedEntry, isFutureDatedEntry, escapeSpreadsheetFormula } from "./ledgerCore.js";
import { persistLedgerStorage, createLedgerBackup } from "./ledgerStorage.js";
import useLedgerStorage from "./hooks/useLedgerStorage.js";
import useTransactionState from "./hooks/useTransactionState.js";
import useBudgetState from "./hooks/useBudgetState.js";
import useSavingsState from "./hooks/useSavingsState.js";
import useSubscriptionState from "./hooks/useSubscriptionState.js";
import useReportingState from "./hooks/useReportingState.js";
import useForecastingState from "./hooks/useForecastingState.js";
import { ArrowDownLeft, ArrowUpRight, Wallet, Plus, Search, Download, Upload, Trash2, Pencil, X, LayoutDashboard, List, Settings, Check, ChevronDown, BarChart3, Target, CalendarDays, CalendarClock, CreditCard, ChevronLeft, ChevronRight, RotateCcw, SlidersHorizontal, Repeat, AlertCircle } from "lucide-react";

const KEY = "ledger.data.v1";
const currencies = ["EUR","USD","GBP","PLN","SEK","NOK","DKK"];
const expenseCategories = ["Everyday","Food & drink","Transport","Shopping","Home","Bills","Health","Education","Entertainment","Subscriptions","Travel","Gifts","Other"];
const incomeCategories = ["Desk","School","Bottles","Interest","Work","Competition","Debt","Allowance","Gift","Refund","Sale","Bonus","Scholarship","Investment","Other"];
const read = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || "{}"); return { currency: x.currency || "EUR", entries: Array.isArray(x.entries) ? x.entries : [], budgets: x.budgets && typeof x.budgets === "object" ? x.budgets : {}, budgetRollover: x.budgetRollover && typeof x.budgetRollover === "object" ? x.budgetRollover : {}, budgetOverrides: x.budgetOverrides && typeof x.budgetOverrides === "object" ? x.budgetOverrides : {}, budgetWarningsEnabled: x.budgetWarningsEnabled !== false, goals: Array.isArray(x.goals) ? x.goals : [], recurring: Array.isArray(x.recurring) ? x.recurring : [], categories: x.categories && typeof x.categories === "object" ? x.categories : {income:[],expense:[]}, assets: Array.isArray(x.assets) ? x.assets : [], liabilities: Array.isArray(x.liabilities) ? x.liabilities : [], peopleBalances: Array.isArray(x.peopleBalances) ? x.peopleBalances : [], pots: Array.isArray(x.pots) ? x.pots : [], subscriptions: Array.isArray(x.subscriptions) ? x.subscriptions : [], templates: Array.isArray(x.templates) ? x.templates : [], budgetSnapshots: Array.isArray(x.budgetSnapshots) ? x.budgetSnapshots : [], netWorthSnapshots: Array.isArray(x.netWorthSnapshots) ? x.netWorthSnapshots : [], reminders: Array.isArray(x.reminders) ? x.reminders : [], plannedCashflow: Array.isArray(x.plannedCashflow) ? x.plannedCashflow : [], cashflowScenarios: Array.isArray(x.cashflowScenarios) ? x.cashflowScenarios : [], reconciliations: Array.isArray(x.reconciliations) ? x.reconciliations : [], savedFilters: Array.isArray(x.savedFilters) ? x.savedFilters : [], budgetTemplates: Array.isArray(x.budgetTemplates) ? x.budgetTemplates : [], forecastExclusions: Array.isArray(x.forecastExclusions) ? x.forecastExclusions : [] }; } catch { return { currency:"EUR", entries:[], budgets:{} }; } };
const money = (n,c) => new Intl.NumberFormat(undefined,{style:"currency",currency:c,maximumFractionDigits:2}).format(n);
const today = () => { const d = new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-"); };
const EXPORT_KEY = "ledger.lastExport.v1";
const EXPORT_HISTORY_KEY = "ledger.exportHistory.v1";
const readExportHistory = () => { try { const x=JSON.parse(localStorage.getItem(EXPORT_HISTORY_KEY)||"[]"); return Array.isArray(x)?x:[]; } catch { return []; } };
const backupLabel = value => new Date(value).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
const escapeHTML = value => String(value??"").replace(/[&<>"\']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "\'":"&#39;"}[char]));

const spreadsheetPreviewCounts = (rows, mapping, kind, existingEntries = []) => {
  const dateValue = value => {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      const result = [value.getFullYear(), String(value.getMonth()+1).padStart(2,"0"), String(value.getDate()).padStart(2,"0")].join("-");
      return validISODate(result) ? result : null;
    }
    if (typeof value === "number") {
      const parts = XLSX.SSF.parse_date_code(value);
      if (!parts) return null;
      const result = String(parts.y).padStart(4,"0")+"-"+String(parts.m).padStart(2,"0")+"-"+String(parts.d).padStart(2,"0");
      return validISODate(result) ? result : null;
    }
    const match = String(value ?? "").trim().match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/);
    return match && validISODate(match[1]) ? match[1] : null;
  };
  const amountValue = value => typeof value === "number" ? value : typeof value === "string" ? Number(value.trim().replace(/\s/g,"").replace(",", ".")) : NaN;
  const nonEmpty = row => row && !row.every(value => value === null || value === "");
  if (kind === "transactions") {
    const incoming = []; let rejected = 0; const counts = new Map();
    const hash = value => { let result = 2166136261; for (let i=0;i<value.length;i++) { result ^= value.charCodeAt(i); result = Math.imul(result,16777619); } return (result>>>0).toString(36); };
    rows.filter(nonEmpty).forEach((row,index) => {
      const date = dateValue(row[mapping.date]);
      const type = String(row[mapping.type] ?? "").trim().toLowerCase();
      const amount = amountValue(row[mapping.amount]);
      const account = String(row[mapping.account] ?? "").trim().toLowerCase();
      const fromAccount = String(row[mapping["from account"]] ?? "").trim().toLowerCase();
      const toAccount = String(row[mapping["to account"]] ?? "").trim().toLowerCase();
      const validAccount = type === "transfer" ? ["card","cash"].includes(fromAccount) && ["card","cash"].includes(toAccount) && fromAccount !== toAccount : ["card","cash"].includes(account);
      if (!date || !["income","expense","transfer"].includes(type) || !Number.isFinite(amount) || amount <= 0 || !validAccount) { rejected++; return; }
      const category = String(row[mapping.category] || "Other").trim().slice(0,160);
      const title = String(row[mapping.description] || "Imported transaction").trim().slice(0,500);
      const fingerprint = [date,type,title.toLowerCase(),amount.toFixed(2),category.toLowerCase(),account,fromAccount,toAccount].join("|");
      const occurrence = counts.get(fingerprint) || 0; counts.set(fingerprint,occurrence+1);
      incoming.push({ id:"ledger-import-"+hash(fingerprint)+"-"+occurrence,date,type,category,title,amount,account:account||"card",fromAccount,toAccount,note:"Imported from Ledger spreadsheet",createdAt:index });
    });
    const merged = mergeImportedTransactions(existingEntries,incoming);
    return { valid:incoming.length, rejected, duplicates:merged.duplicates };
  }
  let rejected = 0, valid = 0, duplicates = 0; const dates = new Set();
  rows.filter(nonEmpty).forEach(row => {
    const date = dateValue(row[mapping.date]);
    const card = mapping.card >= 0 ? amountValue(row[mapping.card]) : null;
    const cash = mapping.cash >= 0 ? amountValue(row[mapping.cash]) : null;
    const hasCard = card !== null && Number.isFinite(card);
    const hasCash = cash !== null && Number.isFinite(cash);
    if (!date || (!hasCard && !hasCash) || (card !== null && !Number.isFinite(card)) || (cash !== null && !Number.isFinite(cash))) { rejected++; return; }
    valid++;
    if (dates.has(date)) duplicates++; else dates.add(date);
  });
  return { valid, rejected, duplicates };
};


export default function App() {
  const { data,setData,storageMode,setStorageMode,storageWriteVersion,storageRevision,storageNextRevision,pendingSaveRef,lastSavePromise,autoBackups,setAutoBackups,backupPreview,setBackupPreview,storageEstimate,storageNotice } = useLedgerStorage(read,setSaveState);
  const [lastExport,setLastExport] = useState(()=>{try{return localStorage.getItem(EXPORT_KEY)||"";}catch{return "";}});
  const [exportHistory,setExportHistory] = useState(readExportHistory);
  const [theme,setTheme] = useState(()=>{try{return localStorage.getItem("ledger.theme")==="dark"?"dark":"light";}catch{return "light";}});
  const changeTheme = value => { setTheme(value); try{localStorage.setItem("ledger.theme",value);}catch{} };
  const [tab,setTab] = useState("Overview");
  const [moreNavOpen,setMoreNavOpen] = useState(false);
  const [dashboardEditing,setDashboardEditing] = useState(false);
  const [dashboardWidgets,setDashboardWidgets] = useState(()=>{try{const saved=JSON.parse(localStorage.getItem("ledger.dashboard.v1")||"null");return Array.isArray(saved)?saved:["balance","accounts","chart","monthly","activity"];}catch{return ["balance","accounts","chart","monthly","activity"];}});
  const [dashboardCompact,setDashboardCompact] = useState(()=>{try{return localStorage.getItem("ledger.dashboard.compact")==="true";}catch{return false;}});
  const [dashboardLayout,setDashboardLayout] = useState(()=>{try{return localStorage.getItem("ledger.dashboard.layout")||"stack";}catch{return "stack";}});
  const setLayout = value => {setDashboardLayout(value);try{localStorage.setItem("ledger.dashboard.layout",value);}catch{}};
  const moveDashboardWidget = (key,delta) => {const current=[...dashboardWidgets];const index=current.indexOf(key);const target=index+delta;if(index<0||target<0||target>=current.length)return;[current[index],current[target]]=[current[target],current[index]];updateDashboard(current);};
  const dashboardOrder = key => dashboardWidgets.indexOf(key)<0?99:dashboardWidgets.indexOf(key);
  const updateDashboard = next => {setDashboardWidgets(next);try{localStorage.setItem("ledger.dashboard.v1",JSON.stringify(next));}catch{}};
  const toggleDashboardWidget = key => updateDashboard(dashboardWidgets.includes(key)?dashboardWidgets.filter(x=>x!==key):[...dashboardWidgets,key]);
  const toggleDashboardCompact = value => {setDashboardCompact(value);try{localStorage.setItem("ledger.dashboard.compact",String(value));}catch{}};

  // State owned by useReportingState.
  const { reportMonth, reportFrom, reportTo, reportType, reportCategory, recapYear, categoryCompareMode } = useReportingState(today);

  // State owned by useReportingState.
  const { reportMonth, reportFrom, reportTo, reportType, reportCategory, recapYear, categoryCompareMode } = useReportingState(today);
  // State owned by useReportingState.
  const { reportMonth, reportFrom, reportTo, reportType, reportCategory, recapYear, categoryCompareMode } = useReportingState(today);
  // State owned by useReportingState.
  const { reportMonth, reportFrom, reportTo, reportType, reportCategory, recapYear, categoryCompareMode } = useReportingState(today);
  // State owned by useReportingState.
  const { reportMonth, reportFrom, reportTo, reportType, reportCategory, recapYear, categoryCompareMode } = useReportingState(today);
  // State owned by useForecastingState.
  const { reminderForm, planForm, scenarioName, scenarioNote, scenarioSelected, scenarioHorizon, scenarioItemForm } = useForecastingState(today);

  // State owned by useForecastingState.
  const { reminderForm, planForm, scenarioName, scenarioNote, scenarioSelected, scenarioHorizon, scenarioItemForm } = useForecastingState(today);
  // State owned by useForecastingState.
  const { reminderForm, planForm, scenarioName, scenarioNote, scenarioSelected, scenarioHorizon, scenarioItemForm } = useForecastingState(today);
  // State owned by useForecastingState.
  const { reminderForm, planForm, scenarioName, scenarioNote, scenarioSelected, scenarioHorizon, scenarioItemForm } = useForecastingState(today);
  // State owned by useForecastingState.
  const { reminderForm, planForm, scenarioName, scenarioNote, scenarioSelected, scenarioHorizon, scenarioItemForm } = useForecastingState(today);
  // State owned by useForecastingState.
  const { reminderForm, planForm, scenarioName, scenarioNote, scenarioSelected, scenarioHorizon, scenarioItemForm } = useForecastingState(today);
  // State owned by useReportingState.
  const { reportMonth, reportFrom, reportTo, reportType, reportCategory, recapYear, categoryCompareMode } = useReportingState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useSavingsState.
  const { showArchivedSavings, goalHistoryTooltip, goalForm, potForm, potAmounts, contribution, goalPlanDraft, goalScenarioDraft } = useSavingsState(today);

  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  const [confirmDialog,setConfirmDialog] = useState(null);
  const [confirmPhrase,setConfirmPhrase] = useState("");
  const [editModal,setEditModal] = useState(null);
  const [actionConfirm,setActionConfirm] = useState(null);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);

  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  const [calendarMonth,setCalendarMonth] = useState(today().slice(0,7));
  const [calendarDate,setCalendarDate] = useState(today());
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  // State owned by useTransactionState.
  const { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form } = useTransactionState(today);
  const [notice,setNoticeState] = useState("");
  useEffect(()=>{if(storageNotice)setNotice(storageNotice);},[storageNotice]);
  const setNotice = value => {if(pendingSaveRef.current>0&&typeof value==="string"&&value&&!/failed|error|could not|invalid|unavailable/i.test(value)){const version=storageWriteVersion.current;lastSavePromise.current.then(result=>{if(result===true&&storageWriteVersion.current===version)setNoticeState(value);});}else setNoticeState(value);};
  // State owned by useSavingsState.
  const { showArchivedSavings, goalHistoryTooltip, goalForm, potForm, potAmounts, contribution, goalPlanDraft, goalScenarioDraft } = useSavingsState(today);
  // State owned by useSavingsState.
  const { showArchivedSavings, goalHistoryTooltip, goalForm, potForm, potAmounts, contribution, goalPlanDraft, goalScenarioDraft } = useSavingsState(today);
  // State owned by useSavingsState.
  const { showArchivedSavings, goalHistoryTooltip, goalForm, potForm, potAmounts, contribution, goalPlanDraft, goalScenarioDraft } = useSavingsState(today);
  const [netWorthForm,setNetWorthForm] = useState({name:"",amount:"",type:"asset",valuationDate:today(),note:"",estimated:true});
  const [netWorthSnapshotNote,setNetWorthSnapshotNote] = useState("");
  const [reconciliationForm,setReconciliationForm] = useState({account:"card",actual:"",note:""});
  const [peopleForm,setPeopleForm] = useState({person:"",amount:"",direction:"owed",dueDate:"",note:"",linkedTransactionId:""});
  // State owned by useSubscriptionState.
  const { subscriptionForm, recurringForm } = useSubscriptionState(today);

  const [categoryForm,setCategoryForm] = useState({name:"",type:"expense"});
  // State owned by useBudgetState.
  const { budgetOverrideForm, budgetTemplateName, budgetTemplateSelected, budgetCopyTargetMonth } = useBudgetState(today);

  // State owned by useBudgetState.
  const { budgetOverrideForm, budgetTemplateName, budgetTemplateSelected, budgetCopyTargetMonth } = useBudgetState(today);
  // State owned by useBudgetState.
  const { budgetOverrideForm, budgetTemplateName, budgetTemplateSelected, budgetCopyTargetMonth } = useBudgetState(today);
  // State owned by useSavingsState.
  const { showArchivedSavings, goalHistoryTooltip, goalForm, potForm, potAmounts, contribution, goalPlanDraft, goalScenarioDraft } = useSavingsState(today);
  // State owned by useSavingsState.
  const { showArchivedSavings, goalHistoryTooltip, goalForm, potForm, potAmounts, contribution, goalPlanDraft, goalScenarioDraft } = useSavingsState(today);
  // State owned by useSavingsState.
  const { showArchivedSavings, goalHistoryTooltip, goalForm, potForm, potAmounts, contribution, goalPlanDraft, goalScenarioDraft } = useSavingsState(today);
  const [saveState,setSaveState] = useState("saved");
  const save = next => {
    if(storageMode==="checking" || storageMode==="unavailable") { setSaveState("error"); setNotice("Ledger storage is not ready or unavailable. No changes were saved."); return false; }
    try {
      const month=today().slice(0,7);
      const changedOverrideMonths = [...new Set([...Object.keys(data.budgetOverrides||{}),...Object.keys(next.budgetOverrides||{})])].filter(key=>JSON.stringify(data.budgetOverrides?.[key]||{})!==JSON.stringify(next.budgetOverrides?.[key]||{}));
      let budgetSnapshots=[...(next.budgetSnapshots||data.budgetSnapshots||[])];
      for(const snapshotMonth of new Set([month,...changedOverrideMonths])) {
        const monthBudgets={...(next.budgets||{}),...(next.budgetOverrides?.[snapshotMonth]||{})};
        budgetSnapshots=upsertMonthlyBudgetSnapshot(budgetSnapshots,snapshotMonth,monthBudgets,new Date().toISOString());
      }
      const summary=calculateFinancialSummary(next.entries||[],today());
      const netWorth=calculateNetWorth({cardBalance:summary.cardBalance,cashBalance:summary.cashBalance,assets:next.assets||[],liabilities:next.liabilities||[],peopleBalances:next.peopleBalances||[]});
      const netWorthSnapshots=[...(next.netWorthSnapshots||data.netWorthSnapshots||[])];
      const snapshot={date:today(),value:netWorth,cardBalance:summary.cardBalance,cashBalance:summary.cashBalance,assets:(next.assets||[]).reduce((sum,item)=>sum+Number(item.amount||0),0),liabilities:(next.liabilities||[]).reduce((sum,item)=>sum+Number(item.amount||0),0),peopleOwedToMe:(next.peopleBalances||[]).filter(item=>item.direction==="owed"&&item.status!=="settled").reduce((sum,item)=>sum+Number(item.remaining??item.amount??0),0),peopleIOwe:(next.peopleBalances||[]).filter(item=>item.direction==="owe"&&item.status!=="settled").reduce((sum,item)=>sum+Number(item.remaining??item.amount??0),0),createdAt:new Date().toISOString()};
      const existingSnapshot=netWorthSnapshots.find(item=>item.date===snapshot.date);if(existingSnapshot){snapshot.manual=existingSnapshot.manual===true;snapshot.note=existingSnapshot.note||"";}
      const snapshotIndex=netWorthSnapshots.findIndex(item=>item.date===snapshot.date);
      if(snapshotIndex>=0)netWorthSnapshots[snapshotIndex]=snapshot;else netWorthSnapshots.push(snapshot);
      const complete={...next,budgetSnapshots:budgetSnapshots.slice(-120),netWorthSnapshots:netWorthSnapshots.slice(-730)};
      const changed=next!==data;
      if(changed && data?.entries) {
        const day=today();
        if(!autoBackups.some(item=>item.id===day)) {
          createLedgerBackup({id:day,data,createdAt:new Date().toISOString()})
            .then(setAutoBackups)
            .catch(()=>setNotice("Your data was saved, but the automatic restore point could not be created."));
        }
      }
      setData(complete);setSaveState("saving");storageWriteVersion.current+=1;
      const writeVersion=storageWriteVersion.current;
      const updatedAt=Date.now()+writeVersion;
      const expectedRevision=storageNextRevision.current;
      storageNextRevision.current=updatedAt;
      pendingSaveRef.current+=1;
      lastSavePromise.current=persistLedgerStorage(complete,updatedAt,expectedRevision).then(async written=>{
        if(!written){
          const latest=await loadLedgerStorage(complete);
          if(storageWriteVersion.current===writeVersion){storageRevision.current=Number(latest.revision||0);storageNextRevision.current=storageRevision.current;setData(latest.data);setAutoBackups(latest.backups||[]);setNoticeState("A newer change was saved in another tab. This tab has refreshed to the latest version.");}
        } else { storageRevision.current=updatedAt;storageNextRevision.current=updatedAt; }
        if(storageWriteVersion.current===writeVersion){setStorageMode("indexeddb");setSaveState("saved");}
        pendingSaveRef.current=Math.max(0,pendingSaveRef.current-1);
        return Boolean(written);
      }).catch(()=>{
        if(storageWriteVersion.current===writeVersion){
          setSaveState("error");
          setStorageMode("unavailable");
          setNoticeState("Could not save to IndexedDB. Your changes are still visible but may not survive a reload. Export a backup before leaving.");
        }
        pendingSaveRef.current=false;
        return false;
      });
      return true;
    } catch {
      setSaveState("error");setNotice("Could not prepare this change for saving. Your current screen data has not been changed.");return false;
    }
  };
  const createAutoBackup = () => {
    createLedgerBackup({id:"manual-"+Date.now(),data,createdAt:new Date().toISOString()})
      .then(backups=>{setAutoBackups(backups);setNotice("On-device backup created");setTimeout(()=>setNotice(""),2600);})
      .catch(()=>setNotice("Could not create backup in IndexedDB. Check available device storage."));
  };
  const prepareCloudRestore = async () => {
    try {
      const backups=await createLedgerBackup({id:"pre-cloud-restore-"+Date.now(),data,createdAt:new Date().toISOString()});
      setAutoBackups(backups);
      return true;
    } catch(error) {
      setNotice("Cloud restore cancelled: the current data could not be backed up first. "+(error?.message||"storage error"));
      return false;
    }
  };
  const verifyAutoBackup = backup => {const validation=validateLedgerBackup(backup?.data);setNotice(validation.valid?"Backup verified: "+(backup.data.entries?.length||0)+" transactions and supported data sections are valid.":"Backup verification failed: "+validation.error);};
  const restoreAutoBackup = backup => {const validation=validateLedgerBackup(backup?.data);if(!validation.valid){setNotice("Cannot restore backup: "+validation.error);return;}setBackupPreview(backup);};
  const confirmRestoreAutoBackup = async () => {if(!backupPreview)return;const backup=backupPreview;setBackupPreview(null);try{const currentBackup=await createLedgerBackup({id:"pre-restore-"+Date.now(),data,createdAt:new Date().toISOString()});setAutoBackups(currentBackup);if(!save(backup.data)){setNotice("Restore could not be started. Your current data was left unchanged.");return;}const persisted=await lastSavePromise.current;if(persisted){setNotice("Backup restored successfully. Your previous data is available in on-device restore points.");}else{setNotice("Restore failed: the restored data was not committed. Your previous data remains available in the restore point.");}}catch(error){setNotice("Restore failed: "+(error?.message||"could not save the pre-restore backup"));}};
  const requestActionConfirm = (message,onConfirm,confirmLabel="Continue") => setActionConfirm({message,onConfirm,confirmLabel});
  const openEditModal = (title,fields,onSave) => setEditModal({title,fields,onSave,values:Object.fromEntries(fields.map(field=>[field.key,String(field.value??"")]))});
  const updateEditValue = (key,value) => setEditModal(current=>current?{...current,values:{...current.values,[key]:value}}:current);
  const submitEditModal = event => {event.preventDefault();if(!editModal)return;const result=editModal.onSave(editModal.values);if(result!==false)setEditModal(null);};
  const financialSummary = calculateFinancialSummary(data.entries, today());
  const futureFinancialSummary = calculateFinancialSummary(data.entries);
  const { total, income, expenses, cardBalance, cashBalance } = financialSummary;
  const futureTotal = futureFinancialSummary.total;
  const reportBalanceAsOf = calculateBalanceAsOf(data.entries, reportTo && reportTo < today() ? reportTo : today());
  const [selectedChartIndex,setSelectedChartIndex] = useState(null);
  const [chartMetrics,setChartMetrics] = useState(["total"]);
  const reportEntries = data.entries.filter(e=>(reportFrom||reportTo?(!reportFrom||e.date>=reportFrom)&&(!reportTo||e.date<=reportTo):e.date?.slice(0,7)===reportMonth)&&(reportType==="All"||e.type===reportType)&&(reportCategory==="All"||e.category===reportCategory)&&isActualRecordedEntry(e,today())).sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt||0)-(b.createdAt||0));
  const reportIncome = reportEntries.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount||0),0);
  const reportExpenses = reportEntries.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount||0),0);
  const reportTransfers = reportEntries.filter(e=>e.type==="transfer").reduce((sum,e)=>sum+Number(e.amount||0),0);
  const reportCategories = Object.entries(reportEntries.filter(e=>e.type==="expense").reduce((groups,e)=>{const key=e.category||"Other";groups[key]=(groups[key]||0)+Number(e.amount||0);return groups;},{})).sort((a,b)=>b[1]-a[1]);
  const exportMonthlyReport = () => {
    const popup=window.open("","_blank");
    if(!popup){setNotice("Allow pop-ups to create your report");setTimeout(()=>setNotice(""),2600);return;}
    const monthLabel=new Date(reportMonth+"-01T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"});
    const rows=reportEntries.map(e=>`<tr><td>${escapeHTML(e.date)}</td><td>${escapeHTML(e.title)}</td><td>${escapeHTML(e.category||"—")}</td><td>${escapeHTML(e.type)}</td><td class="amount">${e.type==="expense"?"−":e.type==="income"?"+":"↔"}${escapeHTML(money(Number(e.amount||0),data.currency))}</td></tr>`).join("");
    const categories=reportCategories.map(([name,amount])=>`<tr><td>${escapeHTML(name)}</td><td class="amount">${escapeHTML(money(amount,data.currency))}</td><td class="amount">${Math.round(amount/(reportExpenses||1)*100)}%</td></tr>`).join("");
    popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ledger report — ${escapeHTML(monthLabel)}</title><style>body{font:14px Arial,sans-serif;color:#202923;max-width:900px;margin:36px auto;padding:0 22px}h1{font-size:26px;margin:0 0 5px}.muted{color:#66736a;font-size:12px}.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:26px 0}.tile{border:1px solid #dfe5df;border-radius:8px;padding:14px}.tile span{display:block;color:#66736a;font-size:11px}.tile strong{display:block;font-size:18px;margin-top:8px}h2{font-size:16px;margin:28px 0 10px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:9px 7px;border-bottom:1px solid #e6eae6}th{background:#f3f5f2}.amount{text-align:right;white-space:nowrap}.actions{margin:0 0 24px}.actions button{padding:10px 15px;border:0;border-radius:6px;background:#254b3b;color:white;font-weight:600}@media print{body{margin:0 auto;padding:0 8px}.actions{display:none}.tile{break-inside:avoid}tr{break-inside:avoid}}@media(max-width:600px){.summary{grid-template-columns:1fr}}</style></head><body><div class="actions"><button onclick="window.print()">Print / Save as PDF</button></div><h1>Monthly finance report</h1><p class="muted">Ledger · ${escapeHTML(monthLabel)} · Generated ${escapeHTML(new Date().toLocaleString())}</p><div class="summary"><div class="tile"><span>Income</span><strong>${escapeHTML(money(reportIncome,data.currency))}</strong></div><div class="tile"><span>Expenses</span><strong>${escapeHTML(money(reportExpenses,data.currency))}</strong></div><div class="tile"><span>Net change</span><strong>${escapeHTML(money(reportIncome-reportExpenses,data.currency))}</strong></div></div><p class="muted">${reportEntries.length} transactions · Transfers: ${escapeHTML(money(reportTransfers,data.currency))} (excluded from net change)</p><h2>Expense categories</h2><table><thead><tr><th>Category</th><th class="amount">Spent</th><th class="amount">Share</th></tr></thead><tbody>${categories||'<tr><td colspan="3">No expenses recorded.</td></tr>'}</tbody></table><h2>Transactions</h2><table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Type</th><th class="amount">Amount</th></tr></thead><tbody>${rows||'<tr><td colspan="5">No transactions recorded for this month.</td></tr>'}</tbody></table><p class="muted" style="margin-top:30px">Generated from the data stored in this Ledger app.</p></body></html>`);
    popup.document.close();popup.focus();
  };
  const entryAggregates=useMemo(()=>{const byMonth=new Map(),byMonthCategory=new Map(),byMonthCategoryActual=new Map(),byDateExpense=new Map();for(const entry of data.entries){if(!validISODate(entry.date))continue;const month=entry.date.slice(0,7);if(!byMonth.has(month))byMonth.set(month,{income:0,expenses:0,count:0});const summary=byMonth.get(month);summary.count++;if(entry.type==="income")summary.income+=Number(entry.amount||0);if(entry.type==="expense"){summary.expenses+=Number(entry.amount||0);const category=entry.category||"Other",key=month+"|"+category;byMonthCategory.set(key,(byMonthCategory.get(key)||0)+Number(entry.amount||0));if(entry.date<=today()){byMonthCategoryActual.set(key,(byMonthCategoryActual.get(key)||0)+Number(entry.amount||0));byDateExpense.set(entry.date,(byDateExpense.get(entry.date)||0)+Number(entry.amount||0));}}}return {byMonth,byMonthCategory,byMonthCategoryActual,byDateExpense};},[data.entries]);
  const monthlyTrend = useMemo(() => {
    const now=new Date(), months=[];
    for(let offset=5;offset>=0;offset--){
      const d=new Date(now.getFullYear(),now.getMonth()-offset,1);
      const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
      const totals=entryAggregates.byMonth.get(key)||{income:0,expenses:0,count:0};
      const cutoff=key===today().slice(0,7)?data.entries.filter(e=>e.date?.slice(0,7)===key&&e.date>today()):[];
      const futureIncome=cutoff.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount||0),0),futureExpenses=cutoff.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount||0),0);
      const inc=totals.income-futureIncome,exp=totals.expenses-futureExpenses;
      months.push({key,label:d.toLocaleDateString(undefined,{month:"short"}),income:inc,expenses:exp,net:inc-exp,count:totals.count-cutoff.length});
    }
    const scale=Math.max(1,...months.flatMap(m=>[m.income,m.expenses]));
    const currentKey=today().slice(0,7);
    const completedMonths=months.filter(month=>month.key!==currentKey);
    const average=completedMonths.length?completedMonths.reduce((sum,m)=>sum+m.expenses,0)/completedMonths.length:0;
    const highest=completedMonths.reduce((best,m)=>m.expenses>best.expenses?m:best,completedMonths[0]||months[0]);
    return {months,scale,average,highest,completedMonthCount:completedMonths.length,currentMonthPartial:months.some(month=>month.key===currentKey)};
  },[data.entries,entryAggregates]);
  const monthKey = today().slice(0,7);
  const monthEntries = data.entries.filter(e=>e.date?.slice(0,7)===monthKey&&e.date<=today());
  const monthIncome = monthEntries.filter(e=>e.type==="income").reduce((s,e)=>s+Number(e.amount),0);
  const monthExpenses = monthEntries.filter(e=>e.type==="expense").reduce((s,e)=>s+Number(e.amount),0);
  const previousMonthKey = (() => { const d=new Date(); d.setDate(1); d.setMonth(d.getMonth()-1); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"); })();
  const previousMonthEntries = data.entries.filter(e=>e.date?.slice(0,7)===previousMonthKey);
  const previousIncome = previousMonthEntries.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount),0);
  const previousExpenses = previousMonthEntries.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount),0);
  const expenseByCategory = Object.entries(monthEntries.filter(e=>e.type==="expense").reduce((groups,e)=>{groups[e.category||"Other"]=(groups[e.category||"Other"]||0)+Number(e.amount);return groups;},{})).map(([category,amount])=>({category,amount})).sort((a,b)=>b.amount-a.amount);
  const maxCategorySpend = Math.max(1,...expenseByCategory.map(x=>x.amount));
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
  const budgetHistoryMonths = Array.from({length:6},(_,index)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-(5-index));return {key:d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"),label:d.toLocaleDateString(undefined,{month:"short",year:"2-digit"})};});
  const budgetHistoryRows = [...new Set([...Object.keys(data.budgets||{}),...Object.values(data.budgetOverrides||{}).flatMap(month=>Object.keys(month||{})),...(data.budgetSnapshots||[]).flatMap(item=>Object.keys(item.budgets||{}))])].sort().map(category=>({category,months:budgetHistoryMonths.map(month=>{const snapshot=(data.budgetSnapshots||[]).find(item=>item.month===month.key);const budget=snapshot?Number(snapshot.budgets?.[category]||0):null;const spent=entryAggregates.byMonthCategoryActual.get(month.key+"|"+category)||0;return {...month,spent,budget,percent:budget>0?spent/budget*100:0,saved:!!snapshot};})})).filter(row=>row.months.some(month=>month.saved||month.spent>0));
  const budgetVsActualRows=budgetHistoryRows.flatMap(row=>row.months.filter(month=>month.saved).map(month=>({category:row.category,...month,difference:month.budget-month.spent})));
  const budgetVsActualMonths=budgetHistoryMonths.map(month=>{const snapshot=(data.budgetSnapshots||[]).find(item=>item.month===month.key);if(!snapshot)return {...month,saved:false,budget:0,spent:0,difference:0,categories:[]};const categories=Object.keys(snapshot.budgets||{}).filter(category=>Number(snapshot.budgets[category])>0);const budget=categories.reduce((sum,category)=>sum+Number(snapshot.budgets[category]||0),0);const spent=data.entries.filter(entry=>entry.type==="expense"&&entry.date?.slice(0,7)===month.key&&isActualRecordedEntry(entry,today())&&categories.includes(entry.category)).reduce((sum,entry)=>sum+Number(entry.amount||0),0);return {...month,saved:true,budget,spent,difference:budget-spent,categories};});
  const savingsTargetTotal=(data.goals||[]).filter(item=>!item.archived).reduce((sum,item)=>sum+Number(item.target||0),0);
  const savingsCurrentTotal=(data.goals||[]).filter(item=>!item.archived).reduce((sum,item)=>sum+Number(item.current||0),0);
  const savingsProgressPercent=savingsTargetTotal>0?Math.min(100,savingsCurrentTotal/savingsTargetTotal*100):0;
  const saveTemporaryBudget = event => {event.preventDefault();const month=budgetOverrideForm.month,category=budgetOverrideForm.category,amount=Number(budgetOverrideForm.amount);if(!validBudgetMonth(month)||!category||!(amount>0)||!Number.isFinite(amount)){setNotice("Enter a valid month, category and positive temporary budget");return;}const budgetOverrides=mergeBudgetOverrides(data.budgetOverrides,{[month]:{[category]:amount}});if(save({...data,budgetOverrides})){setBudgetOverrideForm({month,category,amount:""});setNotice("Temporary budget saved for "+month);}};
  const removeTemporaryBudget = (month,category) => {const budgetOverrides={...(data.budgetOverrides||{}),[month]:{...(data.budgetOverrides?.[month]||{})}};delete budgetOverrides[month][category];if(!Object.keys(budgetOverrides[month]).length)delete budgetOverrides[month];save({...data,budgetOverrides});};
  const clearAllBudgets = () => requestActionConfirm("Remove all standard and temporary budget limits? Historical budget snapshots will be kept.",()=>{if(save({...data,budgets:{},budgetOverrides:{},budgetRollover:{}}))setNotice("All active budgets removed");},"Remove all budgets");
  const saveBudgetTemplate=()=>{const name=budgetTemplateName.trim();if(!name){setNotice("Enter a name for this budget template");return;}const budgets={...(data.budgets||{}),...(data.budgetOverrides?.[monthKey]||{})};if(!Object.values(budgets).some(value=>Number(value)>0)){setNotice("Set at least one budget limit first");return;}const item={id:crypto.randomUUID(),name,budgets,createdAt:new Date().toISOString()};if(save({...data,budgetTemplates:[...(data.budgetTemplates||[]),item]})){setBudgetTemplateName("");setNotice("Budget template saved");}};
  const applyBudgetTemplate=()=>{const item=(data.budgetTemplates||[]).find(value=>value.id===budgetTemplateSelected);if(!item)return;if(save({...data,budgets:{...(item.budgets||{})}})){setNotice("Applied budget template: "+item.name);}};
  const copyBudgetsToMonth=()=>{if(!validBudgetMonth(budgetCopyTargetMonth)){setNotice("Choose a valid target month");return;}const current={...(data.budgets||{}),...(data.budgetOverrides?.[monthKey]||{})};if(!Object.values(current).some(value=>Number(value)>0)){setNotice("There are no current budget limits to copy");return;}if(save({...data,budgetOverrides:mergeBudgetOverrides(data.budgetOverrides,{[budgetCopyTargetMonth]:current})}))setNotice("Copied budget limits to "+budgetCopyTargetMonth);};

  const addReminder = event => {event.preventDefault();const amount=reminderForm.amount===""?null:Number(reminderForm.amount);if(!reminderForm.title.trim()||!validISODate(reminderForm.date)||(amount!==null&&(!(amount>0)||!Number.isFinite(amount))))return;if(save({...data,reminders:[...(data.reminders||[]),{id:crypto.randomUUID(),title:reminderForm.title.trim(),date:reminderForm.date,amount,note:reminderForm.note.trim(),done:false}]})){setReminderForm({title:"",date:today(),amount:"",note:""});setNotice("Reminder saved");}};
  const toggleReminder = id => save({...data,reminders:(data.reminders||[]).map(item=>item.id===id?{...item,done:!item.done}:item)});
  const deleteReminder = id => save({...data,reminders:(data.reminders||[]).filter(item=>item.id!==id)});
  const addCashflowPlan = event => {event.preventDefault();const amount=Number(planForm.amount);if(!planForm.title.trim()||!validISODate(planForm.date)||!(amount>0))return;if(save({...data,plannedCashflow:[...(data.plannedCashflow||[]),{id:crypto.randomUUID(),title:planForm.title.trim(),date:planForm.date,type:planForm.type,amount}]})){setPlanForm({title:"",date:today(),type:"expense",amount:""});setNotice("Planned cash-flow item added");}};
  const deleteCashflowPlan = id => save({...data,plannedCashflow:(data.plannedCashflow||[]).filter(item=>item.id!==id)});
  const addCashflowScenario = event => {event.preventDefault();const name=scenarioName.trim();if(!name)return;const item={id:crypto.randomUUID(),name,note:scenarioNote.trim(),items:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),archived:false};if(save({...data,cashflowScenarios:[...(data.cashflowScenarios||[]),item]})){setScenarioSelected(item.id);setScenarioName("");setScenarioNote("");setNotice("Scenario created");}};
  const duplicateCashflowScenario = id => {const source=(data.cashflowScenarios||[]).find(item=>item.id===id);if(!source)return;const duplicate={...source,id:crypto.randomUUID(),name:(source.name||"Scenario")+" copy",items:(source.items||[]).map(item=>({...item,id:crypto.randomUUID()})),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),archived:false};if(save({...data,cashflowScenarios:[...(data.cashflowScenarios||[]),duplicate]})){setScenarioSelected(duplicate.id);setNotice("Scenario duplicated");}};
  const addScenarioItem = event => {event.preventDefault();const amount=Number(scenarioItemForm.amount);if(!scenarioSelected||!scenarioItemForm.title.trim()||!validISODate(scenarioItemForm.date)||!(amount>0)||!Number.isFinite(amount))return;const item={id:crypto.randomUUID(),title:scenarioItemForm.title.trim(),date:scenarioItemForm.date,type:scenarioItemForm.type,amount,category:scenarioItemForm.category,note:scenarioItemForm.note.trim()};if(save({...data,cashflowScenarios:(data.cashflowScenarios||[]).map(scenario=>scenario.id===scenarioSelected?{...scenario,updatedAt:new Date().toISOString(),items:[...(scenario.items||[]),item]}:scenario)})){setScenarioItemForm({title:"",date:today(),type:"expense",amount:"",category:"Other",note:""});setNotice("Scenario assumption added");}};
  const archiveCashflowScenario = (id,archived=true)=>save({...data,cashflowScenarios:(data.cashflowScenarios||[]).map(item=>item.id===id?{...item,archived,updatedAt:new Date().toISOString()}:item)});
  const deleteCashflowScenario = id => {if(save({...data,cashflowScenarios:(data.cashflowScenarios||[]).filter(item=>item.id!==id)})){if(scenarioSelected===id)setScenarioSelected("");setNotice("Scenario deleted");}};
  const deleteScenarioItem = (scenarioId,itemId) => save({...data,cashflowScenarios:(data.cashflowScenarios||[]).map(scenario=>scenario.id===scenarioId?{...scenario,updatedAt:new Date().toISOString(),items:(scenario.items||[]).filter(item=>item.id!==itemId)}:scenario)});
  const editScenarioName = scenario => openEditModal("Edit scenario details",[{key:"name",label:"Scenario name",value:scenario.name,required:true},{key:"note",label:"Scenario notes",value:scenario.note||"",type:"textarea"}],values=>{const name=values.name.trim();if(!name||values.note.length>500)return false;if(!save({...data,cashflowScenarios:(data.cashflowScenarios||[]).map(item=>item.id===scenario.id?{...item,name,note:values.note,updatedAt:new Date().toISOString()}:item)}))return false;setNotice("Scenario details updated");return true;});
  const editScenarioItem = (scenario,item) => openEditModal("Edit scenario assumption",[{key:"title",label:"Description",value:item.title,required:true},{key:"date",label:"Date",value:item.date,type:"date",required:true},{key:"type",label:"Type",value:item.type,type:"select",options:["income","expense"]},{key:"amount",label:"Amount",value:item.amount,type:"number",min:"0.01",step:"0.01",required:true},{key:"category",label:"Assumption group",value:item.category||"Other"},{key:"note",label:"Note",value:item.note||"",type:"textarea"}],values=>{const amount=Number(values.amount);if(!values.title.trim()||!validISODate(values.date)||!(amount>0))return false;if(!save({...data,cashflowScenarios:(data.cashflowScenarios||[]).map(row=>row.id===scenario.id?{...row,updatedAt:new Date().toISOString(),items:(row.items||[]).map(entry=>entry.id===item.id?{...entry,title:values.title.trim(),date:values.date,type:values.type,amount,category:values.category,note:values.note}:entry)}:row)}))return false;setNotice("Scenario assumption updated");return true;});
  const archiveSavingsItem = (kind,id,archived=true) => {const key=kind==="goal"?"goals":"pots";if(!save({...data,[key]:(data[key]||[]).map(item=>item.id===id?{...item,archived}:item)}))return;setNotice(archived?(kind==="goal"?"Goal archived":"Pot archived"):(kind==="goal"?"Goal restored":"Pot restored"));};


  const smartInsights = useMemo(() => {
    const totals = rows => rows.filter(e=>e.type==="expense").reduce((groups,e)=>{const key=e.category||"Other";groups[key]=(groups[key]||0)+Number(e.amount||0);return groups;},{});
    const currentTotals=totals(monthEntries),previousTotals=totals(previousMonthEntries);
    const categoryChanges=Object.entries(previousTotals).map(([category,previous])=>({category,previous,current:currentTotals[category]||0,change:(currentTotals[category]||0)-previous})).filter(x=>x.previous>0&&x.current>x.previous*1.2).sort((a,b)=>b.change-a.change).slice(0,3);
    const cutoffDate=new Date();cutoffDate.setDate(cutoffDate.getDate()-90);
    const cutoff=[cutoffDate.getFullYear(),String(cutoffDate.getMonth()+1).padStart(2,"0"),String(cutoffDate.getDate()).padStart(2,"0")].join("-");
    const baseline={};
    data.entries.filter(e=>e.type==="expense"&&e.date>=cutoff&&e.date<monthKey+"-01").forEach(e=>{const key=e.category||"Other";(baseline[key]??=[]).push(Number(e.amount||0));});
    const unusual=monthEntries.filter(e=>e.type==="expense").map(e=>{const values=baseline[e.category||"Other"]||[];const average=values.length?values.reduce((sum,n)=>sum+n,0)/values.length:0;return {...e,baselineCount:values.length,baselineAverage:average};}).filter(e=>e.baselineCount>=3&&e.amount>=e.baselineAverage*2).sort((a,b)=>b.amount-a.amount).slice(0,3);
    return {categoryChanges,unusual,topCategory:expenseByCategory[0]||null};
  },[data.entries,monthKey,previousMonthKey]);
  const budgetCategories = [...new Set([...expenseCategories,...(data.categories?.expense||[]),...Object.keys(data.budgets||{}),...Object.values(data.budgetOverrides||{}).flatMap(month=>Object.keys(month||{})),...data.entries.filter(e=>e.type==="expense").map(e=>e.category||"Other")])].sort((a,b)=>a.localeCompare(b));
  const effectiveBudgets = {...(data.budgets||{}),...(data.budgetOverrides?.[monthKey]||{})};
  const previousBudgetSnapshot = (data.budgetSnapshots||[]).find(item=>item.month===previousMonthKey);
  const budgetRows = budgetCategories.filter(category=>Number(effectiveBudgets?.[category])>0).map(category=>{const previousSpent=previousMonthEntries.filter(e=>e.type==="expense"&&e.category===category).reduce((sum,e)=>sum+Number(e.amount||0),0),allowance=calculateBudgetAllowance({baseBudget:effectiveBudgets[category],previousBudget:previousBudgetSnapshot?.budgets?.[category]??data.budgets?.[category]??0,previousSpent,rolloverEnabled:data.budgetRollover?.[category]===true});return {category,...allowance,spent:monthEntries.filter(e=>e.type==="expense"&&e.category===category).reduce((sum,e)=>sum+Number(e.amount||0),0),temporary:Object.prototype.hasOwnProperty.call(data.budgetOverrides?.[monthKey]||{},category)};}).sort((a,b)=>(b.budget?b.spent/b.budget:0)-(a.budget?a.spent/a.budget:0));
  const totalBudget = budgetRows.reduce((sum,row)=>sum+row.budget,0);
  const budgetedCategorySpent = budgetRows.reduce((sum,row)=>sum+row.spent,0);
  const unbudgetedCategorySpent = Math.max(0,monthExpenses-budgetedCategorySpent);
  const totalBudgetSpent = budgetedCategorySpent;
  const remainingBudget = totalBudget-totalBudgetSpent;
  const balanceHistory = useMemo(() => {
    const ordered = data.entries.filter(entry=>isActualRecordedEntry(entry,today())).slice().sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt||0)-(b.createdAt||0));
    let total=0, card=0, cash=0;
    const byDate = new Map();
    ordered.forEach(e => {
      const change=e.type==="transfer"?0:(e.type==="income"?1:-1)*Number(e.amount||0);
      total+=change;
      const account=classifyTransactionAccount(e);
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
  const filtered = useMemo(()=>data.entries.filter(e=>(filter==="All"||e.type===filter.toLowerCase()) && (e.title+" "+e.category+" "+(e.note||"")+" "+(e.tags||[]).join(" ")).toLowerCase().includes(search.toLowerCase()) && (!dateFrom||e.date>=dateFrom) && (!dateTo||e.date<=dateTo) && (accountFilter==="All"||(e.type==="transfer"?(e.fromAccount===accountFilter||e.toAccount===accountFilter):classifyTransactionAccount(e)===accountFilter)) && (categoryFilter==="All"||(e.category||"Other")===categoryFilter) && (!minAmount||Number(e.amount)>=Number(minAmount)) && (!maxAmount||Number(e.amount)<=Number(maxAmount)) && (tagFilter==="All"||(e.tags||[]).includes(tagFilter))).sort((a,b)=>b.date.localeCompare(a.date)),[data.entries,filter,search,dateFrom,dateTo,accountFilter,categoryFilter,minAmount,maxAmount,tagFilter]);
  const currentFilterValues=()=>({search,filter,dateFrom,dateTo,accountFilter,categoryFilter,tagFilter,minAmount,maxAmount});
  const saveCurrentFilter=()=>{const name=savedFilterName.trim();if(!name){setNotice("Name this saved filter first");return;}const item={id:crypto.randomUUID(),name,filters:currentFilterValues(),createdAt:new Date().toISOString()};if(save({...data,savedFilters:[...(data.savedFilters||[]),item]})){setSavedFilterName("");setNotice("Filter saved");}};
  const applySavedFilter=id=>{const item=(data.savedFilters||[]).find(value=>value.id===id);if(!item)return;const f=item.filters||{};setSearch(f.search||"");setFilter(f.filter||"All");setDateFrom(f.dateFrom||"");setDateTo(f.dateTo||"");setAccountFilter(f.accountFilter||"All");setCategoryFilter(f.categoryFilter||"All");setTagFilter(f.tagFilter||"All");setMinAmount(f.minAmount||"");setMaxAmount(f.maxAmount||"");};
  const exportFilteredCSV=()=>{const headers=["date","type","title","amount","currency","category","account","fromAccount","toAccount","note","tags","origin"];const safeText=escapeSpreadsheetFormula;const quote=(value,text=true)=>'"'+String(text?safeText(value):value??"").replace(/"/g,'""')+'"';const rows=[headers,...filtered.map(item=>[item.date,item.type,item.title,item.amount,data.currency,item.category,item.account,item.fromAccount,item.toAccount,item.note,(item.tags||[]).join("|"),item.origin||(item.subscriptionId?"subscription":item.recurringId?"recurring":"manual")])];const csv="\\uFEFF"+rows.map(row=>row.map((value,index)=>quote(value,index!==3)).join(",")).join("\\r\\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="ledger-filtered-transactions-"+today()+".csv";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);setNotice("Exported "+filtered.length+" filtered transactions to CSV");};
  const calendarFirst = new Date(calendarMonth+"-01T12:00:00");
  const calendarStart = new Date(calendarFirst); calendarStart.setDate(1-calendarFirst.getDay());
  const calendarCells = Array.from({length:42},(_,i)=>{const d=new Date(calendarStart);d.setDate(calendarStart.getDate()+i);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");});
  const calendarLastDay = new Date(calendarFirst.getFullYear(),calendarFirst.getMonth()+1,0);
  const calendarRangeEnd = calendarCells[calendarCells.length-1];
  const calendarSchedules = [...(data.recurring||[]).map(item=>({...item,source:"recurring"})),...(data.subscriptions||[]).filter(item=>item.active!==false).map(item=>({...item,title:item.name,type:"expense",source:"subscription"}))];
  const calendarScheduledItems = calendarSchedules.flatMap(item=>dueDatesThrough(item.nextDate||today(),item.frequency||"monthly",item.billingDay||Number((item.nextDate||today()).slice(8,10)),calendarRangeEnd,5000).dates.filter(date=>date>=calendarCells[0]).map(date=>({date,item,source:item.source,key:item.id+"-"+date})));
  const calendarSelectedSchedules = calendarScheduledItems.filter(row=>row.date===calendarDate);
  const calendarMonthSchedules = calendarScheduledItems.filter(row=>row.date.slice(0,7)===calendarMonth);
  const calendarScheduledIncome = calendarMonthSchedules.filter(row=>row.item.type==="income").reduce((sum,row)=>sum+Number(row.item.amount||0),0);
  const calendarScheduledExpenses = calendarMonthSchedules.filter(row=>row.item.type==="expense").reduce((sum,row)=>sum+Number(row.item.amount||0),0);
  const calendarDailySpend = calendarCells.map(date=>({date,amount:date<=today()?(entryAggregates.byDateExpense.get(date)||0):0}));
  const calendarMonthSpend = calendarDailySpend.filter(day=>day.date.slice(0,7)===calendarMonth);
  const calendarSpendMax = Math.max(0,...calendarMonthSpend.map(day=>day.amount));
  const calendarSpendDays = calendarMonthSpend.filter(day=>day.amount>0);
  const calendarTotalSpend = calendarMonthSpend.reduce((sum,day)=>sum+day.amount,0);
  const calendarAverageSpend = calendarSpendDays.length?calendarTotalSpend/calendarSpendDays.length:0;
  const calendarPeakSpend = calendarMonthSpend.reduce((best,day)=>day.amount>best.amount?day:best,{date:"",amount:0});
  const calendarHeatLevel = amount=>amount<=0||calendarSpendMax<=0?0:Math.min(4,Math.ceil(amount/calendarSpendMax*4));
  const calendarTotals = data.entries.filter(e=>e.date===calendarDate).reduce((a,e)=>{if(e.type==="income")a.income+=Number(e.amount);if(e.type==="expense")a.expense+=Number(e.amount);a.count++;return a;},{income:0,expense:0,count:0});
  const calendarEntries = data.entries.filter(e=>e.date===calendarDate).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  const customCategories = data.categories && typeof data.categories === "object" ? data.categories : {income:[],expense:[]};
  const categoryOptions = {income:[...incomeCategories,...(customCategories.income||[])],expense:[...expenseCategories,...(customCategories.expense||[])]};
  const categoriesInData = [...new Set([...data.entries.map(e=>e.category||"Other"),...categoryOptions.income,...categoryOptions.expense])].sort();
  const tagsInData = [...new Set(data.entries.flatMap(e=>Array.isArray(e.tags)?e.tags:[]))].sort((a,b)=>a.localeCompare(b));
  const addCategory = e => { e.preventDefault(); const name=categoryForm.name.trim(); if(!name)return; const type=categoryForm.type; const builtins=type==="income"?incomeCategories:expenseCategories; const existing=[...builtins,...(customCategories[type]||[])]; if(existing.some(x=>x.toLowerCase()===name.toLowerCase())){setNotice("That category already exists");return;} if(!save({...data,categories:{...customCategories,[type]:[...(customCategories[type]||[]),name]}}))return; setCategoryForm({...categoryForm,name:""}); setNotice("Category added"); setTimeout(()=>setNotice(""),2000); };
  const deleteCategory = (type,name) => save({...data,categories:{...customCategories,[type]:(customCategories[type]||[]).filter(x=>x!==name)}});
  const add = e => { e.preventDefault(); if(!form.title.trim()||!(Number(form.amount)>0)|| (form.type==="transfer"&&form.fromAccount===form.toAccount))return; const record={...form,amount:Number(form.amount),tags:[...new Set(String(form.tags||"").split(",").map(tag=>tag.trim().replace(/^#/,"").slice(0,24)).filter(Boolean))].slice(0,10)}; if(editingId){if(!save({...data,entries:data.entries.map(item=>item.id===editingId?{...item,...record,origin:"edited"}:item)}))return;setNotice("Transaction updated");}else{if(!save({...data,entries:[{...record,id:crypto.randomUUID(),createdAt:Date.now(),origin:"manual"},...data.entries]}))return;setNotice(form.type==="transfer"?"Money transferred":"Transaction saved");} setForm({title:"",amount:"",type:"expense",category:"Everyday",account:"card",fromAccount:"card",toAccount:"cash",date:today(),note:"",tags:""});setEditingId(null);setShowForm(false);setTimeout(()=>setNotice(""),2200); };
  const edit = item => {setForm({title:item.title||"",amount:String(item.amount??""),type:item.type||"expense",category:item.category||"Everyday",account:classifyTransactionAccount(item)||"card",fromAccount:item.fromAccount||"card",toAccount:item.toAccount||"cash",date:item.date||today(),note:item.note||"",tags:Array.isArray(item.tags)?item.tags.join(", "):""});setEditingId(item.id);setShowForm(true);};
  const remove = id => setPendingDelete(data.entries.find(e=>e.id===id)||null);
  const confirmRemove = () => { if(!pendingDelete)return; if(!save({...data,entries:data.entries.filter(e=>e.id!==pendingDelete.id)}))return; setDeletedEntry(pendingDelete); setPendingDelete(null); setNotice("Transaction deleted"); setTimeout(()=>{setNotice("");setDeletedEntry(null);},5000); };
  const undoDelete = () => { if(!deletedEntry)return;const restored=Array.isArray(deletedEntry)?deletedEntry:[deletedEntry];if(!save({...data,entries:[...restored,...data.entries]}))return;setDeletedEntry(null);setNotice("Restored "+restored.length+" transaction"+(restored.length===1?"":"s"));setTimeout(()=>setNotice(""),2200); };
  const bulkDeleteSelected = () => {const ids=new Set(selectedEntryIds);if(!ids.size)return;const visibleIds=new Set(visibleEntries.map(item=>item.id));const hiddenCount=[...ids].filter(id=>!visibleIds.has(id)).length;setBulkDeleteConfirm({ids:[...ids],hiddenCount});};
  const confirmBulkDelete = visibleOnly => {if(!bulkDeleteConfirm)return;const visibleIds=new Set(visibleEntries.map(item=>item.id));const ids=visibleOnly?bulkDeleteConfirm.ids.filter(id=>visibleIds.has(id)):bulkDeleteConfirm.ids;const removeIds=new Set(ids);const removed=data.entries.filter(item=>removeIds.has(item.id));if(!removed.length){setBulkDeleteConfirm(null);return;}if(!save({...data,entries:data.entries.filter(item=>!removeIds.has(item.id))}))return;setDeletedEntry(removed);setSelectedEntryIds(current=>current.filter(id=>!removeIds.has(id)));setBulkDeleteConfirm(null);setNotice("Deleted "+removed.length+" transactions");setTimeout(()=>{setNotice("");setDeletedEntry(null);},7000);};
  const bulkSetCategory = category => {if(!category||!selectedEntryIds.length)return;setBulkCategoryPreview({category,ids:[...selectedEntryIds]});};
  const confirmBulkSetCategory = () => {if(!bulkCategoryPreview)return;const ids=new Set(bulkCategoryPreview.ids);if(!save({...data,entries:data.entries.map(item=>ids.has(item.id)?{...item,category:bulkCategoryPreview.category,origin:"edited"}:item)}))return;setSelectedEntryIds([]);setBulkCategoryPreview(null);setNotice("Updated "+ids.size+" transactions to "+bulkCategoryPreview.category);};
  const toggleEntrySelection = id => setSelectedEntryIds(current=>current.includes(id)?current.filter(value=>value!==id):[...current,id]);
  const createRecurring = e => { e.preventDefault(); const amount=Number(recurringForm.amount); if(!recurringForm.title.trim()||!(amount>0)||!validISODate(recurringForm.nextDate))return; if(!save({...data,recurring:[...(data.recurring||[]),{...recurringForm,id:crypto.randomUUID(),amount,title:recurringForm.title.trim(),active:true,billingDay:Number(recurringForm.nextDate.slice(8,10))} ]}))return; setRecurringForm({title:"",amount:"",type:"expense",category:"Bills",account:"card",frequency:"monthly",nextDate:today(),note:""}); setNotice("Recurring transaction created"); setTimeout(()=>setNotice(""),2200); };
  const addSubscription = e => { e.preventDefault(); const name=subscriptionForm.name.trim(),amount=Number(subscriptionForm.amount); if(!name||!(amount>0)||!validISODate(subscriptionForm.nextDate))return; if(!save({...data,subscriptions:[{...subscriptionForm,id:crypto.randomUUID(),name,amount,active:true,billingDay:Number(subscriptionForm.nextDate.slice(8,10)),createdAt:Date.now()},...(data.subscriptions||[])]}))return; setSubscriptionForm({name:"",amount:"",frequency:"monthly",nextDate:today(),category:"Subscriptions",account:"card",note:""});setNotice("Subscription added");setTimeout(()=>setNotice(""),2000); };
  const subscriptionMonthly = item => Number(item.amount||0)*(item.frequency==="weekly"?52/12:item.frequency==="biweekly"?26/12:item.frequency==="yearly"?1/12:1);
  const subscriptionMonthlyTotal = (data.subscriptions||[]).filter(item=>item.active!==false).reduce((sum,item)=>sum+subscriptionMonthly(item),0);
  const recordSubscriptionPayment = id => {
    const item=(data.subscriptions||[]).find(x=>x.id===id);if(!item||item.active===false)return;
    const end=today(),billingDay=Number(item.billingDay)||Number((item.nextDate||end).slice(8,10));const schedule=dueDatesThrough(item.nextDate||end,item.frequency||"monthly",billingDay,end);const dueDates=schedule.dates,due=schedule.nextDate;
    if(!dueDates.length){setNotice("No subscription payment is due yet");setTimeout(()=>setNotice(""),2000);return;}
    const missing=dueDates.filter(date=>!isSubscriptionOccurrenceRecorded(data.entries,item,date,id));
    if(!missing.length){if(!save({...data,subscriptions:data.subscriptions.map(x=>x.id===id?{...x,nextDate:due,billingDay}:x)}))return;setNotice("These subscription dates were already recorded; schedule updated");setTimeout(()=>setNotice(""),2600);return;}
    const entries=missing.map((date,index)=>({id:crypto.randomUUID(),title:item.name,amount:Number(item.amount),type:"expense",category:item.category||"Subscriptions",account:item.account||"card",date,note:"Subscription payment",subscriptionId:id,scheduledDate:date,origin:"subscription",createdAt:Date.now()+index}));
    if(!save({...data,entries:[...entries,...data.entries],subscriptions:data.subscriptions.map(x=>x.id===id?{...x,nextDate:due,billingDay}:x)}))return;
    setNotice(missing.length===1?"Subscription payment recorded":"Recorded "+missing.length+" missed subscription payments");setTimeout(()=>setNotice(""),2600);
  };
  const editSubscription = item => openEditModal("Edit subscription",[
    {key:"name",label:"Service name",value:item.name,required:true},
    {key:"amount",label:"Price",value:item.amount,type:"number",min:"0.01",step:"0.01",required:true},
    {key:"frequency",label:"Billing cycle",value:item.frequency||"monthly",type:"select",options:["weekly","biweekly","monthly","yearly"]},
    {key:"nextDate",label:"Next billing date",value:item.nextDate||today(),type:"date",required:true},
    {key:"category",label:"Expense category",value:item.category||"Subscriptions"},
    {key:"account",label:"Account",value:item.account||"card",type:"select",options:["card","cash"]},
    {key:"note",label:"Note",value:item.note||"",type:"textarea"}
  ],values=>{const amount=Number(values.amount);if(!values.name.trim()||!(amount>0)||!["weekly","biweekly","monthly","yearly"].includes(values.frequency)||!validISODate(values.nextDate)||!["card","cash"].includes(values.account)){setNotice("Subscription details are invalid; no changes were saved");return false;}if(!save({...data,subscriptions:data.subscriptions.map(x=>x.id===item.id?{...x,name:values.name.trim(),amount,frequency:values.frequency,nextDate:values.nextDate,billingDay:Number(values.nextDate.slice(8,10)),category:values.category.trim()||"Subscriptions",account:values.account,note:values.note}:x)}))return false;setNotice("Subscription updated");return true;});
  const toggleSubscription = id => save({...data,subscriptions:(data.subscriptions||[]).map(item=>item.id===id?{...item,active:item.active===false}:item)});
  const deleteSubscription = id => save({...data,subscriptions:(data.subscriptions||[]).filter(item=>item.id!==id)});
  const advanceDate = (date,frequency,anchorDay) => advanceCalendarDate(date,frequency,anchorDay);
  const recordDue = id => { const item=(data.recurring||[]).find(r=>r.id===id); if(!item)return; const end=today(),billingDay=Number(item.billingDay)||Number((item.nextDate||end).slice(8,10));const schedule=dueDatesThrough(item.nextDate,item.frequency,billingDay,end);const next=schedule.nextDate;const entries=schedule.dates.map((date,index)=>({id:crypto.randomUUID(),title:item.title,amount:Number(item.amount),type:item.type,category:item.category,account:item.account||"card",date,note:item.note||"Recurring transaction",recurringId:id,scheduledDate:date,origin:"recurring",createdAt:Date.now()+index})); if(!entries.length){setNotice("Nothing is due yet");setTimeout(()=>setNotice(""),1800);return;}const unique=entries.filter(e=>!isRecurringOccurrenceRecorded(data.entries,item,e.date,id));if(!save({...data,entries:[...unique,...data.entries],recurring:data.recurring.map(r=>r.id===id?{...r,nextDate:next,billingDay}:r)}))return;setNotice(unique.length?unique.length+" transaction"+(unique.length===1?"":"s")+" recorded":"These dates were already recorded; schedule updated");setTimeout(()=>setNotice(""),2200); };
  const editRecurring = item => openEditModal("Edit recurring schedule",[
    {key:"title",label:"Description",value:item.title,required:true},
    {key:"amount",label:"Amount",value:item.amount,type:"number",min:"0.01",step:"0.01",required:true},
    {key:"type",label:"Type",value:item.type||"expense",type:"select",options:["expense","income"]},
    {key:"frequency",label:"Frequency",value:item.frequency||"monthly",type:"select",options:["weekly","biweekly","monthly","yearly"]},
    {key:"nextDate",label:"Next date",value:item.nextDate||today(),type:"date",required:true},
    {key:"account",label:"Account",value:item.account||"card",type:"select",options:["card","cash"]},
    {key:"category",label:"Category",value:item.category||"Bills"},
    {key:"note",label:"Note",value:item.note||"",type:"textarea"}
  ],values=>{const amount=Number(values.amount);if(!values.title.trim()||!(amount>0)||!["expense","income"].includes(values.type)||!["weekly","biweekly","monthly","yearly"].includes(values.frequency)||!validISODate(values.nextDate)||!["card","cash"].includes(values.account)){setNotice("Schedule details are invalid; no changes were saved");return false;}if(!save({...data,recurring:data.recurring.map(x=>x.id===item.id?{...x,title:values.title.trim(),amount,type:values.type,frequency:values.frequency,nextDate:values.nextDate,billingDay:Number(values.nextDate.slice(8,10)),account:values.account,category:values.category.trim()||"Other",note:values.note}:x)}))return false;setNotice("Recurring schedule updated");return true;});
  const deleteRecurring = id => save({...data,recurring:(data.recurring||[]).filter(r=>r.id!==id)});
  const addNetWorthItem = e => { e.preventDefault(); const name=netWorthForm.name.trim(),amount=Number(netWorthForm.amount),type=netWorthForm.type==="liability"?"liabilities":"assets"; if(!name||!Number.isFinite(amount)||amount<0)return; if(!save({...data,[type]:[...(data[type]||[]),{id:crypto.randomUUID(),name,amount,valuationDate:validISODate(netWorthForm.valuationDate)?netWorthForm.valuationDate:today(),note:netWorthForm.note.trim(),estimated:netWorthForm.estimated!==false}]}))return; setNetWorthForm({...netWorthForm,name:"",amount:"",note:"",valuationDate:today(),estimated:true}); setNotice(type==="assets"?"Asset added":"Debt added"); setTimeout(()=>setNotice(""),2000); };
  const addReconciliation=event=>{event.preventDefault();const actual=Number(reconciliationForm.actual);if(!Number.isFinite(actual)){setNotice("Enter a valid account balance");return;}const summary=calculateFinancialSummary(data.entries,today());const ledger=reconciliationForm.account==="card"?summary.cardBalance:summary.cashBalance;const item={id:crypto.randomUUID(),date:today(),account:reconciliationForm.account,actual,ledger,difference:actual-ledger,note:reconciliationForm.note.trim()};if(save({...data,reconciliations:[...(data.reconciliations||[]),item]})){setReconciliationForm({...reconciliationForm,actual:"",note:""});setNotice("Account reconciliation saved");}};
  const captureNetWorthSnapshot=()=>{const summary=calculateFinancialSummary(data.entries,today());const value=calculateNetWorth({cardBalance:summary.cardBalance,cashBalance:summary.cashBalance,assets:data.assets||[],liabilities:data.liabilities||[],peopleBalances:data.peopleBalances||[]});const item={date:today(),value,cardBalance:summary.cardBalance,cashBalance:summary.cashBalance,assets:(data.assets||[]).reduce((sum,x)=>sum+Number(x.amount||0),0),liabilities:(data.liabilities||[]).reduce((sum,x)=>sum+Number(x.amount||0),0),peopleOwedToMe:(data.peopleBalances||[]).filter(x=>x.direction==="owed"&&x.status!=="settled").reduce((sum,x)=>sum+Number(x.remaining??x.amount??0),0),peopleIOwe:(data.peopleBalances||[]).filter(x=>x.direction==="owe"&&x.status!=="settled").reduce((sum,x)=>sum+Number(x.remaining??x.amount??0),0),createdAt:new Date().toISOString(),manual:true,note:netWorthSnapshotNote.trim()};if(save({...data,netWorthSnapshots:[...(data.netWorthSnapshots||[]).filter(x=>x.date!==today()),item]})){setNetWorthSnapshotNote("");setNotice("Net worth snapshot captured");}};
  const updateNetWorthItem = (type,id,amount) => { const value=Number(amount); if(!Number.isFinite(value)||value<0)return; save({...data,[type]:(data[type]||[]).map(item=>item.id===id?{...item,amount:value,valuationDate:today()}:item)}); };
  const editNetWorthItem = (type,item) => openEditModal(type==="assets"?"Edit asset":"Edit debt",[
    {key:"name",label:type==="assets"?"Asset name":"Debt name",value:item.name,required:true},
    {key:"amount",label:"Amount",value:item.amount,type:"number",min:"0",step:"0.01",required:true},
    {key:"valuationDate",label:"Valuation date",value:item.valuationDate||today(),type:"date",required:true},
    {key:"note",label:"Valuation note",value:item.note||"",type:"textarea"},
    {key:"valuationType",label:"Value type",value:item.estimated===false?"actual":"estimated",type:"select",options:[{value:"estimated",label:"Estimated value"},{value:"actual",label:"Actual statement value"}]}
  ],values=>{const amount=Number(values.amount);if(!values.name.trim()||!Number.isFinite(amount)||amount<0||!validISODate(values.valuationDate)){setNotice("Enter a name, valid amount and valuation date");return false;}if(!save({...data,[type]:(data[type]||[]).map(x=>x.id===item.id?{...x,name:values.name.trim(),amount,valuationDate:values.valuationDate,note:values.note,estimated:values.valuationType!=="actual"}:x)}))return false;setNotice(type==="assets"?"Asset updated":"Debt updated");return true;});
  const deleteNetWorthItem = (type,id) => save({...data,[type]:(data[type]||[]).filter(item=>item.id!==id)});
  const addPeopleBalance = e => { e.preventDefault(); const person=peopleForm.person.trim(),amount=Number(peopleForm.amount); if(!person||!(amount>0))return; const item={id:crypto.randomUUID(),person,amount,remaining:amount,direction:peopleForm.direction,dueDate:peopleForm.dueDate,note:peopleForm.note.trim(),linkedTransactionId:peopleForm.linkedTransactionId||"",history:[],createdAt:Date.now(),status:"open"}; if(!save({...data,peopleBalances:[item,...(data.peopleBalances||[])]}))return; setPeopleForm({person:"",amount:"",direction:"owed",dueDate:"",note:"",linkedTransactionId:""}); setNotice("Balance added"); setTimeout(()=>setNotice(""),2000); };
  const updatePeopleRemaining = (id,value) => { const remaining=Number(value); if(!Number.isFinite(remaining)||remaining<0)return; save({...data,peopleBalances:(data.peopleBalances||[]).map(item=>{if(item.id!==id)return item;const previous=Number(item.remaining??item.amount),delta=previous-remaining;const history=delta>0.0001?[...(item.history||[]),{id:crypto.randomUUID(),date:today(),type:"repayment",amount:delta,remainingAfter:remaining}]:delta< -0.0001?[...(item.history||[]),{id:crypto.randomUUID(),date:today(),type:"adjustment",amount:Math.abs(delta),remainingAfter:remaining}]:item.history||[];return {...item,remaining,history,status:remaining===0?"settled":"open",settledAt:remaining===0?new Date().toISOString():""};})}); };
  const settlePeopleBalance = id => updatePeopleRemaining(id,0);
  const editPeopleBalance = item => openEditModal("Edit people balance",[
    {key:"person",label:"Person",value:item.person,required:true},
    {key:"amount",label:"Original amount",value:item.amount,type:"number",min:"0.01",step:"0.01",required:true},
    {key:"remaining",label:"Remaining amount",value:item.remaining??item.amount,type:"number",min:"0",step:"0.01",required:true},
    {key:"direction",label:"Direction",value:item.direction||"owed",type:"select",options:[{value:"owed",label:"They owe you"},{value:"owe",label:"You owe them"}]},
    {key:"dueDate",label:"Due date (optional)",value:item.dueDate||"",type:"date"},
    {key:"note",label:"Note",value:item.note||"",type:"textarea"}
  ],values=>{const amount=Number(values.amount),remaining=Number(values.remaining);if(!values.person.trim()||!(amount>0)||!Number.isFinite(remaining)||remaining<0||remaining>amount||!["owed","owe"].includes(values.direction)||(values.dueDate&&!validISODate(values.dueDate))){setNotice("Balance details are invalid; no changes were saved");return false;}if(!save({...data,peopleBalances:data.peopleBalances.map(x=>{if(x.id!==item.id)return x;const previous=Number(x.remaining??x.amount),delta=previous-remaining;const history=delta>0.0001?[...(x.history||[]),{id:crypto.randomUUID(),date:today(),type:"repayment",amount:delta,remainingAfter:remaining}]:delta< -0.0001?[...(x.history||[]),{id:crypto.randomUUID(),date:today(),type:"adjustment",amount:Math.abs(delta),remainingAfter:remaining}]:x.history||[];return {...x,person:values.person.trim(),amount,remaining,direction:values.direction,dueDate:values.dueDate,note:values.note,history,status:remaining===0?"settled":"open",settledAt:remaining===0?(x.settledAt||new Date().toISOString()):""};})}))return false;setNotice("People balance updated");return true;});
  const deletePeopleBalance = id => save({...data,peopleBalances:(data.peopleBalances||[]).filter(item=>item.id!==id)});
  const netWorthAssets = (data.assets||[]).reduce((sum,item)=>sum+Number(item.amount||0),0);
  const netWorthDebts = (data.liabilities||[]).reduce((sum,item)=>sum+Number(item.amount||0),0);
  const peopleOpen = (data.peopleBalances||[]).filter(item=>item.status!=="settled"&&Number(item.remaining??item.amount)>0);
  const peopleOverdue=peopleOpen.filter(item=>item.dueDate&&item.dueDate<today());
  const peopleOwedToMe = peopleOpen.filter(item=>item.direction==="owed").reduce((sum,item)=>sum+Number(item.remaining??item.amount),0);
  const peopleIOwe = peopleOpen.filter(item=>item.direction==="owe").reduce((sum,item)=>sum+Number(item.remaining??item.amount),0);
  const netWorthTotal = calculateNetWorth({cardBalance,cashBalance,assets:data.assets||[],liabilities:data.liabilities||[],peopleBalances:data.peopleBalances||[]});
  const createPot = e => { e.preventDefault(); const target=Number(potForm.target); if(!potForm.name.trim()||!(target>0))return; if(!save({...data,pots:[...(data.pots||[]),{id:crypto.randomUUID(),name:potForm.name.trim(),target,balance:0,createdAt:new Date().toISOString()}]}))return;setPotForm({name:"",target:""});setNotice("Savings pot created");setTimeout(()=>setNotice(""),2200); };
  const editPot = pot => openEditModal("Edit savings pot",[
    {key:"name",label:"Savings pot name",value:pot.name,required:true},
    {key:"target",label:"Target amount",value:pot.target,type:"number",min:"0.01",step:"0.01",required:true}
  ],values=>{const target=Number(values.target);if(!values.name.trim()||!(target>0)){setNotice("Enter a name and a target above zero");return false;}if(!save({...data,pots:(data.pots||[]).map(p=>p.id===pot.id?{...p,name:values.name.trim(),target}:p)}))return false;setNotice("Savings pot updated");return true;});
  const changePotBalance = (id,amount,direction) => { const value=Number(amount);if(!(value>0))return;const pot=(data.pots||[]).find(p=>p.id===id);if(!pot)return;if(direction==="withdraw"&&value>Number(pot.balance||0)){setNotice("Withdrawal exceeds this pot’s balance");setTimeout(()=>setNotice(""),2200);return;}const activity={id:crypto.randomUUID(),type:direction,amount:value,date:today(),createdAt:new Date().toISOString()};if(!save({...data,pots:(data.pots||[]).map(p=>p.id===id?{...p,balance:Math.max(0,Number(p.balance||0)+(direction==="add"?value:-value)),history:[...(p.history||[]),activity]}:p)}))return;setPotAmounts({...potAmounts,[id]:""});setNotice(direction==="add"?"Money added to pot":"Money withdrawn from pot");setTimeout(()=>setNotice(""),2200); };
  const deletePot = id => { const pot=(data.pots||[]).find(p=>p.id===id);if(pot)setConfirmDialog({type:"pot",id,name:pot.name}); };
  const createGoal = e => { e.preventDefault(); const target=Number(goalForm.target),plannedMonthly=Number(goalForm.plannedMonthly||0); if(!goalForm.name.trim()||!(target>0)||plannedMonthly<0)return; if(!save({...data,goals:[...(data.goals||[]),{id:crypto.randomUUID(),name:goalForm.name.trim(),target,current:0,deadline:goalForm.deadline||"",plannedMonthly}]}))return;setGoalForm({name:"",target:"",deadline:"",plannedMonthly:""});setNotice("Savings goal created");setTimeout(()=>setNotice(""),2200); };
  const editGoal = goal => openEditModal("Edit savings goal",[
    {key:"name",label:"Savings goal name",value:goal.name,required:true},
    {key:"target",label:"Target amount",value:goal.target,type:"number",min:"0.01",step:"0.01",required:true},
    {key:"deadline",label:"Target date (optional)",value:goal.deadline||"",type:"date"},
    {key:"plannedMonthly",label:"Planned monthly contribution",value:goal.plannedMonthly||0,type:"number",min:"0",step:"0.01"}
  ],values=>{const target=Number(values.target),plannedMonthly=Number(values.plannedMonthly);if(!values.name.trim()||!(target>0)||!Number.isFinite(plannedMonthly)||plannedMonthly<0||(values.deadline&&!validISODate(values.deadline))){setNotice("Goal details are invalid; no changes were saved");return false;}if(!save({...data,goals:(data.goals||[]).map(g=>g.id===goal.id?{...g,name:values.name.trim(),target,deadline:values.deadline,plannedMonthly}:g)}))return false;setNotice("Savings goal updated");return true;});
  const saveGoalPlan = (id,value) => { const plannedMonthly=Number(value);if(!Number.isFinite(plannedMonthly)||plannedMonthly<0){setNotice("Enter a valid monthly contribution");setTimeout(()=>setNotice(""),2200);return;}if(!save({...data,goals:(data.goals||[]).map(g=>g.id===id?{...g,plannedMonthly}:g)}))return;setGoalPlanDraft({...goalPlanDraft,[id]:String(plannedMonthly)});setNotice("Monthly contribution plan saved");setTimeout(()=>setNotice(""),2200); };
  const changeGoalProgress = (id,amount,direction) => { const value=Number(amount);if(!(value>0))return;const goal=(data.goals||[]).find(g=>g.id===id);if(!goal)return;if(direction==="withdraw"&&value>Number(goal.current||0)){setNotice("Withdrawal exceeds this goal’s saved amount");setTimeout(()=>setNotice(""),2200);return;}const activity={id:crypto.randomUUID(),type:direction,amount:value,date:today(),createdAt:new Date().toISOString()};if(!save({...data,goals:(data.goals||[]).map(g=>g.id===id?{...g,current:Math.max(0,Number(g.current||0)+(direction==="add"?value:-value)),history:[...(g.history||[]),activity]}:g)}))return;setContribution({...contribution,[id]:""});setNotice(direction==="add"?"Goal contribution recorded":"Goal withdrawal recorded");setTimeout(()=>setNotice(""),2200); };
  const renderSavingsHistory = history => <details className="savings-history"><summary>Activity history <span>{(history||[]).length} entries</span></summary>{(history||[]).length?<div className="savings-history-list">{[...(history||[])].sort((a,b)=>(b.date||"").localeCompare(a.date||"")||(b.createdAt||"").localeCompare(a.createdAt||"")).map(item=><div className="savings-history-item" key={item.id}><span className={"savings-history-icon "+(item.type==="add"?"deposit":"withdrawal")}>{item.type==="add"?<ArrowDownLeft size={15}/>:<ArrowUpRight size={15}/>}</span><div><strong>{item.type==="add"?"Deposit":"Withdrawal"}</strong><small>{item.date?new Date(item.date+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"Date unavailable"}</small></div><b className={item.type==="add"?"positive":"negative"}>{item.type==="add"?"+":"−"}{money(Number(item.amount||0),data.currency)}</b></div>)}</div>:<p className="savings-history-empty">No activity recorded yet. Older balance changes were not saved in the history.</p>}</details>;
  const deleteGoal = id => { const goal=(data.goals||[]).find(g=>g.id===id); if(goal)setConfirmDialog({type:"goal",id,name:goal.name}); };
  const confirmSensitiveAction = () => { if(!confirmDialog)return; let saved=false;if(confirmDialog.type==="goal"){saved=save({...data,goals:(data.goals||[]).filter(g=>g.id!==confirmDialog.id)});if(saved)setNotice("Savings goal deleted");} else if(confirmDialog.type==="pot"){saved=save({...data,pots:(data.pots||[]).filter(p=>p.id!==confirmDialog.id)});if(saved)setNotice("Savings pot deleted");} else if(confirmDialog.type==="clear"&&confirmPhrase==="DELETE"){saved=save({...data,entries:[]});if(saved)setNotice("All transactions cleared");} else return;if(!saved)return; setConfirmDialog(null);setConfirmPhrase("");setTimeout(()=>setNotice(""),2200); };
  const exportData = () => { const exportedAt=new Date().toISOString(); const backup={...data,backupVersion:2,exportedAt,app:"Ledger"}; const json=JSON.stringify(backup,null,2); const blob=new Blob([json],{type:"application/json"}); const a=document.createElement("a"); const href=URL.createObjectURL(blob); a.href=href; a.download="ledger-backup.json"; a.click(); URL.revokeObjectURL(href); const record={id:exportedAt,createdAt:exportedAt,sizeBytes:blob.size,transactions:data.entries.length}; const history=[record,...readExportHistory()].slice(0,10); try{localStorage.setItem(EXPORT_KEY,exportedAt);localStorage.setItem(EXPORT_HISTORY_KEY,JSON.stringify(history));}catch{} setLastExport(exportedAt);setExportHistory(history); };
  const importData = async (file,mappingOverride=null) => {
    try {
      if(!file) return;
      if(file.size > 20*1024*1024) throw Error("File is larger than the 20 MB import limit");
      if(file.name.toLowerCase().endsWith(".json")) {
        const backup=JSON.parse(await file.text());
        const validation=validateLedgerBackup(backup);
        if(!validation.valid) throw Error("Invalid backup: "+validation.error);
        const {entries:unique,duplicates}=mergeImportedTransactions(data.entries,backup.entries);
        requestActionConfirm("Backup contains "+backup.entries.length+" transactions. "+unique.length+" are new and "+duplicates+" already exist. Import new transactions and merge settings and saved records?",()=>{
          const cats=backup.categories||{};
          const saved=save({
            currency:currencies.includes(backup.currency)?backup.currency:data.currency,
            entries:[...unique,...data.entries],
            budgets:{...(data.budgets||{}),...(backup.budgets||{})},
            budgetRollover:{...(data.budgetRollover||{}),...(backup.budgetRollover||{})},
            budgetOverrides:mergeBudgetOverrides(data.budgetOverrides,backup.budgetOverrides),
            budgetWarningsEnabled:backup.budgetWarningsEnabled===undefined?data.budgetWarningsEnabled!==false:backup.budgetWarningsEnabled,
            goals:mergeRecordsById(data.goals,backup.goals),pots:mergeRecordsById(data.pots,backup.pots),
            recurring:mergeRecordsById(data.recurring,backup.recurring),assets:mergeRecordsById(data.assets,backup.assets),
            liabilities:mergeRecordsById(data.liabilities,backup.liabilities),peopleBalances:mergeRecordsById(data.peopleBalances,backup.peopleBalances),
            subscriptions:mergeRecordsById(data.subscriptions,backup.subscriptions),templates:mergeRecordsById(data.templates,backup.templates),budgetTemplates:mergeRecordsById(data.budgetTemplates,backup.budgetTemplates),budgetSnapshots:mergeSnapshotsByPeriod(data.budgetSnapshots,backup.budgetSnapshots,"month","capturedAt"),netWorthSnapshots:mergeSnapshotsByPeriod(data.netWorthSnapshots,backup.netWorthSnapshots,"date","createdAt"),reminders:mergeRecordsById(data.reminders,backup.reminders),plannedCashflow:mergeRecordsById(data.plannedCashflow,backup.plannedCashflow),cashflowScenarios:mergeRecordsById(data.cashflowScenarios,backup.cashflowScenarios),reconciliations:mergeRecordsById(data.reconciliations,backup.reconciliations),savedFilters:mergeRecordsById(data.savedFilters,backup.savedFilters),forecastExclusions:[...new Set([...(data.forecastExclusions||[]),...(backup.forecastExclusions||[])])],
            categories:{income:[...new Set([...(data.categories?.income||[]),...(cats.income||[])])],expense:[...new Set([...(data.categories?.expense||[]),...(cats.expense||[])])]}
          });
          if(saved) setNotice("Backup merged: "+unique.length+" new transactions, "+duplicates+" duplicates skipped");
        },"Import backup");
        return;
      }
      const bytes=await file.arrayBuffer();
      const book=XLSX.read(bytes,{type:"array",cellDates:true});
      const sheet=book.Sheets[book.SheetNames[0]];
      if(!sheet) throw Error("The spreadsheet has no readable worksheet");
      const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:null,raw:true});
      if(!rows.length) throw Error("The spreadsheet is empty");
      if(rows.length>50001) throw Error("Spreadsheet exceeds the 50,000 row import limit");
      const headers=(rows[0]||[]).map(value=>String(value||"").trim().toLowerCase());
      const aliases={date:["date","transaction date","posted date"],type:["type","transaction type"],category:["category","expense category"],description:["description","title","name","merchant","payee"],amount:["amount","value","transaction amount"],account:["account","payment account"],"from account":["from account","source account"],"to account":["to account","destination account"],card:["card","card balance","bank balance"],cash:["cash","cash balance"]};
      const detected=Object.fromEntries(Object.entries(aliases).map(([key,names])=>[key,headers.findIndex(header=>names.includes(header))]));
      const importKind=detectSpreadsheetImportKind(detected);
      const defaultMapping=importKind==="transactions"?{date:detected.date,type:detected.type,category:detected.category,description:detected.description,amount:detected.amount,account:detected.account,"from account":detected["from account"],"to account":detected["to account"]}:{date:detected.date>=0?detected.date:0,card:detected.card>=0?detected.card:1,cash:detected.cash>=0?detected.cash:2};
      if(!mappingOverride){setImportPreview({file,headers,mapping:defaultMapping,kind:importKind,rows:rows.slice(1),counts:spreadsheetPreviewCounts(rows.slice(1),defaultMapping,importKind,data.entries),sampleRows:rows.slice(1,4),rowCount:Math.max(0,rows.length-1)});return;}
      const dateFromCell=value=>{
        if(value instanceof Date && !Number.isNaN(value.getTime())) {
          const y=value.getFullYear(),m=String(value.getMonth()+1).padStart(2,"0"),d=String(value.getDate()).padStart(2,"0");
          const result=y+"-"+m+"-"+d; return validISODate(result)?result:null;
        }
        if(typeof value==="number") {
          const parts=XLSX.SSF.parse_date_code(value);
          if(!parts) return null;
          const result=String(parts.y).padStart(4,"0")+"-"+String(parts.m).padStart(2,"0")+"-"+String(parts.d).padStart(2,"0");
          return validISODate(result)?result:null;
        }
        const raw=String(value??"").trim();
        const match=raw.match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/);
        return match&&validISODate(match[1])?match[1]:null;
      };
      const parseAmount=value=>{
        if(typeof value==="number") return value;
        if(typeof value==="string") return Number(value.trim().replace(/\s/g,"").replace(",","."));
        return NaN;
      };
      const mapped=mappingOverride;
      if(importKind==="transactions") {
        const missingMappings=getMissingTransactionMappings(mapped);
        const hasTransferRows=Number.isInteger(mapped.type)&&mapped.type>=0&&rows.slice(1).some(row=>String(row?.[mapped.type]||"").trim().toLowerCase()==="transfer");
        if(hasTransferRows){if(!Number.isInteger(mapped["from account"])||mapped["from account"]<0)missingMappings.push("from account");if(!Number.isInteger(mapped["to account"])||mapped["to account"]<0)missingMappings.push("to account");}
        if(missingMappings.length) throw Error("Transaction spreadsheet detected, but these required columns are not mapped: "+missingMappings.join(", ")+". Map each field before importing. This file will not be treated as a balance-history spreadsheet.");
        const col=name=>mapped[name], imported=[], fingerprintCounts=new Map();
        const stableHash=value=>{let hash=2166136261;for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}return (hash>>>0).toString(36);};
        let rejected=0;
        rows.slice(1).forEach((row,index)=>{
          if(!row||row.every(value=>value===null||value===""))return;
          const date=dateFromCell(row[col("date")]),type=String(row[col("type")]||"").trim().toLowerCase();
          const amount=parseAmount(row[col("amount")]),account=String(row[col("account")]||"").trim().toLowerCase();
          const fromAccount=String(row[mapped["from account"]]||"").trim().toLowerCase(),toAccount=String(row[mapped["to account"]]||"").trim().toLowerCase();
          const validAccount=type==="transfer"?["card","cash"].includes(fromAccount)&&["card","cash"].includes(toAccount)&&fromAccount!==toAccount:["card","cash"].includes(account);
          if(!date||!["income","expense","transfer"].includes(type)||!Number.isFinite(amount)||amount<=0||!validAccount){rejected++;return;}
          const category=String(row[col("category")]||"Other").trim().slice(0,160);
          const title=String(row[col("description")]||"Imported transaction").trim().slice(0,500);
          const fingerprint=[date,type,title.toLowerCase(),amount.toFixed(2),category.toLowerCase(),account||"card",fromAccount,toAccount].join("|");
          const occurrence=fingerprintCounts.get(fingerprint)||0;
          fingerprintCounts.set(fingerprint,occurrence+1);
          imported.push({
            id:"ledger-import-"+stableHash(fingerprint)+"-"+occurrence,date,type,category,title,amount,
            account:account||"card",fromAccount,toAccount,note:"Imported from Ledger spreadsheet",origin:"imported",createdAt:Date.now()+index
          });
        });
        if(!imported.length) throw Error("No valid transaction rows found. "+rejected+" non-empty rows were rejected; check dates, amounts, types and account fields.");
        const {entries:unique,duplicates}=mergeImportedTransactions(data.entries,imported);
        requestActionConfirm("Import preview for "+file.name+": "+imported.length+" valid rows, "+unique.length+" new, "+duplicates+" duplicates, "+rejected+" rejected. Column mapping: "+Object.entries(mapped).filter(([key,index])=>index>=0).map(([key,index])=>key+" → "+String(rows[0][index])).join(", ")+". Add only the new transactions?",()=>{if(save({...data,entries:[...unique,...data.entries]}))setNotice("Spreadsheet import: "+unique.length+" added, "+duplicates+" duplicates skipped, "+rejected+" invalid rows rejected");},"Import transactions");
        return;
      }
      const records=[];let previous=null,rejected=0;
      const numberOrNull=value=>value===null||value===""||value===undefined?null:parseAmount(value);
      // A balance sheet is a series of snapshots: sort by date, then keep the
      // last non-empty snapshot for each date (original row order breaks ties).
      // This prevents same-day intermediate rows from creating artificial deltas.
      const datedRows=rows.map((row,index)=>({row,index,date:dateFromCell(row?.[mapped.date])}))
        .filter(item=>item.date&&item.row&&!item.row.every(value=>value===null||value===""))
        .sort((a,b)=>a.date.localeCompare(b.date)||a.index-b.index);
      const rejectedRows=rows.slice(1).filter(row=>row&&!row.every(value=>value===null||value==="")&&!dateFromCell(row[mapped.date])).length;
      rejected+=rejectedRows;
      const byDate=new Map();
      datedRows.forEach(item=>byDate.set(item.date,item));
      const snapshots=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
      snapshots.forEach(({row,index,date})=>{
        const card=numberOrNull(row[mapped.card]),cash=numberOrNull(row[mapped.cash]);
        if(((card===null||!Number.isFinite(card))&&(cash===null||!Number.isFinite(cash)))||(card!==null&&!Number.isFinite(card))||(cash!==null&&!Number.isFinite(cash))){rejected++;return;}
        const current={card:Number.isFinite(card)?card:(previous?.card||0),cash:Number.isFinite(cash)?cash:(previous?.cash||0)};
        const addRecord=(amount,title,category,account,kind)=>{
          if(Math.abs(amount)<0.005)return;
          const suffix=kind==="opening"?"opening": "change";
          records.push({id:"sheet-"+date+"-"+account+"-"+suffix,title,amount:Math.round(Math.abs(amount)*100)/100,type:amount>0?"income":"expense",category,date,account,note:"Imported from spreadsheet",origin:"imported",createdAt:Date.now()+index});
        };
        if(!previous){addRecord(current.card,"Opening card balance","Opening balance","card","opening");addRecord(current.cash,"Opening cash balance","Opening balance","cash","opening");}
        else {addRecord(current.card-previous.card,"Card balance change","Card","card","change");addRecord(current.cash-previous.cash,"Cash balance change","Cash","cash","change");}
        previous=current;
      });
      if(!records.length) throw Error("No usable date/card/cash rows found. "+rejected+" rows were rejected; dates must be valid ISO dates or real spreadsheet dates.");
      requestActionConfirm("Found "+records.length+" balance records in "+file.name+". "+rejected+" invalid rows were skipped. Add or update these records?",()=>{
        const byId=new Map(data.entries.map(entry=>[entry.id,entry]));
        records.forEach(entry=>byId.set(entry.id,entry));
        if(save({...data,entries:[...byId.values()]}))setNotice("Imported "+records.length+" spreadsheet records; "+rejected+" invalid rows skipped");
      },"Import balances");
    } catch(error) {
      setNotice("Import failed: "+(error?.message||"check the file format"));
    }
  };
  const applyImportPreview = () => {if(!importPreview)return;const preview=importPreview;setImportPreview(null);importData(preview.file,preview.mapping);};
  const upcomingSchedules = [...(data.recurring||[]).map(item=>({...item,source:"recurring"})),...(data.subscriptions||[]).filter(item=>item.active!==false).map(item=>({...item,title:item.name,type:"expense",source:"subscription"}))].map(item=>{const due=new Date((item.nextDate||today())+"T12:00:00");const now=new Date(today()+"T12:00:00");const days=Math.round((due-now)/86400000);return {...item,days};}).sort((a,b)=>(a.nextDate||"").localeCompare(b.nextDate||""));
  const upcomingObligations30=(upcomingSchedules||[]).filter(item=>item.type==="expense"&&item.days>=0&&item.days<=30).reduce((sum,item)=>sum+Number(item.amount||0),0);
  const overdueSchedules = upcomingSchedules.filter(item=>item.days<0);
  const dueSoonSchedules = upcomingSchedules.filter(item=>item.days>=0&&item.days<=7);
  const upcomingTotal = dueSoonSchedules.reduce((sum,item)=>sum+Number(item.amount||0),0);
  const automaticReminders = [
    ...(data.subscriptions||[]).filter(item=>item.active!==false).map(item=>({id:"subscription-"+item.id,title:item.name,kind:"Subscription",date:item.nextDate,amount:Number(item.amount||0),type:"expense"})),
    ...(data.recurring||[]).map(item=>({id:"recurring-"+item.id,title:item.title,kind:item.type==="income"?"Recurring income":"Recurring bill",date:item.nextDate,amount:Number(item.amount||0),type:item.type||"expense"})),
    ...(data.goals||[]).filter(item=>item.deadline&&Number(item.current||0)<Number(item.target||0)).map(item=>({id:"goal-"+item.id,title:item.name,kind:"Savings goal deadline",date:item.deadline,amount:null,type:"goal"}))
  ].filter(item=>validISODate(item.date)).map(item=>({...item,days:Math.round((new Date(item.date+"T12:00:00")-new Date(today()+"T12:00:00"))/86400000)})).filter(item=>item.days<=60).sort((a,b)=>a.date.localeCompare(b.date));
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
  const toggleForecastExclusion=key=>save({...data,forecastExclusions:forecastExclusions.has(key)?[...forecastExclusions].filter(item=>item!==key):[...forecastExclusions,key]});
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
  const monthEndDate = (()=>{const d=new Date(today()+"T12:00:00");d.setMonth(d.getMonth()+1,0);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");})();
  const elapsedMonthDays = Number(today().slice(8,10));
  const daysRemainingInMonth = Math.max(0,Number(monthEndDate.slice(8,10))-elapsedMonthDays);
  const monthToDateRows = data.entries.filter(e=>e.date?.slice(0,7)===today().slice(0,7)&&e.date<=today());
  const monthToDateIncome = monthToDateRows.filter(e=>e.type==="income").reduce((sum,e)=>sum+Number(e.amount||0),0);
  const monthToDateExpenses = monthToDateRows.filter(e=>e.type==="expense").reduce((sum,e)=>sum+Number(e.amount||0),0);
  const averageDailyIncome = elapsedMonthDays?monthToDateIncome/elapsedMonthDays:0;
  const averageDailyExpenses = elapsedMonthDays?monthToDateExpenses/elapsedMonthDays:0;
  const patternIncomeRemaining = averageDailyIncome*daysRemainingInMonth;
  const patternExpensesRemaining = averageDailyExpenses*daysRemainingInMonth;
  const futureMonthEntries=data.entries.filter(entry=>isFutureDatedEntry(entry,today())&&entry.date<=monthEndDate);
  const monthEndScheduledOccurrences=upcomingSchedules.flatMap(item=>dueDatesThrough(item.nextDate||today(),item.frequency||"monthly",item.billingDay||Number((item.nextDate||today()).slice(8,10)),monthEndDate,5000).dates.filter(date=>date>today()&&!futureMonthEntries.some(entry=>matchesFutureOccurrence(entry,item,date))).map(date=>({...item,forecastDate:date,forecastKey:item.source+":"+item.id+":"+date})));
  const monthEndPlannedItems=(data.plannedCashflow||[]).filter(item=>item.date>today()&&item.date<=monthEndDate&&!futureMonthEntries.some(entry=>entry.date===item.date&&entry.type===item.type&&Math.round(Number(entry.amount||0)*100)===Math.round(Number(item.amount||0)*100)&&String(entry.title||"").trim().toLowerCase()===String(item.title||"").trim().toLowerCase())&&!monthEndScheduledOccurrences.some(item2=>item2.forecastDate===item.date&&item2.type===item.type&&Math.round(Number(item2.amount||0)*100)===Math.round(Number(item.amount||0)*100)&&String(item2.title||"").trim().toLowerCase()===String(item.title||"").trim().toLowerCase())).map(item=>({...item,forecastDate:item.date,source:"planned",forecastKey:"planned:"+item.id+":"+item.date}));
  const monthEndScheduled=[...monthEndScheduledOccurrences,...monthEndPlannedItems].filter(item=>!forecastExclusions.has(item.forecastKey));
  const scheduledMonthIncome = monthEndScheduled.filter(item=>item.type==="income").reduce((sum,item)=>sum+Number(item.amount||0),0);
  const scheduledMonthExpenses = monthEndScheduled.filter(item=>item.type==="expense").reduce((sum,item)=>sum+Number(item.amount||0),0);
  const balanceAsOfToday = calculateBalanceAsOf(data.entries,today());
  const recordedFutureMonthNet = calculateBalanceAsOf(data.entries,monthEndDate)-balanceAsOfToday;
  const monthEndPatternNet = patternIncomeRemaining-patternExpensesRemaining;
  const monthEndScheduledNet = scheduledMonthIncome-scheduledMonthExpenses;
  const estimatedMonthEndBalance = balanceAsOfToday+recordedFutureMonthNet+monthEndPatternNet+monthEndScheduledNet;
  const transactionPageSize=100;
  const transactionPageCount=Math.max(1,Math.ceil(filtered.length/transactionPageSize));
  const visibleEntries = tab==="Overview" ? filtered.slice(0,3) : filtered.slice(transactionPage*transactionPageSize,(transactionPage+1)*transactionPageSize);
  const selectionSummary = getSelectionSummary(selectedEntryIds,visibleEntries.map(item=>item.id));
  useEffect(()=>{if(transactionPage>=transactionPageCount)setTransactionPage(Math.max(0,transactionPageCount-1));},[transactionPage,transactionPageCount]);
  const activeGoals=(data.goals||[]).filter(item=>!item.archived),archivedGoals=(data.goals||[]).filter(item=>item.archived);
  const activePots=(data.pots||[]).filter(item=>!item.archived),archivedPots=(data.pots||[]).filter(item=>item.archived);
  const netWorthHistory=(data.netWorthSnapshots||[]).slice().sort((a,b)=>a.date.localeCompare(b.date)).slice(-30);
  const netWorthLatest=netWorthHistory[netWorthHistory.length-1],netWorthPrevious=netWorthHistory[netWorthHistory.length-2];
  const netWorthChange=netWorthLatest&&netWorthPrevious?Number(netWorthLatest.value||0)-Number(netWorthPrevious.value||0):null;
  const netWorthScale=Math.max(1,...netWorthHistory.map(item=>Math.abs(Number(item.value||0))));
  const grouped = visibleEntries.reduce((acc,e)=>{(acc[e.date] ||= []).push(e);return acc;},{});
  const modalOpen=Boolean(pendingDelete||bulkDeleteConfirm||bulkCategoryPreview||backupPreview||confirmDialog||editModal||actionConfirm||showForm);
  const lastModalTrigger=useRef(null);
  useEffect(()=>{const rememberTrigger=event=>{if(modalOpen)return;const target=event.target?.closest?.('button,a,[tabindex]:not([tabindex="-1"])');if(target)lastModalTrigger.current=target;};document.addEventListener("pointerdown",rememberTrigger,true);return()=>document.removeEventListener("pointerdown",rememberTrigger,true);},[modalOpen]);

  useEffect(()=>{if(!moreNavOpen)return;const trigger=document.querySelector('.mobile-nav button[aria-expanded="true"]');const menu=document.querySelector('.mobile-more-menu');const nodes=()=>[...(menu?.querySelectorAll('button:not([disabled])')||[])];nodes()[0]?.focus();const onKeyDown=event=>{if(event.key==="Escape"){event.preventDefault();setMoreNavOpen(false);trigger?.focus();return;}if(event.key==="Tab"){const list=nodes();if(!list.length)return;if(event.shiftKey&&document.activeElement===list[0]){event.preventDefault();list[list.length-1].focus();}else if(!event.shiftKey&&document.activeElement===list[list.length-1]){event.preventDefault();list[0].focus();}}};document.addEventListener("keydown",onKeyDown);return()=>{document.removeEventListener("keydown",onKeyDown);if(trigger?.isConnected)trigger.focus();};},[moreNavOpen]);

  useEffect(()=>{if(!modalOpen)return;const previous=lastModalTrigger.current||document.activeElement;const getDialog=()=>document.querySelector('[role="dialog"][aria-modal="true"]');const focusables=()=>[...((getDialog()?.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))||[])].filter(node=>node.getAttribute("aria-hidden")!=="true");const focusFirst=()=>{const first=focusables()[0];first?.focus();};focusFirst();const onKeyDown=event=>{if(event.key==="Escape"){event.preventDefault();setPendingDelete(null);setBulkDeleteConfirm(null);setBulkCategoryPreview(null);setBackupPreview(null);setConfirmDialog(null);setConfirmPhrase("");setEditModal(null);setActionConfirm(null);setShowForm(false);setEditingId(null);return;}if(event.key==="Tab"){const nodes=focusables();if(!nodes.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}};document.addEventListener("keydown",onKeyDown);return()=>{document.removeEventListener("keydown",onKeyDown);if(previous?.isConnected)previous.focus?.();lastModalTrigger.current=null;};},[modalOpen]);
  if(storageMode==="checking") return <div className={"storage-startup "+(theme==="dark"?"theme-dark":"theme-light")} role="status" aria-live="polite"><div className="storage-startup-card"><span className="brand-mark">L</span><strong>Opening Ledger…</strong><span>Checking your saved data before enabling edits.</span></div></div>;
  return <div className={"shell "+(theme==="dark"?"theme-dark":"theme-light")+" tab-"+tab.toLowerCase()+(dashboardCompact&&tab==="Overview"?" dashboard-compact":"")}>
    <aside className="sidebar"><a className="brand" href="#" aria-label="Ledger overview"><span className="brand-mark">L</span><span>ledger<small>PERSONAL FINANCE</small></span></a><div className="nav-label">WORKSPACE</div><nav className="sidebar-nav" aria-label="Main navigation">{[["Overview",LayoutDashboard],["Transactions",List],["Calendar",CalendarDays],["Upcoming",CalendarClock],["Insights",BarChart3],["Goals",Target],["Recurring",Repeat],["Subscriptions",CreditCard],["Reminders",CalendarClock],["Planning",BarChart3],["Settings",Settings]].map(([name,Icon])=><button type="button" key={name} className={"nav-item "+(tab===name?"active":"")} aria-current={tab===name?"page":undefined} onClick={()=>{setTab(name);setMoreNavOpen(false);}}><Icon size={18}/>{name}</button>)}</nav><div className="side-bottom"><div className="privacy-dot"/><span>Local-first<small>Cloud backups are optional.</small></span></div></aside>
    <main className="main"><header className="topbar"><div className="mobile-brand"><span className="brand-mark">L</span> ledger</div><div className="top-actions"><span className="local-pill" role="status" aria-live="polite" data-status={saveState==="error"?"error":saveState==="saving"?"saving":"saved"} title={saveState==="error"?"A local save failed. Check browser storage availability.":storageMode==="local"?"Using browser storage fallback.":storageMode==="checking"?"Checking local storage.":"Data is saved on this device."}><i/> {saveState==="saving"?"Saving…":saveState==="error"?"Save failed":storageMode==="checking"?"Checking storage…":storageMode==="local"?"Saved in browser storage":"Saved on this device"}</span><button type="button" className="icon-btn" aria-label="Export backup" title="Export backup" onClick={exportData}><Download size={18}/></button></div></header>
    <div className={"content "+(tab==="Overview"?"dashboard-content dashboard-layout-"+dashboardLayout:"")}>{tab==="Settings"?<SettingsScreen {...{changeTheme,theme,data,save,currencies,budgetCategories,clearAllBudgets,budgetTemplateName,setBudgetTemplateName,saveBudgetTemplate,budgetTemplateSelected,setBudgetTemplateSelected,applyBudgetTemplate,budgetCopyTargetMonth,setBudgetCopyTargetMonth,copyBudgetsToMonth,budgetOverrideForm,setBudgetOverrideForm,saveTemporaryBudget,removeTemporaryBudget,money,effectiveBudgets,categoryForm,setCategoryForm,addCategory,customCategories,deleteCategory,openEditModal,setNotice,requestActionConfirm,storageMode,autoBackups,lastExport,backupLabel,exportHistory,waitForSave:()=>lastSavePromise.current,prepareCloudRestore,exportData,createAutoBackup,importData,verifyAutoBackup,restoreAutoBackup,storageEstimate,validateLedgerBackup,setConfirmPhrase,setConfirmDialog}}/>:<>
    <div className="page-heading"><div><div className="eyebrow">{tab==="Overview"?"YOUR FINANCES":tab==="Insights"?"ANALYTICS":tab==="Goals"?"SAVINGS":tab==="Calendar"?"CALENDAR":tab==="Upcoming"?"SCHEDULED":tab==="Subscriptions"?"BILLING":tab==="Reminders"?"REMINDERS":tab==="Planning"?"PLANNING":"ACTIVITY"}</div><h1>{tab==="Overview"?"Good to see you.":tab==="Insights"?"Your money, explained.":tab==="Goals"?"Goals worth reaching.":tab==="Calendar"?"Your month, at a glance.":tab==="Upcoming"?"What’s coming up?":tab==="Subscriptions"?"Your subscriptions.":tab==="Reminders"?"Dates worth remembering.":tab==="Planning"?"Plan different futures.":"Transactions"}</h1><p className="subhead">{tab==="Overview"?"A clearer picture of where things stand.":tab==="Insights"?"Explore spending patterns and compare months.":tab==="Goals"?"Track what you are saving towards.":tab==="Calendar"?"Select a day to see its activity.":tab==="Upcoming"?"Payments and income coming up.":tab==="Subscriptions"?"Keep track of recurring services and their renewal dates.":tab==="Reminders"?"Review upcoming bills, income and savings deadlines.":tab==="Planning"?"Compare what-if cash-flow scenarios without changing balances.":"Every movement, all in one place."}</p></div><div className="page-head-actions">{tab==="Overview"&&<button type="button" className={"secondary dashboard-customize-btn "+(dashboardEditing?"active":"")} onClick={()=>setDashboardEditing(v=>!v)}><SlidersHorizontal size={15}/>{dashboardEditing?"Done":"Customize"}</button>}{["Overview","Transactions"].includes(tab)&&<button type="button" className="primary" onClick={()=>setShowForm(true)}><Plus size={17}/> Add transaction</button>}</div></div>{tab==="Overview"&&dashboardEditing&&<section className="dashboard-editor"><div className="section-head"><div><h2>Customize dashboard</h2><p>Choose what appears on your home screen.</p></div></div><div className="dashboard-widget-options">{[["balance","Net balance"],["accounts","Card and cash balances"],["chart","Balance history"],["monthly","Monthly summary and budgets"],["activity","Recent transactions"]].map(([key,label])=><div className="dashboard-widget-option" key={key}><label><span>{label}</span><input type="checkbox" checked={dashboardWidgets.includes(key)} onChange={()=>toggleDashboardWidget(key)}/></label>{dashboardWidgets.includes(key)&&<div className="dashboard-order-controls"><button type="button" className="secondary" aria-label={"Move "+label+" up"} disabled={dashboardOrder(key)===0} onClick={()=>moveDashboardWidget(key,-1)}>↑</button><span>{dashboardOrder(key)+1}</span><button type="button" className="secondary" aria-label={"Move "+label+" down"} disabled={dashboardOrder(key)===dashboardWidgets.length-1} onClick={()=>moveDashboardWidget(key,1)}>↓</button></div>}</div>)}</div><div className="dashboard-layout-picker"><strong>Widget layout</strong><div><button type="button" className={dashboardLayout==="stack"?"active":""} onClick={()=>setLayout("stack")}>Stacked</button><button type="button" className={dashboardLayout==="grid"?"active":""} onClick={()=>setLayout("grid")}>Two-column</button></div></div><label className="dashboard-density"><span><strong>Compact spacing</strong><small>Reduce gaps and panel padding.</small></span><input type="checkbox" checked={dashboardCompact} onChange={e=>toggleDashboardCompact(e.target.checked)}/></label><button type="button" className="text-button" onClick={()=>{updateDashboard(["balance","accounts","chart","monthly","activity"]);toggleDashboardCompact(false);setLayout("stack");}}>Reset dashboard</button></section>}
    <DashboardScreen {...{tab,dashboardOrder,dashboardWidgets,money,total,data,futureTotal,cardBalance,cashBalance,chartMetrics,setChartMetrics,chart,balanceHistory,selectedChartIndex,setSelectedChartIndex,monthIncome,monthExpenses,budgetRows,totalBudget,totalBudgetSpent,remainingBudget,unbudgetedCategorySpent}} />
    {tab==="Calendar"&&<CalendarScreen {...{ calendarMonth, setCalendarMonth, setCalendarDate, calendarFirst, calendarDate, calendarScheduledIncome, data, money, calendarScheduledExpenses, calendarTotalSpend, calendarAverageSpend, calendarPeakSpend, calendarCells, calendarDailySpend, calendarHeatLevel, calendarScheduledItems, calendarEntries, calendarTotals, calendarSelectedSchedules, today, recordDue, recordSubscriptionPayment }} />}
    {tab==="Goals"&&<GoalsScreen {...{activePots,archivedPots,money,data,editPot,archiveSavingsItem,deletePot,potAmounts,setPotAmounts,changePotBalance,renderSavingsHistory,potForm,setPotForm,createPot,activeGoals,editGoal,deleteGoal,goalPlanDraft,setGoalPlanDraft,saveGoalPlan,goalScenarioDraft,setGoalScenarioDraft,contribution,setContribution,changeGoalProgress,goalHistoryTooltip,setGoalHistoryTooltip,archivedGoals,goalForm,setGoalForm,createGoal}} />}
    {tab==="Reminders"&&<RemindersScreen {...{ automaticReminders, money, data, reminderForm, setReminderForm, addReminder, toggleReminder, deleteReminder }} />}
    {tab==="Planning"&&<PlanningScreen {...{addCashflowScenario,scenarioName,setScenarioName,data,scenarioSelected,setScenarioSelected,editScenarioName,deleteCashflowScenario,addScenarioItem,scenarioItemForm,setScenarioItemForm,editScenarioItem,deleteScenarioItem,duplicateCashflowScenario,scenarioHorizon,setScenarioHorizon,scenarioHorizonLabel,scenarioBaseResult,scenarioResults,scenarioComparisonMax,money,scenarioNote,setScenarioNote,archiveCashflowScenario,scenarioHorizonComparisons}} />}
    {tab==="Upcoming"&&<><section className="monthly-panel month-end-forecast"><div className="section-head"><div><h2>Estimated month-end balance</h2><p>Projection for {new Date(monthEndDate+"T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"})}, using recorded daily averages, schedules and planned cash-flow items.</p></div><strong className={estimatedMonthEndBalance>=0?"trend-up":"trend-down"}>{money(estimatedMonthEndBalance,data.currency)}</strong></div><div className="month-end-forecast-grid"><div><span>Balance today</span><strong>{money(balanceAsOfToday,data.currency)}</strong></div><div><span>Recorded future transactions</span><strong className={recordedFutureMonthNet>=0?"trend-up":"trend-down"}>{recordedFutureMonthNet>=0?"+":"−"}{money(Math.abs(recordedFutureMonthNet),data.currency)}</strong></div><div><span>Expected from spending pattern</span><strong className={monthEndPatternNet>=0?"trend-up":"trend-down"}>{monthEndPatternNet>=0?"+":"−"}{money(Math.abs(monthEndPatternNet),data.currency)}</strong></div><div><span>Scheduled income</span><strong className="trend-up">+{money(scheduledMonthIncome,data.currency)}</strong></div><div><span>Scheduled payments</span><strong className="trend-down">−{money(scheduledMonthExpenses,data.currency)}</strong></div></div><p className="forecast-note">Daily averages use this month's recorded income and expenses so far ({elapsedMonthDays} {elapsedMonthDays===1?"day":"days"}). {daysRemainingInMonth} {daysRemainingInMonth===1?"day":"days"} remain. Scheduled items are added separately; if they are already reflected in your typical spending pattern, the estimate may count them twice. This is an estimate, not a guaranteed balance.</p></section><details className="insights-disclosure"><summary>Planned cash flow</summary><section className="monthly-panel"><h2>Add a planned item</h2><p>Add known future income or expenses to the forecast without creating a transaction.</p><form className="phase8-form" onSubmit={addCashflowPlan}><label>Description<input required maxLength="90" value={planForm.title} onChange={e=>setPlanForm({...planForm,title:e.target.value})}/></label><label>Date<input type="date" required value={planForm.date} onChange={e=>setPlanForm({...planForm,date:e.target.value})}/></label><label>Type<select value={planForm.type} onChange={e=>setPlanForm({...planForm,type:e.target.value})}><option value="expense">Expense</option><option value="income">Income</option></select></label><label>Amount<input required type="number" min="0.01" step="0.01" value={planForm.amount} onChange={e=>setPlanForm({...planForm,amount:e.target.value})}/></label><button className="primary" type="submit">Add to plan</button></form>{(data.plannedCashflow||[]).filter(item=>item.date>=today()).sort((a,b)=>a.date.localeCompare(b.date)).map(item=><div className="history-snapshot-row" key={item.id}><span>{item.date} · {item.title}<small>{item.type}</small></span><strong>{item.type==="expense"?"−":"+"}{money(item.amount,data.currency)}</strong><button type="button" className="delete-btn" aria-label={"Remove planned item "+item.title} onClick={()=>deleteCashflowPlan(item.id)}><Trash2 size={14}/></button></div>)}</section></details><section className="monthly-panel forecast-panel"><div className="section-head"><div><h2>30-day cash-flow forecast</h2><p>Estimate from scheduled items and active subscriptions through {new Date(forecastEnd+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric"})}.</p></div><strong className={forecastNet>=0?"trend-up":"trend-down"}>{forecastNet>=0?"+":"−"}{money(Math.abs(forecastNet),data.currency)}</strong></div><div className="forecast-stats"><div><span>Expected income</span><strong className="trend-up">+{money(forecastIncome,data.currency)}</strong></div><div><span>Expected payments</span><strong className="trend-down">−{money(forecastExpenses,data.currency)}</strong></div><div><span>Estimated balance</span><strong>{money(forecastBalance,data.currency)}</strong></div></div><p className="forecast-note">Includes future-dated recorded transactions, unmatched schedule occurrences and planned items. Matching future transactions suppress duplicate schedule entries. Uncheck an item to exclude it from this projection; this does not delete the underlying record.</p><div className="forecast-included-list"><strong>Projection items ({forecastItemsAll.length})</strong>{forecastItemsAll.length?forecastItemsAll.map(item=><label key={item.forecastKey}><input type="checkbox" checked={!forecastExclusions.has(item.forecastKey)} onChange={()=>toggleForecastExclusion(item.forecastKey)}/><span>{item.forecastDate} · {item.title}<small>{item.source==="recorded-future"?"Recorded future transaction":item.source==="planned"?"Planned cash flow":item.source==="subscription"?"Subscription":"Recurring schedule"}</small></span><strong className={item.type==="income"?"trend-up":"trend-down"}>{item.type==="income"?"+":"−"}{money(item.amount,data.currency)}</strong></label>):<p className="chart-empty">No future items in this period.</p>}</div></section><section className="monthly-panel upcoming-summary"><div className="section-head"><div><h2>Next 7 days</h2><p>Recurring schedules and active subscriptions</p></div><strong>{money(upcomingTotal,data.currency)}</strong></div><div className="upcoming-stats"><div><strong>{overdueSchedules.length}</strong><span>Overdue</span></div><div><strong>{dueSoonSchedules.length}</strong><span>Due in 7 days</span></div><div><strong>{upcomingSchedules.length}</strong><span>Upcoming items</span></div></div></section><section className="monthly-panel"><div className="section-head"><div><h2>Upcoming items</h2><p>Review each item, then record it when it actually happens.</p></div></div>{upcomingSchedules.length?upcomingSchedules.map(item=><div className="goal-card upcoming-item" key={item.source+item.id}><div className="goal-card-head"><div><h3>{item.title}</h3><span>{item.source==="subscription"?"Subscription":item.type==="expense"?"Payment":"Income"} · {item.category} · {item.account==="cash"?"Cash":"Card"}</span></div><strong className={item.type==="income"?"trend-up":"trend-down"}>{item.type==="income"?"+":"−"}{money(Number(item.amount),data.currency)}</strong></div><div className="upcoming-detail"><span className={item.days<0?"overdue":item.days===0?"due-today":""}>{item.days<0?Math.abs(item.days)+" days overdue":item.days===0?"Due today":item.days===1?"Due tomorrow":"Due "+new Date(item.nextDate+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric"})}</span><button type="button" className="secondary" onClick={()=>item.source==="subscription"?recordSubscriptionPayment(item.id):recordDue(item.id)}>{item.source==="subscription"?"Record payment":"Record due"}</button></div></div>):<div className="chart-empty">No upcoming items yet. Add a recurring schedule or subscription.</div>}</section></>}
    {tab==="Recurring"&&<RecurringScreen {...{ data, money, editRecurring, deleteRecurring, recordDue, createRecurring, recurringForm, setRecurringForm, categoryOptions }} />}
    {tab==="Subscriptions"&&<SubscriptionsScreen {...{ data, money, subscriptionMonthlyTotal, editSubscription, toggleSubscription, recordSubscriptionPayment, deleteSubscription, addSubscription, subscriptionForm, setSubscriptionForm, categoryOptions }} />}
    {tab==="Insights"&&<InsightsScreen {...{money,data,monthIncome,monthExpenses,netWorthTotal,netWorthAssets,netWorthDebts,cardBalance,cashBalance,peopleOwedToMe,peopleIOwe,netWorthChange,netWorthLatest,netWorthPrevious,netWorthSnapshotNote,setNetWorthSnapshotNote,captureNetWorthSnapshot,reconciliationForm,setReconciliationForm,addReconciliation,netWorthHistory,netWorthScale,updateNetWorthItem,editNetWorthItem,deleteNetWorthItem,addNetWorthItem,netWorthForm,setNetWorthForm,peopleOpen,peopleOverdue,editPeopleBalance,updatePeopleRemaining,settlePeopleBalance,deletePeopleBalance,addPeopleBalance,peopleForm,setPeopleForm,categoryCompareMode,setCategoryCompareMode,categoryComparison,recapYear,setRecapYear,yearlyRecap,exportMonthlyReport,reportMonth,setReportMonth,reportFrom,setReportFrom,reportTo,setReportTo,reportType,setReportType,reportCategory,setReportCategory,reportIncome,reportExpenses,reportBalanceAsOf,reportEntries,reportTransfers,reportCategories,previousMonthKey,previousIncome,previousExpenses,expenseByCategory,maxCategorySpend,monthlyTrend,smartInsights,totalBudget,budgetedCategorySpent,savingsProgressPercent,savingsCurrentTotal,savingsTargetTotal,upcomingObligations30,budgetVsActualMonths,budgetHistoryRows,today,setNotice}} />}<TransactionsScreen {...{dashboardOrder,tab,dashboardWidgets,filtered,grouped,search,setSearch,filter,setFilter,showAdvancedFilters,setShowAdvancedFilters,dateFrom,setDateFrom,dateTo,setDateTo,accountFilter,setAccountFilter,categoryFilter,setCategoryFilter,tagFilter,setTagFilter,minAmount,setMinAmount,maxAmount,setMaxAmount,categoriesInData,tagsInData,savedFilterName,setSavedFilterName,saveCurrentFilter,applySavedFilter,data,exportFilteredCSV,visibleEntries,selectedEntryIds,setSelectedEntryIds,selectionSummary,bulkSetCategory,bulkDeleteSelected,toggleEntrySelection,money,edit,remove,transactionPageCount,transactionPageSize,transactionPage,setTransactionPage,setTab,setShowForm}} />
    </>}
    <footer>Ledger <span>·</span> A little more clarity, every day.</footer></div></main>
    {importPreview&&<div className="modal-backdrop" onMouseDown={event=>event.target===event.currentTarget&&setImportPreview(null)}><section className="modal import-preview-modal" role="dialog" aria-modal="true" aria-labelledby="import-preview-title"><div className="modal-head"><div><div className="eyebrow">SPREADSHEET IMPORT</div><h2 id="import-preview-title">Preview and map columns</h2></div><button type="button" className="icon-btn" aria-label="Close import preview" onClick={()=>setImportPreview(null)}><X size={19}/></button></div><p className="import-help">File: {importPreview.file.name}. Detected import type: <strong>{importPreview.kind==="transactions"?"Transactions":"Balance history"}</strong> · {importPreview.rowCount??importPreview.sampleRows?.length??0} data rows. Required columns are mapped below; optional fields can be left unmapped. Existing records are retained and matching transaction rows are deduplicated.</p>{importPreview.kind==="balances"&&<p className="import-help">Balance-history policy: rows are sorted by date; if several rows share a date, the last non-empty row in original sheet order is treated as that date’s closing balance.</p>}<div className="import-column-mapping">{(importPreview.kind==="transactions"?["date","type","description","category","amount","account","from account","to account"]:["date","card","cash"]).map(field=><label key={field}>{field==="description"?"Description":field==="date"?"Date":field==="type"?"Transaction type":field==="amount"?"Amount":field==="account"?"Account":field==="from account"?"From account":field==="to account"?"To account":field==="card"?"Card balance":"Cash balance"}<select value={importPreview.mapping[field]??-1} onChange={event=>setImportPreview(current=>{const mapping={...current.mapping,[field]:Number(event.target.value)};return {...current,mapping,counts:spreadsheetPreviewCounts(current.rows||[],mapping,current.kind,data.entries)};})}><option value={-1}>Not mapped</option>{importPreview.headers.map((header,index)=><option key={index} value={index}>{String.fromCharCode(65+index)} · {header||"Unnamed column"}</option>)}</select></label>)}</div><div className="import-preview-counts" aria-live="polite"><strong>Import check</strong><span>Valid rows: {importPreview.counts?.valid??0}</span><span>Rejected rows: {importPreview.counts?.rejected??0}</span><span>Duplicates: {importPreview.counts?.duplicates??0}</span></div><div className="import-preview-sample"><strong>Sample data (first 3 rows)</strong><div className="import-preview-table" role="region" aria-label="Spreadsheet preview table. Scroll horizontally to view all columns." tabIndex={0}><table><thead><tr>{importPreview.headers.map((header,index)=><th key={index}>{String.fromCharCode(65+index)} · {header||"—"}</th>)}</tr></thead><tbody>{(importPreview.sampleRows||[]).map((row,index)=><tr key={index}>{importPreview.headers.map((header,column)=><td key={column}>{String(row?.[column]??"—")}</td>)}</tr>)}</tbody></table></div></div><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setImportPreview(null)}>Cancel</button><button type="button" className="primary" onClick={applyImportPreview}>Continue to import</button></div></section></div>}
    {backupPreview&&<div className="modal-backdrop" onMouseDown={event=>event.target===event.currentTarget&&setBackupPreview(null)}><section className="modal delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="backup-restore-preview-title"><div className="modal-head"><div><div className="eyebrow">RESTORE PREVIEW · LOCAL BACKUP</div><h2 id="backup-restore-preview-title">Review data to restore</h2></div><button type="button" className="icon-btn" aria-label="Close restore preview" onClick={()=>setBackupPreview(null)}><X size={19}/></button></div><p className="delete-confirm-copy">Backup created {backupLabel(backupPreview.createdAt)}. Restoring replaces the current Ledger data with this snapshot.</p><div className="backup-preview-summary"><p><strong>Backup:</strong> {backupPreview.data?.entries?.length||0} transactions, {(backupPreview.data?.goals||[]).length} goals, {(backupPreview.data?.subscriptions||[]).length} subscriptions.</p><p><strong>Current:</strong> {data.entries.length} transactions, {(data.goals||[]).length} goals, {(data.subscriptions||[]).length} subscriptions.</p></div><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>setBackupPreview(null)}>Cancel</button><button type="button" className="danger" onClick={confirmRestoreAutoBackup}>Restore this backup</button></div></section></div>}
    {pendingDelete&&<div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setPendingDelete(null)}><section className="modal delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title"><div className="modal-head"><div><div className="eyebrow">PLEASE CONFIRM</div><h2 id="delete-confirm-title">Delete transaction?</h2></div><button type="button" className="icon-btn" aria-label="Cancel deletion" onClick={()=>setPendingDelete(null)}><X size={19}/></button></div><p className="delete-confirm-copy">Are you sure you want to delete <strong>{pendingDelete.title}</strong> for <strong>{money(pendingDelete.amount,data.currency)}</strong>? This action cannot be undone.</p><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>setPendingDelete(null)}>Keep transaction</button><button type="button" className="danger" onClick={confirmRemove}><Trash2 size={16}/> Delete transaction</button></div></section></div>}\n    {bulkCategoryPreview&&<div className="modal-backdrop" onMouseDown={event=>event.target===event.currentTarget&&setBulkCategoryPreview(null)}><section className="modal delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-category-title"><div className="modal-head"><div><div className="eyebrow">BULK EDIT PREVIEW</div><h2 id="bulk-category-title">Apply category change?</h2></div><button type="button" className="icon-btn" aria-label="Cancel category change" onClick={()=>setBulkCategoryPreview(null)}><X size={19}/></button></div><p className="delete-confirm-copy">This will update <strong>{bulkCategoryPreview.ids.length} transactions</strong> to the exact category <strong>{bulkCategoryPreview.category}</strong>.</p><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>setBulkCategoryPreview(null)}>Cancel</button><button type="button" className="primary" onClick={confirmBulkSetCategory}>Apply category</button></div></section></div>}
    {bulkDeleteConfirm&&<div className="modal-backdrop" onMouseDown={event=>event.target===event.currentTarget&&setBulkDeleteConfirm(null)}><section className="modal delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-delete-title"><div className="modal-head"><div><div className="eyebrow">PLEASE CONFIRM</div><h2 id="bulk-delete-title">Delete selected transactions?</h2></div><button type="button" className="icon-btn" aria-label="Cancel bulk deletion" onClick={()=>setBulkDeleteConfirm(null)}><X size={19}/></button></div><p className="delete-confirm-copy">You selected <strong>{bulkDeleteConfirm.ids.length} transactions</strong>. <strong>{bulkDeleteConfirm.hiddenCount} are hidden</strong> by the current filters.</p><p className="budget-hint">A restore point is created automatically before saving. You can also undo this deletion from the notification.</p><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>setBulkDeleteConfirm(null)}>Cancel</button><button type="button" className="secondary" disabled={bulkDeleteConfirm.hiddenCount===0} onClick={()=>confirmBulkDelete(true)}>Delete visible only ({bulkDeleteConfirm.ids.length-bulkDeleteConfirm.hiddenCount})</button><button type="button" className="danger" onClick={()=>confirmBulkDelete(false)}>Delete all selected ({bulkDeleteConfirm.ids.length})</button></div></section></div>}
    {confirmDialog&&<div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&(setConfirmDialog(null),setConfirmPhrase(""))}><section className="modal delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="sensitive-confirm-title"><div className="modal-head"><div><div className="eyebrow">PLEASE CONFIRM</div><h2 id="sensitive-confirm-title">{confirmDialog.type==="goal"?"Delete savings goal?":confirmDialog.type==="pot"?"Delete savings pot?":"Clear all transactions?"}</h2></div><button type="button" className="icon-btn" aria-label="Cancel" onClick={()=>{setConfirmDialog(null);setConfirmPhrase("");}}><X size={19}/></button></div>{confirmDialog.type==="goal"?<><p className="delete-confirm-copy">Delete <strong>{confirmDialog.name}</strong>? Its saved progress and activity history will also be removed. This cannot be undone.</p><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>setConfirmDialog(null)}>Keep goal</button><button type="button" className="danger" onClick={confirmSensitiveAction}><Trash2 size={16}/> Delete goal</button></div></>:confirmDialog.type==="pot"?<><p className="delete-confirm-copy">Delete savings pot <strong>{confirmDialog.name}</strong>? Its balance and activity history will also be removed. Your transactions will not be affected.</p><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>setConfirmDialog(null)}>Keep pot</button><button type="button" className="danger" onClick={confirmSensitiveAction}><Trash2 size={16}/> Delete pot</button></div></>:<><p className="delete-confirm-copy">This will permanently remove <strong>all {data.entries.length} transactions</strong> from this device. Your savings goals and budgets will remain. Export a backup first if you may need these records later.</p><label className="confirm-phrase-label">Type <strong>DELETE</strong> to confirm<input autoComplete="off" autoCapitalize="characters" spellCheck="false" value={confirmPhrase} onChange={e=>setConfirmPhrase(e.target.value)} placeholder="Type DELETE"/></label><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>{setConfirmDialog(null);setConfirmPhrase("");}}>Cancel</button><button type="button" className="danger" disabled={confirmPhrase!=="DELETE"} onClick={confirmSensitiveAction}><Trash2 size={16}/> Clear all transactions</button></div></>}</section></div>}\n    <ActionConfirmationDialog actionConfirm={actionConfirm} setActionConfirm={setActionConfirm} />
    {editModal&&<div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setEditModal(null)}><form className="modal edit-entity-modal" role="dialog" aria-modal="true" aria-labelledby="edit-entity-title" onSubmit={submitEditModal}><div className="modal-head"><div><div className="eyebrow">EDIT DETAILS</div><h2 id="edit-entity-title">{editModal.title}</h2></div><button type="button" className="icon-btn" aria-label="Close editor" onClick={()=>setEditModal(null)}><X size={19}/></button></div>{editModal.fields.map(field=><label key={field.key}>{field.label}{field.type==="select"?<select value={editModal.values[field.key]} required={field.required} onChange={e=>updateEditValue(field.key,e.target.value)}>{field.options.map(option=>{const value=typeof option==="string"?option:option.value,label=typeof option==="string"?option:option.label;return <option key={value} value={value}>{label}</option>;})}</select>:field.type==="textarea"?<textarea rows="3" value={editModal.values[field.key]} required={field.required} onChange={e=>updateEditValue(field.key,e.target.value)}/>:<input type={field.type||"text"} value={editModal.values[field.key]} required={field.required} min={field.min} step={field.step} onChange={e=>updateEditValue(field.key,e.target.value)}/>}</label>)}<div className="edit-modal-actions"><button type="button" className="secondary" onClick={()=>setEditModal(null)}>Cancel</button><button type="submit" className="primary">Save changes</button></div></form></div>}
    <TransactionDialog
      showForm={showForm} setShowForm={setShowForm} editingId={editingId}
      setEditingId={setEditingId} form={form} setForm={setForm} data={data}
      categoryOptions={categoryOptions} expenseCategories={expenseCategories}
      incomeCategories={incomeCategories} today={today} add={add}
      templateName={templateName} setTemplateName={setTemplateName}
      save={save} setNotice={setNotice}
    />
    {notice&&<div className={"toast "+(/failed|error|could not|unavailable|invalid/i.test(notice)?"toast-error":"")} role={/failed|error|could not|unavailable|invalid/i.test(notice)?"alert":"status"} aria-live={/failed|error|could not|unavailable|invalid/i.test(notice)?"assertive":"polite"}>{/failed|error|could not|unavailable|invalid/i.test(notice)?<AlertCircle size={16}/>:<Check size={16}/>}{notice}{deletedEntry&&<button type="button" className="toast-undo" onClick={undoDelete}><RotateCcw size={14}/> Undo</button>}</div>}
    <nav className="mobile-nav" aria-label="Main navigation">{[["Overview",LayoutDashboard],["Transactions",List],["Calendar",CalendarDays],["Insights",BarChart3],["Goals",Target]].map(([name,Icon])=><button type="button" key={name} className={tab===name?"active":""} aria-current={tab===name?"page":undefined} onClick={()=>{setTab(name);setMoreNavOpen(false);}}><Icon size={19}/><span>{name}</span></button>)}<button type="button" className={["Upcoming","Recurring","Subscriptions","Reminders","Planning","Settings"].includes(tab)||moreNavOpen?"active":""} aria-current={["Upcoming","Recurring","Subscriptions","Reminders","Planning","Settings"].includes(tab)?"page":undefined} aria-expanded={moreNavOpen} onClick={()=>setMoreNavOpen(v=>!v)}><ChevronDown size={19}/><span>More</span></button></nav>{moreNavOpen&&<><button type="button" className="mobile-more-backdrop" aria-label="Close more navigation" onClick={()=>setMoreNavOpen(false)}/><nav className="mobile-more-menu" aria-label="More navigation">{[["Upcoming",CalendarClock],["Recurring",Repeat],["Subscriptions",CreditCard],["Reminders",CalendarClock],["Planning",BarChart3],["Settings",Settings]].map(([name,Icon])=><button type="button" key={name} className={tab===name?"active":""} aria-current={tab===name?"page":undefined} onClick={()=>{setTab(name);setMoreNavOpen(false);}}><Icon size={18}/>{name}</button>)}</nav></> }
  </div>;
}