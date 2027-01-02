import { calculateBudgetAllowance } from "../ledgerCore.js";

export default function useBudgetCalculations({ data, budgetCategories, effectiveBudgets, previousBudgetSnapshot, previousMonthEntries, monthEntries, monthExpenses, monthKey }) {
  const budgetRows = budgetCategories.filter(category => Number(effectiveBudgets?.[category]) > 0).map(category => {
    const previousSpent = previousMonthEntries.filter(entry => entry.type === "expense" && entry.category === category).reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const allowance = calculateBudgetAllowance({
      baseBudget: effectiveBudgets[category],
      previousBudget: previousBudgetSnapshot?.budgets?.[category] ?? data.budgets?.[category] ?? 0,
      previousSpent,
      rolloverEnabled: data.budgetRollover?.[category] === true
    });
    const spent = monthEntries.filter(entry => entry.type === "expense" && entry.category === category).reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    return { category, ...allowance, spent, temporary: Object.prototype.hasOwnProperty.call(data.budgetOverrides?.[monthKey] || {}, category) };
  }).sort((a, b) => (b.budget ? b.spent / b.budget : 0) - (a.budget ? a.spent / a.budget : 0));
  const totalBudget = budgetRows.reduce((sum, row) => sum + row.budget, 0);
  const budgetedCategorySpent = budgetRows.reduce((sum, row) => sum + row.spent, 0);
  const unbudgetedCategorySpent = Math.max(0, monthExpenses - budgetedCategorySpent);
  const totalBudgetSpent = budgetedCategorySpent;
  const remainingBudget = totalBudget - totalBudgetSpent;
  return { budgetRows, totalBudget, budgetedCategorySpent, unbudgetedCategorySpent, totalBudgetSpent, remainingBudget };
}
