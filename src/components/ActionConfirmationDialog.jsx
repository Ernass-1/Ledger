import { X } from "lucide-react";

export default function ActionConfirmationDialog({ actionConfirm, setActionConfirm }) {
  if (!actionConfirm) return null;
  return actionConfirm&&<div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setActionConfirm(null)}><section className="modal delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="action-confirm-title"><div className="modal-head"><div><div className="eyebrow">PLEASE CONFIRM</div><h2 id="action-confirm-title">Confirm action</h2></div><button type="button" className="icon-btn" aria-label="Cancel" onClick={()=>setActionConfirm(null)}><X size={19}/></button></div><p className="delete-confirm-copy">{actionConfirm.message}</p><div className="delete-confirm-actions"><button type="button" className="secondary" onClick={()=>setActionConfirm(null)}>Cancel</button><button type="button" className="primary" onClick={()=>{const action=actionConfirm.onConfirm;setActionConfirm(null);action();}}>{actionConfirm.confirmLabel}</button></div></section></div>;
}
