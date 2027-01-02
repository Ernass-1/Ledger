export const isActualRecordedEntry = (entry, asOfDate) => validISODate(entry?.date) && validISODate(asOfDate) && entry.date <= asOfDate;
export const isFutureDatedEntry = (entry, asOfDate) => validISODate(entry?.date) && validISODate(asOfDate) && entry.date > asOfDate;
export const validISODate = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
export const advanceCalendarDate = (date, frequency = "monthly", anchorDay) => {
  if (!validISODate(date)) return date;
  const [year, month, day] = date.split("-").map(Number);
  let next;
  if (frequency === "weekly" || frequency === "biweekly") {
    const value = new Date(Date.UTC(year, month - 1, day + (frequency === "weekly" ? 7 : 14)));
    next = [value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()];
  } else {
    const targetMonth = month - 1 + (frequency === "yearly" ? 12 : 1);
    const targetYear = year + Math.floor(targetMonth / 12);
    const normalizedMonth = ((targetMonth % 12) + 12) % 12;
    const desiredDay = Math.min(Number(anchorDay) || day, new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate());
    next = [targetYear, normalizedMonth + 1, desiredDay];
  }
  return next[0] + "-" + String(next[1]).padStart(2, "0") + "-" + String(next[2]).padStart(2, "0");
};
export const dueDatesThrough = (startDate, frequency, anchorDay, endDate, limit = 240) => {
  const dates = []; let next = startDate;
  while (validISODate(next) && next <= endDate && dates.length < limit) {
    dates.push(next); next = advanceCalendarDate(next, frequency, anchorDay);
  }
  return { dates, nextDate: next };
};
// One account rule for every balance, report and account filter.
// Explicit account metadata always wins; category/title inference is only for legacy rows.
export const classifyTransactionAccount = entry => {
  if (entry?.type === "transfer") return null;
  if (entry?.account === "card" || entry?.account === "cash") return entry.account;
  if (entry?.category === "Card") return "card";
  if (entry?.category === "Cash") return "cash";
  if (/opening card balance/i.test(entry?.title || "")) return "card";
  if (/opening cash balance/i.test(entry?.title || "")) return "cash";
  return null;
};

export const calculateFinancialSummary = (entries, asOfDate = null) => {
  const includedEntries = asOfDate && validISODate(asOfDate) ? (entries || []).filter(entry => validISODate(entry.date) && entry.date <= asOfDate) : (entries || []);
  const summary = { income: 0, expenses: 0, total: 0, cardBalance: 0, cashBalance: 0, transfers: 0 };
  for (const entry of includedEntries) {
    const amount = Number(entry.amount || 0);
    if (!Number.isFinite(amount)) continue;
    if (entry.type === "income") { summary.income += amount; summary.total += amount; }
    else if (entry.type === "expense") { summary.expenses += amount; summary.total -= amount; }
    else if (entry.type === "transfer") {
      summary.transfers += amount;
      if (entry.fromAccount === "card") summary.cardBalance -= amount;
      else if (entry.toAccount === "card") summary.cardBalance += amount;
      if (entry.fromAccount === "cash") summary.cashBalance -= amount;
      else if (entry.toAccount === "cash") summary.cashBalance += amount;
      continue;
    }
    const sign = entry.type === "income" ? 1 : entry.type === "expense" ? -1 : 0;
    const account = classifyTransactionAccount(entry);
    if (account === "card") summary.cardBalance += sign * amount;
    if (account === "cash") summary.cashBalance += sign * amount;
  }
  return summary;
};

export const calculateBalanceAsOf = (entries, date) => {
  if (!validISODate(date)) throw new TypeError("A valid YYYY-MM-DD date is required");
  return calculateFinancialSummary(entries, date).total;
};

export const isForecastOccurrenceRecorded = (entries, source, id, date) => {
  if (!id || !date) return false;
  const field = source === "subscription" ? "subscriptionId" : source === "recurring" ? "recurringId" : null;
  if (!field) return false;
  return (entries || []).some(entry => entry?.[field] === id && entry?.scheduledDate === date && entry?.date === date);
};

