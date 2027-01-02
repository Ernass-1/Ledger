import React, { useState } from "react";
import { Wallet, ListChecks, Target, ArrowRight, X } from "lucide-react";
const steps=[
 {eyebrow:"WELCOME TO LEDGER",title:"A clearer picture of your money.",body:"Keep your transactions, budgets and savings in one calm, private workspace.",icon:Wallet,detail:"Your data stays on this device unless you choose to create a cloud backup."},
 {eyebrow:"START WITH THE BASICS",title:"Record money as it moves.",body:"Add income, expenses and transfers. Use categories and notes to make your activity easy to understand.",icon:ListChecks,detail:"You can import existing transaction history from Settings."},
 {eyebrow:"MAKE A PLAN",title:"Give your goals a place to grow.",body:"Set category budgets, create savings goals and review upcoming payments as you go.",icon:Target,detail:"You can change your settings and dashboard at any time."}
];
export default function Onboarding({onComplete}) {
 const [step,setStep]=useState(0);const item=steps[step];const Icon=item.icon;
 return <div className="onboarding-backdrop"><section className="onboarding-card" role="dialog" aria-modal="true" aria-labelledby="onboarding-title"><button type="button" className="onboarding-skip" onClick={onComplete} aria-label="Close introduction"><X size={19}/></button><div className="onboarding-brand"><span className="brand-mark">L</span><strong>ledger</strong></div><div className="onboarding-icon"><Icon size={25}/></div><span className="eyebrow">{item.eyebrow}</span><h2 id="onboarding-title">{item.title}</h2><p>{item.body}</p><div className="onboarding-detail">{item.detail}</div><div className="onboarding-progress" aria-label={"Step "+(step+1)+" of 3"}>{steps.map((s,index)=><i key={s.eyebrow} className={index<=step?"active":""}/>)}</div><div className="onboarding-actions"><button type="button" className="secondary" onClick={onComplete}>Skip</button><button type="button" className="primary" onClick={()=>step===steps.length-1?onComplete():setStep(value=>value+1)}>{step===steps.length-1?"Get started":"Continue"} <ArrowRight size={16}/></button></div></section></div>;
}
