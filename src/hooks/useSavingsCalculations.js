export default function useSavingsCalculations(data) {
  const activeGoals = (data.goals || []).filter(item => !item.archived);
  const savingsTargetTotal = activeGoals.reduce((sum, item) => sum + Number(item.target || 0), 0);
  const savingsCurrentTotal = activeGoals.reduce((sum, item) => sum + Number(item.current || 0), 0);
  const savingsRemainingTotal = Math.max(0, savingsTargetTotal - savingsCurrentTotal);
  return { activeGoals, savingsTargetTotal, savingsCurrentTotal, savingsRemainingTotal };
}