export const upsertNetWorthSnapshot = (snapshots, snapshot) => {
  const rows = [...(snapshots || [])];
  const index = rows.findIndex(item => item?.date === snapshot?.date);
  if (index >= 0 && rows[index]?.manual === true) return rows;
  if (index >= 0) rows[index] = snapshot;
  else rows.push(snapshot);
  return rows;
};

export const isRecurringOccurrenceRecorded = (entries, schedule, date, recurringId) => {
  const amount = Math.round(Number(schedule.amount) * 100);
  const title = String(schedule.title || "").trim().toLowerCase();
  const category = String(schedule.category || "").trim().toLowerCase();
  const account = schedule.account || "card";
  const note = String(schedule.note || "Recurring transaction").trim();
  return (entries || []).some(entry => {
    if (entry.date !== date || entry.type !== (schedule.type || "expense") ||
        Math.round(Number(entry.amount) * 100) !== amount) return false;
    if (entry.recurringId === recurringId && entry.scheduledDate === date) return true;
    if (entry.recurringId || entry.subscriptionId) return false;
    return String(entry.title || "").trim().toLowerCase() === title &&
      String(entry.category || "").trim().toLowerCase() === category &&
      (entry.account || "card") === account &&
      String(entry.note || "").trim() === note;
  });
};

export const calculateNetWorth = ({ cardBalance = 0, cashBalance = 0, assets = [], liabilities = [], peopleBalances = [] }) => {
  const assetTotal = assets.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const liabilityTotal = liabilities.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const open = peopleBalances.filter(item => item.status !== "settled" && Number(item.remaining ?? item.amount) > 0);
  const owedToYou = open.filter(item => item.direction === "owed").reduce((sum, item) => sum + Number(item.remaining ?? item.amount), 0);
  const youOwe = open.filter(item => item.direction === "owe").reduce((sum, item) => sum + Number(item.remaining ?? item.amount), 0);
  return cardBalance + cashBalance + assetTotal + owedToYou - liabilityTotal - youOwe;
};

