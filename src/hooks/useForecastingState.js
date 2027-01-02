import { useState } from "react";

export default function useForecastingState(today) {
  const [reminderForm,setReminderForm] = useState({title:"",date:today(),amount:"",note:""});
  const [planForm,setPlanForm] = useState({title:"",date:today(),type:"expense",amount:""});
  const [scenarioName,setScenarioName] = useState("");
  const [scenarioNote,setScenarioNote] = useState("");
  const [scenarioSelected,setScenarioSelected] = useState("");
  const [scenarioHorizon,setScenarioHorizon] = useState("6m");
  const [scenarioItemForm,setScenarioItemForm] = useState({title:"",date:today(),type:"expense",amount:"",category:"Other",note:""});
  return { reminderForm, planForm, scenarioName, scenarioNote, scenarioSelected, scenarioHorizon, scenarioItemForm, setReminderForm, setPlanForm, setScenarioName, setScenarioNote, setScenarioSelected, setScenarioHorizon, setScenarioItemForm };
}
