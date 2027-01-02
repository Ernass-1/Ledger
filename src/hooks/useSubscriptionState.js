import { useMemo, useState } from "react";

export default function useSubscriptionState(today, data) {
  const [subscriptionForm,setSubscriptionForm] = useState({name:"",amount:"",frequency:"monthly",nextDate:today(),category:"Subscriptions",account:"card",note:""});
  const [recurringForm,setRecurringForm] = useState({title:"",amount:"",type:"expense",category:"Bills",account:"card",frequency:"monthly",nextDate:today(),note:""});
  const subscriptionMonthly = item => Number(item.amount||0)*(item.frequency==="weekly"?52/12:item.frequency==="biweekly"?26/12:item.frequency==="yearly"?1/12:1);
  const subscriptionMonthlyTotal = (data.subscriptions||[]).filter(item=>item.active!==false).reduce((sum,item)=>sum+subscriptionMonthly(item),0);
  return { subscriptionForm, recurringForm, subscriptionMonthly, subscriptionMonthlyTotal, setSubscriptionForm, setRecurringForm };
}