const isRecord = value => !!value && typeof value === "object" && !Array.isArray(value);
const finiteAmount = (value, { min = 0, allowEmpty = false } = {}) => (allowEmpty && (value === undefined || value === null || value === "")) || (Number.isFinite(Number(value)) && Number(value) >= min);
const optionalDate = value => value === undefined || value === null || value === "" || validISODate(value);
const validHistory = history => history === undefined || (Array.isArray(history) && history.every(item => isRecord(item) && ["add", "withdraw"].includes(item.type) && finiteAmount(item.amount, { min: 0.000001 }) && validISODate(item.date)));
const validNamedAmount = (item, { target = false, current = false } = {}) => typeof item.name === "string" && item.name.trim().length > 0 && item.name.length <= 160 && finiteAmount(item.amount) && (!target || finiteAmount(item.target, { min: 0.000001 })) && (!current || finiteAmount(item.current));
const validSchedule = (item, kind) => {
  const name = kind === "subscription" ? item.name : item.title;
  return typeof name === "string" && name.trim().length > 0 && name.length <= 160 &&
    finiteAmount(item.amount, { min: 0.000001 }) &&
    ["weekly", "biweekly", "monthly", "yearly"].includes(item.frequency) &&
    validISODate(item.nextDate) &&
    (item.type === undefined || ["income", "expense"].includes(item.type)) &&
    (item.category === undefined || typeof item.category === "string") &&
    (item.account === undefined || ["card", "cash"].includes(item.account)) &&
    (item.note === undefined || typeof item.note === "string") &&
    (item.active === undefined || typeof item.active === "boolean") &&
    (item.billingDay === undefined || (Number.isInteger(Number(item.billingDay)) && Number(item.billingDay) >= 1 && Number(item.billingDay) <= 31));
};
export const validateLedgerBackup = value => {
  if (!isRecord(value) || !Array.isArray(value.entries)) return { valid: false, error: "Expected a Ledger backup containing a transactions array" };
  if (value.entries.length > 100000) return { valid: false, error: "Backup contains too many transactions (maximum 100,000)" };
  const validTransaction = entry => isRecord(entry) && validISODate(entry.date) &&
    ["income", "expense", "transfer"].includes(entry.type) && finiteAmount(entry.amount, { min: 0.000001 }) &&
    (entry.id === undefined || typeof entry.id === "string") &&
    (entry.title === undefined || (typeof entry.title === "string" && entry.title.length <= 500)) &&
    (entry.category === undefined || (typeof entry.category === "string" && entry.category.length <= 160)) &&
    (entry.note === undefined || (typeof entry.note === "string" && entry.note.length <= 4000)) &&
    (entry.tags === undefined || (Array.isArray(entry.tags) && entry.tags.length <= 10 && entry.tags.every(tag => typeof tag === "string" && tag.length <= 24))) &&
    (entry.account === undefined || ["card", "cash"].includes(entry.account)) &&
    (entry.type !== "transfer" || (["card", "cash"].includes(entry.fromAccount) && ["card", "cash"].includes(entry.toAccount) && entry.fromAccount !== entry.toAccount));
  if (!value.entries.every(validTransaction)) return { valid: false, error: "One or more transactions have an invalid date, type, amount, account or field" };
  const checks = {
    goals: item => typeof item.name === "string" && item.name.trim().length > 0 && item.name.length <= 160 && finiteAmount(item.target, { min: 0.000001 }) && finiteAmount(item.current) && optionalDate(item.deadline) && finiteAmount(item.plannedMonthly, { allowEmpty: true }) && validHistory(item.history),
    pots: item => typeof item.name === "string" && item.name.trim().length > 0 && item.name.length <= 160 && finiteAmount(item.target, { min: 0.000001 }) && finiteAmount(item.balance, { allowEmpty: true }) && validHistory(item.history),
    recurring: item => validSchedule(item, "recurring"),
    subscriptions: item => validSchedule(item, "subscription"),
    assets: item => validNamedAmount(item) && optionalDate(item.valuationDate) && (item.note === undefined || typeof item.note === "string") && (item.estimated === undefined || typeof item.estimated === "boolean"),
    liabilities: item => validNamedAmount(item) && optionalDate(item.valuationDate) && (item.note === undefined || typeof item.note === "string") && (item.estimated === undefined || typeof item.estimated === "boolean"),
    peopleBalances: item => typeof item.person === "string" && item.person.trim().length > 0 && item.person.length <= 160 &&
      finiteAmount(item.amount, { min: 0.000001 }) && finiteAmount(item.remaining, { allowEmpty: true }) &&
      ["owed", "owe"].includes(item.direction) && (item.status === undefined || ["open", "settled"].includes(item.status)) &&
      optionalDate(item.dueDate) && (item.note === undefined || typeof item.note === "string") && (item.linkedTransactionId === undefined || typeof item.linkedTransactionId === "string") && (item.history === undefined || (Array.isArray(item.history) && item.history.length <= 10000 && item.history.every(event => isRecord(event) && validISODate(event.date) && ["repayment","adjustment"].includes(event.type) && finiteAmount(event.amount, { min: 0.000001 }) && finiteAmount(event.remainingAfter)))),
    budgetSnapshots: item => typeof item.month === "string" && /^\d{4}-\d{2}$/.test(item.month) && Number(item.month.slice(5, 7)) >= 1 && Number(item.month.slice(5, 7)) <= 12 && isRecord(item.budgets) && Object.values(item.budgets).every(amount => finiteAmount(amount)),
    netWorthSnapshots: item => validISODate(item.date) && Number.isFinite(Number(item.value)),
    reminders: item => typeof item.title === "string" && item.title.trim().length > 0 && validISODate(item.date) && (item.amount === null || item.amount === undefined || finiteAmount(item.amount, { min: 0.000001 })) && (item.done === undefined || typeof item.done === "boolean") && (item.note === undefined || typeof item.note === "string"),
    plannedCashflow: item => typeof item.title === "string" && item.title.trim().length > 0 && validISODate(item.date) && ["income", "expense"].includes(item.type) && finiteAmount(item.amount, { min: 0.000001 }),
    cashflowScenarios: item => typeof item.name === "string" && item.name.trim().length > 0 && item.name.length <= 70 && (item.note === undefined || (typeof item.note === "string" && item.note.length <= 500)) && (item.archived === undefined || typeof item.archived === "boolean") && (item.createdAt === undefined || typeof item.createdAt === "string") && (item.updatedAt === undefined || typeof item.updatedAt === "string") && (item.items === undefined || (Array.isArray(item.items) && item.items.length <= 5000 && item.items.every(row => isRecord(row) && typeof row.title === "string" && row.title.trim().length > 0 && row.title.length <= 90 && validISODate(row.date) && ["income", "expense"].includes(row.type) && finiteAmount(row.amount, { min: 0.000001 }) && (row.category === undefined || typeof row.category === "string") && (row.note === undefined || typeof row.note === "string")))),
    reconciliations: item => validISODate(item.date) && ["card","cash"].includes(item.account) && Number.isFinite(Number(item.actual)) && Number.isFinite(Number(item.ledger)) && Number.isFinite(Number(item.difference)) && (item.note === undefined || typeof item.note === "string"),
    budgetTemplates: item => typeof item.name === "string" && item.name.trim().length > 0 && item.name.length <= 100 && isRecord(item.budgets) && Object.values(item.budgets).every(amount => finiteAmount(amount)),
    templates: item => (item.id === undefined || typeof item.id === "string") &&
      (item.name === undefined || typeof item.name === "string") && (item.title === undefined || typeof item.title === "string") &&
      (item.amount === undefined || finiteAmount(item.amount, { min: 0.000001 })) &&
      (item.type === undefined || ["income", "expense", "transfer"].includes(item.type))
  };
  const idRequiredFields = new Set(["goals","pots","recurring","subscriptions","assets","liabilities","peopleBalances","reminders","plannedCashflow","cashflowScenarios","reconciliations","budgetTemplates","templates"]);
  for (const [field, check] of Object.entries(checks)) {
    if (value[field] !== undefined && (!Array.isArray(value[field]) || value[field].length > 50000 || !value[field].every(item => isRecord(item) && (!idRequiredFields.has(field) || (typeof item.id === "string" && item.id.trim().length > 0 && item.id.length <= 160)) && check(item)))) {
      return { valid: false, error: field + " contains an invalid record or unsupported value" };
    }
  }
  if (value.budgets !== undefined && (!isRecord(value.budgets) || Object.values(value.budgets).some(amount => amount !== "" && !finiteAmount(amount)))) return { valid: false, error: "Budget values must be non-negative numbers" };
  if (value.budgetOverrides !== undefined && (!isRecord(value.budgetOverrides) || Object.entries(value.budgetOverrides).some(([month, categories]) => !validBudgetMonth(month) || !isRecord(categories) || Object.values(categories).some(amount => !finiteAmount(amount, { min: 0.000001 }))))) return { valid: false, error: "Temporary budget overrides must use valid months and positive category limits" };
  if (value.forecastExclusions !== undefined && (!Array.isArray(value.forecastExclusions) || value.forecastExclusions.length > 10000 || !value.forecastExclusions.every(item => typeof item === "string" && item.length <= 300))) return { valid: false, error: "Forecast exclusions must be a list of item identifiers" };
  if (value.savedFilters !== undefined && (!Array.isArray(value.savedFilters) || value.savedFilters.length > 100 || !value.savedFilters.every(item => isRecord(item) && typeof item.name === "string" && item.name.length <= 100 && isRecord(item.filters)))) return { valid: false, error: "Saved filters contain an invalid record" };
  if (value.budgetWarningsEnabled !== undefined && typeof value.budgetWarningsEnabled !== "boolean") return { valid: false, error: "Budget warning preference must be boolean" };
  if (value.budgetRollover !== undefined && (!isRecord(value.budgetRollover) || Object.values(value.budgetRollover).some(enabled => typeof enabled !== "boolean"))) return { valid: false, error: "Budget rollover settings must contain boolean values" };
  if (value.categories !== undefined && (!isRecord(value.categories) || ["income", "expense"].some(type => value.categories[type] !== undefined && (!Array.isArray(value.categories[type]) || value.categories[type].length > 500 || !value.categories[type].every(item => typeof item === "string" && item.trim().length > 0 && item.length <= 80))))) return { valid: false, error: "Category lists are malformed" };
  if (value.currency !== undefined && (typeof value.currency !== "string" || value.currency.length !== 3)) return { valid: false, error: "Currency code is malformed" };
  return { valid: true, error: "" };
};
const transactionFingerprint = entry => [entry.date, entry.type, String(entry.title || "").trim().toLowerCase(), Number(entry.amount).toFixed(2), String(entry.category || "").trim().toLowerCase(), String(entry.account || ""), String(entry.fromAccount || ""), String(entry.toAccount || ""), String(entry.note || "").trim()].join("|");
export const mergeImportedTransactions = (existing, incoming) => {
  const ids = new Set(existing.map(entry => entry.id).filter(Boolean));
  const legacyCounts = new Map();
  existing.forEach(entry => { const key = transactionFingerprint(entry); legacyCounts.set(key, (legacyCounts.get(key) || 0) + 1); });
  const seen = new Set(); let duplicates = 0;
  const entries = incoming.filter(entry => {
    if (entry.id) {
      if (ids.has(entry.id) || seen.has(entry.id)) { duplicates++; return false; }
      seen.add(entry.id); return true;
    }
    const key = transactionFingerprint(entry), count = legacyCounts.get(key) || 0;
    if (count > 0) { legacyCounts.set(key, count - 1); duplicates++; return false; }
    legacyCounts.set(key, 0); return true;
  });
  return { entries, duplicates };
};
export const mergeRecordsById = (current, incoming) => {
  const map = new Map((current || []).map(item => [item.id || JSON.stringify(item), item]));
  (incoming || []).forEach(item => map.set(item.id || JSON.stringify(item), item));
  return [...map.values()];
};


