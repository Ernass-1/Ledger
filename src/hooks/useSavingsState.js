import { useState } from "react";

export default function useSavingsState(today) {
  const [showArchivedSavings,setShowArchivedSavings] = useState(false);
  const [goalHistoryTooltip,setGoalHistoryTooltip] = useState(null);
  const [goalForm,setGoalForm] = useState({name:"",target:"",deadline:""});
  const [potForm,setPotForm] = useState({name:"",target:""});
  const [potAmounts,setPotAmounts] = useState({});
  const [contribution,setContribution] = useState({});
  const [goalPlanDraft,setGoalPlanDraft] = useState({});
  const [goalScenarioDraft,setGoalScenarioDraft] = useState({});
  return { showArchivedSavings, goalHistoryTooltip, goalForm, potForm, potAmounts, contribution, goalPlanDraft, goalScenarioDraft, setShowArchivedSavings, setGoalHistoryTooltip, setGoalForm, setPotForm, setPotAmounts, setContribution, setGoalPlanDraft, setGoalScenarioDraft };
}
