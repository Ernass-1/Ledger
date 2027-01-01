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
export const calculateFinancialSummary = entries => {
  const summary = { income: 0, expenses: 0, total: 0, cardBalance: 0, cashBalance: 0, transfers: 0 };
  for (const entry of entries || []) {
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
    if (entry.account === "card" || entry.category === "Card" || /opening card balance/i.test(entry.title || "")) summary.cardBalance += sign * amount;
    if (entry.account === "cash" || entry.category === "Cash" || /opening cash balance/i.test(entry.title || "")) summary.cashBalance += sign * amount;
  }
  return summary;
};
export const calculateNetWorth = ({ cardBalance = 0, cashBalance = 0, assets = [], liabilities = [], peopleBalances = [] }) => {
  const assetTotal = assets.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const liabilityTotal = liabilities.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const open = peopleBalances.filter(item => item.status !== "settled" && Number(item.remaining ?? item.amount) > 0);
  const owedToYou = open.filter(item => item.direction === "owed").reduce((sum, item) => sum + Number(item.remaining ?? item.amount), 0);
  const youOwe = open.filter(item => item.direction === "owe").reduce((sum, item) => sum + Number(item.remaining ?? item.amount), 0);
  return cardBalance + cashBalance + assetTotal + owedToYou - liabilityTotal - youOwe;
};

export const validateLedgerBackup = value => {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.entries)) return { valid: false, error: "Expected a Ledger backup containing a transactions array" };
  const validTransaction = entry => entry && typeof entry === "object" && !Array.isArray(entry) && validISODate(entry.date) && ["income", "expense", "transfer"].includes(entry.type) && Number.isFinite(Number(entry.amount)) && Number(entry.amount) > 0 && (entry.title === undefined || typeof entry.title === "string") && (entry.category === undefined || typeof entry.category === "string") && (entry.note === undefined || typeof entry.note === "string") && (entry.tags === undefined || Array.isArray(entry.tags) && entry.tags.every(tag => typeof tag === "string"));
  if (!value.entries.every(validTransaction)) return { valid: false, error: "One or more transactions have an invalid date, type, amount or field" };
  for (const field of ["goals", "pots", "recurring", "assets", "liabilities", "peopleBalances", "subscriptions", "templates"]) {
    if (value[field] !== undefined && (!Array.isArray(value[field]) || !value[field].every(item => item && typeof item === "object" && !Array.isArray(item)))) return { valid: false, error: field + " must be a list of records" };
  }
  if (value.budgets !== undefined && (!value.budgets || typeof value.budgets !== "object" || Array.isArray(value.budgets) || Object.values(value.budgets).some(amount => amount !== "" && (!Number.isFinite(Number(amount)) || Number(amount) < 0)))) return { valid: false, error: "Budget values must be non-negative numbers" };
  if (value.categories !== undefined && (!value.categories || typeof value.categories !== "object" || Array.isArray(value.categories) || ["income", "expense"].some(type => value.categories[type] !== undefined && (!Array.isArray(value.categories[type]) || !value.categories[type].every(item => typeof item === "string"))))) return { valid: false, error: "Category lists are malformed" };
  return { valid: true, error: "" };
};
const transactionFingerprint = entry => [entry.date, entry.type, String(entry.title || "").trim().toLowerCase(), Number(entry.amount).toFixed(2), String(entry.category || "").trim().toLowerCase(), String(entry.account || ""), String(entry.fromAccount || ""), String(entry.toAccount || ""), String(entry.note || "").trim()].join("|");
export const mergeImportedTransactions = (existing, incoming) => {
  const ids = new Set(existing.map(entry => entry.id).filter(Boolean));
  const legacyCounts = new Map();
  existing.filter(entry => !entry.id).forEach(entry => { const key = transactionFingerprint(entry); legacyCounts.set(key, (legacyCounts.get(key) || 0) + 1); });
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