// Budget history policy: each month's snapshot reflects the latest budget configuration saved during that month.
export const upsertMonthlyBudgetSnapshot = (snapshots, month, budgets, capturedAt = new Date().toISOString()) => {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new TypeError("A valid YYYY-MM month is required");
  const rows = Array.isArray(snapshots) ? [...snapshots] : [];
  const index = rows.findIndex(item => item?.month === month);
  const snapshot = { ...(index >= 0 ? rows[index] : {}), month, budgets: { ...(budgets || {}) }, capturedAt, policy: "latest-saved-during-month" };
  if (index >= 0) rows[index] = snapshot; else rows.push(snapshot);
  return rows.sort((a,b) => String(a.month).localeCompare(String(b.month)));
};


// Merge imported snapshots by their natural period key, not by their full JSON content.
// The snapshot with the newest timestamp wins; on equal or missing timestamps, the incoming row wins.
export const mergeSnapshotsByPeriod = (existing, incoming, periodField, timestampField) => {
  const selected = new Map();
  const unkeyed = [];
  const add = (item, incomingRow) => {
    const period = item?.[periodField];
    if (typeof period !== "string" || !period) { unkeyed.push(item); return; }
    const previous = selected.get(period);
    const parsed = Date.parse(item?.[timestampField] || "");
    const timestamp = Number.isFinite(parsed) ? parsed : 0;
    if (!previous || timestamp >= previous.timestamp) selected.set(period, { item, timestamp, incomingRow });
  };
  (existing || []).forEach(item => add(item, false));
  (incoming || []).forEach(item => add(item, true));
  return [...selected.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([,value]) => value.item).concat(unkeyed);
};


