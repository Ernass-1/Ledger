import { useState } from "react";

export default function useSubscriptionState(today) {
  const [subscriptionForm,setSubscriptionForm] = useState({name:"",amount:"",frequency:"monthly",nextDate:today(),category:"Subscriptions",account:"card",note:""});
  const [recurringForm,setRecurringForm] = useState({title:"",amount:"",type:"expense",category:"Bills",account:"card",frequency:"monthly",nextDate:today(),note:""});
  return { subscriptionForm, recurringForm, setSubscriptionForm, setRecurringForm };
}
