export const validISODate = value => {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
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