// Conservative legacy subscription-payment matching: require the exact occurrence date and all identifying fields.
export const isSubscriptionOccurrenceRecorded = (entries, subscription, date, subscriptionId) => {
  const amount = Math.round(Number(subscription?.amount) * 100);
  const title = String(subscription?.name || "").trim().toLowerCase();
  const category = String(subscription?.category || "Subscriptions").trim().toLowerCase();
  const account = subscription?.account || "card";
  return (entries || []).some(entry => {
    if (entry?.date !== date || entry?.type !== "expense" || Math.round(Number(entry?.amount) * 100) !== amount) return false;
    if (entry.subscriptionId === subscriptionId && entry.scheduledDate === date) return true;
    if (entry.subscriptionId || entry.recurringId) return false;
    return String(entry.title || "").trim().toLowerCase() === title &&
      String(entry.category || "Subscriptions").trim().toLowerCase() === category &&
      (entry.account || "card") === account &&
      String(entry.note || "").trim().toLowerCase() === "subscription payment";
  });
};

export const getSelectionSummary = (selectedIds, visibleIds) => {
  const selected = [...new Set(selectedIds || [])];
  const visible = new Set(visibleIds || []);
  const visibleSelectedIds = selected.filter(id => visible.has(id));
  const hiddenSelectedIds = selected.filter(id => !visible.has(id));
  return { totalCount: selected.length, visibleCount: visibleSelectedIds.length, hiddenCount: hiddenSelectedIds.length, visibleSelectedIds, hiddenSelectedIds };
};

