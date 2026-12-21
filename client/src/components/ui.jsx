import { createContext, useContext, useEffect, useState } from 'react';
import { Activity, Check, CircleAlert, CircleCheck, CircleHelp, LoaderCircle, X } from 'lucide-react';

const ToastContext = createContext(null);
let toastSequence = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const dismiss = (id) => setToasts((items) => items.filter((item) => item.id !== id));
  const notify = (message, tone = 'success') => {
    const id = ++toastSequence;
    setToasts((items) => [...items, { id, message, tone }].slice(-4));
    window.setTimeout(() => dismiss(id), 4200);
  };
  return <ToastContext.Provider value={notify}>{children}<div className="toast-region" aria-live="polite" aria-relevant="additions">
    {toasts.map((toast) => <div className={`toast toast-${toast.tone}`} key={toast.id} role="status"><span className="toast-icon">{toast.tone === 'error' ? <CircleAlert size={16} /> : <Check size={16} />}</span><span>{toast.message}</span><button className="icon-button" onClick={() => dismiss(toast.id)} aria-label="Dismiss notification"><X size={14} /></button></div>)}
  </div></ToastContext.Provider>;
}

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error('useToast must be used within ToastProvider.');
  return notify;
}

export function StatusBadge({ status = 'unknown' }) {
  const labels = { up: 'Operational', down: 'Down', degraded: 'Degraded', paused: 'Paused', unknown: 'Pending' };
  const icons = { up: CircleCheck, down: CircleAlert, degraded: Activity, paused: CircleHelp, unknown: Activity };
  const Icon = icons[status] || CircleHelp;
  return <span className={`status-badge status-${status}`}><Icon size={13} strokeWidth={2.2} />{labels[status] || status}</span>;
}

export function LoadingState({ label = 'Loading data…' }) {
  return <div className="skeleton-page" role="status" aria-label={label}>
    <span className="tw-sr-only">{label}</span>
    <div className="skeleton-heading"><i /><i /><i /></div>
    <div className="skeleton-metrics">{[0, 1, 2, 3].map((item) => <div className="skeleton-card" key={item}><i /><i /><i /></div>)}</div>
    <div className="skeleton-content"><div className="skeleton-card"><i /><i /><i /><i /><i /></div><div className="skeleton-card"><i /><i /><i /><i /></div></div>
  </div>;
}

export function EmptyState({ title, description, action }) {
  return <div className="empty-state"><div className="empty-mark"><Activity size={19} /></div><h3>{title}</h3><p>{description}</p>{action}</div>;
}

export function PageHeader({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="page-description">{description}</p>}</div>{action && <div className="page-heading-action">{action}</div>}</div>;
}

export function ConfirmDialog({ open, title, description, confirmLabel = 'Confirm', busy = false, destructive = false, onConfirm, onCancel }) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (event) => { if (event.key === 'Escape' && !busy) onCancel?.(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, busy, onCancel]);
  if (!open) return null;
  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel?.(); }}>
    <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description">
      <div className={`dialog-mark ${destructive ? 'tone-red' : 'tone-blue'}`}>{destructive ? <CircleAlert size={18} /> : <CircleHelp size={18} />}</div>
      <h2 id="confirm-title">{title}</h2><p id="confirm-description">{description}</p>
      <div className="form-actions"><button type="button" className="button button-subtle" onClick={onCancel} disabled={busy}>Cancel</button><button type="button" className={`button ${destructive ? 'button-danger' : 'button-primary'}`} onClick={onConfirm} disabled={busy}>{busy ? <LoaderCircle className="spin" size={14} /> : null}{busy ? 'Working…' : confirmLabel}</button></div>
    </section>
  </div>;
}
