import { useEffect, useState } from 'react';
import { ArrowLeft, Save, ShieldCheck, X } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { LoadingState, PageHeader } from '../components/ui.jsx';

const blank = { name: '', url: '', method: 'GET', intervalSeconds: '60', timeoutMs: '10000', latencyThresholdMs: '1000', degradedAfterChecks: '3' };
const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

export default function MonitorFormPage({ drawerMode = false }) {
  const { monitorId } = useParams();
  const editing = Boolean(monitorId);
  const navigate = useNavigate();
  const [form, setForm] = useState(blank);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!editing) return;
    api.get(`/monitors/${monitorId}`).then(({ monitor }) => setForm({
      name: monitor.name, url: monitor.url, method: monitor.method,
      intervalSeconds: String(monitor.intervalSeconds), timeoutMs: String(monitor.timeoutMs),
      latencyThresholdMs: String(monitor.latencyThresholdMs ?? 1000), degradedAfterChecks: String(monitor.degradedAfterChecks ?? 3),
    })).catch((reason) => setError(reason.message || 'Could not load monitor settings.')).finally(() => setLoading(false));
  }, [editing, monitorId]);

  const close = () => navigate(editing ? `/monitors/${monitorId}` : '/monitors');
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('');
    const body = {
      ...form,
      intervalSeconds: Number(form.intervalSeconds),
      timeoutMs: Number(form.timeoutMs),
      latencyThresholdMs: Number(form.latencyThresholdMs),
      degradedAfterChecks: Number(form.degradedAfterChecks),
    };
    try {
      const result = editing ? await api.patch(`/monitors/${monitorId}`, body) : await api.post('/monitors', body);
      navigate(`/monitors/${result.monitor.id}`, { replace: true });
    } catch (reason) { setError(reason.message || 'Could not save this monitor.'); }
    finally { setSaving(false); }
  };

  const formContent = <form className="panel form-panel drawer-form" onSubmit={submit}>
    <label className="field-label">Monitor name<input autoFocus required minLength={1} maxLength={120} placeholder="e.g. Payments API" value={form.name} onChange={set('name')} /></label>
    <label className="field-label">Endpoint URL<input type="url" required maxLength={2048} placeholder="https://api.example.com/health" value={form.url} onChange={set('url')} /><span className="field-help">Only public HTTP/HTTPS destinations are accepted; localhost and private network addresses are blocked.</span></label>
    <div className="form-grid"><label className="field-label">HTTP method<select value={form.method} onChange={set('method')}>{methods.map((method) => <option key={method}>{method}</option>)}</select></label><label className="field-label">Check interval<select value={form.intervalSeconds} onChange={set('intervalSeconds')}><option value="30">Every 30 seconds</option><option value="60">Every minute</option><option value="300">Every 5 minutes</option><option value="900">Every 15 minutes</option><option value="3600">Every hour</option></select></label></div>
    <label className="field-label">Timeout<select value={form.timeoutMs} onChange={set('timeoutMs')}><option value="3000">3 seconds</option><option value="5000">5 seconds</option><option value="10000">10 seconds</option><option value="20000">20 seconds</option><option value="30000">30 seconds</option></select></label>
    <div className="form-grid"><label className="field-label">Latency threshold<input type="number" required min="1" max="120000" step="1" value={form.latencyThresholdMs} onChange={set('latencyThresholdMs')} /><span className="field-help">Successful checks above this response time count as slow.</span></label><label className="field-label">Slow checks before degraded<input type="number" required min="1" max="20" step="1" value={form.degradedAfterChecks} onChange={set('degradedAfterChecks')} /><span className="field-help">Consecutive slow checks required to mark this monitor degraded.</span></label></div>
    <div className="security-note"><ShieldCheck size={15} /><span>Requests are sent by the backend. Monitor credentials and custom headers are not forwarded.</span></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    <div className="form-actions"><button type="button" className="button button-subtle" onClick={close} disabled={saving}>Cancel</button><button className="button button-primary" disabled={saving} type="submit"><Save size={15} />{saving ? 'Saving…' : editing ? 'Save changes' : 'Create monitor'}</button></div>
  </form>;

  if (loading) return drawerMode ? <div className="drawer-backdrop"><section className="monitor-drawer" role="dialog" aria-modal="true" aria-label="Loading monitor settings"><button className="icon-button drawer-close" onClick={close} aria-label="Close drawer"><X size={18} /></button><LoadingState label="Loading monitor configuration…" /></section></div> : <LoadingState label="Loading monitor configuration…" />;
  if (drawerMode) return <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) close(); }}><section className="monitor-drawer" role="dialog" aria-modal="true" aria-labelledby="monitor-drawer-title"><header className="drawer-header"><div><p className="eyebrow">{editing ? 'MONITOR / CONFIGURATION' : 'MONITORS / NEW ENDPOINT'}</p><h2 id="monitor-drawer-title">{editing ? 'Edit monitor' : 'Add a monitor'}</h2></div><button className="icon-button drawer-close" onClick={close} disabled={saving} aria-label="Close drawer"><X size={18} /></button></header><p className="drawer-description">Configure a public endpoint and the interval for real HTTP(S) checks.</p>{formContent}</section></div>;
  return <div className="page-stack narrow-page"><Link to={editing ? `/monitors/${monitorId}` : '/monitors'} className="back-link"><ArrowLeft size={15} />Back to {editing ? 'monitor' : 'monitors'}</Link><PageHeader eyebrow={editing ? 'MONITOR / CONFIGURATION' : 'MONITORS / NEW ENDPOINT'} title={editing ? 'Edit monitor' : 'Add a monitor'} description="Choose a public HTTP or HTTPS endpoint and its check cadence." />{formContent}</div>;
}