export const restrictSelectionToVisible = (selectedIds, visibleIds) => {
  const visible = new Set(visibleIds || []);
  return [...new Set(selectedIds || [])].filter(id => visible.has(id));
};


export const detectSpreadsheetImportKind = detected => {
  const hasAmount=Number.isInteger(detected?.amount)&&detected.amount>=0;
  const hasDescription=Number.isInteger(detected?.description)&&detected.description>=0;
  const hasType=Number.isInteger(detected?.type)&&detected.type>=0;
  const hasAccount=Number.isInteger(detected?.account)&&detected.account>=0;
  // A single generic column such as Amount or Description is not enough to
  // classify a sheet as transactions; balance-history sheets often contain one.
  return hasAmount&&(hasType||(hasDescription&&hasAccount))?"transactions":"balances";
};

export const getMissingTransactionMappings = mapping =>
  ["date", "type", "category", "description", "amount", "account"].filter(field => !Number.isInteger(mapping?.[field]) || mapping[field] < 0);


export const validBudgetMonth = month => {
  if (typeof month !== "string" || !/^\d{4}-\d{2}$/.test(month)) return false;
  const value = Number(month.slice(5, 7));
  return value >= 1 && value <= 12;
};

export const calculateBudgetAllowance = ({ baseBudget = 0, previousBudget = 0, previousSpent = 0, rolloverEnabled = false } = {}) => {
  const base = Math.max(0, Number(baseBudget) || 0);
  const previousLimit = Math.max(0, Number(previousBudget) || 0);
  const spent = Math.max(0, Number(previousSpent) || 0);
  const rollover = rolloverEnabled ? Math.max(0, previousLimit - spent) : 0;
  return { baseBudget: base, previousBudget: previousLimit, previousSpent: spent, rollover, budget: base + rollover };
};

export const mergeBudgetOverrides = (existing, incoming) => {
  const merged = { ...(existing || {}) };
  Object.entries(incoming || {}).forEach(([month, categories]) => {
    merged[month] = { ...(merged[month] || {}), ...(categories || {}) };
  });
  return merged;
};


export const advanceCalendarMonths = (date, months, anchorDay = Number(String(date).slice(8, 10))) => {
  if (!validISODate(date) || !Number.isInteger(months) || months < 0 || months > 120) return date;
  let result = date;
  for (let index = 0; index < months; index++) result = advanceCalendarDate(result, "monthly", anchorDay);
  return result;
};

export const summarizeScenarioAssumptions = (items, fromDate, toDate) => {
  const included = (items || []).filter(item => validISODate(item.date) && item.date >= fromDate && item.date <= toDate && ["income", "expense"].includes(item.type));
  const income = included.filter(item => item.type === "income").reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const expenses = included.filter(item => item.type === "expense").reduce((sum, item) => sum + Number(item.amount || 0), 0);
  return { items: included, income, expenses, net: income - expenses };
};

export const escapeSpreadsheetFormula = value => {
  const text = String(value ?? "");
  return /^[\s\u0000-\u001f]*[=+@-]/.test(text) ? "'" + text : text;
};
