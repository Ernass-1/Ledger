import { useState } from "react";
import { advanceCalendarMonths } from "../ledgerCore.js";
export default function useBudgetState(today) {
  const [budgetOverrideForm,setBudgetOverrideForm] = useState({month:today().slice(0,7),category:"Food & drink",amount:""});
  const [budgetTemplateName,setBudgetTemplateName] = useState("");
  const [budgetTemplateSelected,setBudgetTemplateSelected] = useState("");
  const [budgetCopyTargetMonth,setBudgetCopyTargetMonth] = useState(advanceCalendarMonths(today(),1).slice(0,7));
  return { budgetOverrideForm, budgetTemplateName, budgetTemplateSelected, budgetCopyTargetMonth, setBudgetOverrideForm, setBudgetTemplateName, setBudgetTemplateSelected, setBudgetCopyTargetMonth };
}
