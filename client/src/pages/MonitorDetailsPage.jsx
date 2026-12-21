import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Clock3, Edit3, Play, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { ConfirmDialog, EmptyState, LoadingState, PageHeader, StatusBadge, useToast } from '../components/ui.jsx';

function formatDate(value) { return value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Not checked yet'; }

export default function MonitorDetailsPage() {
  const { monitorId } = useParams();
  const navigate = useNavigate();
  const notify = useToast();
  const [monitor, setMonitor] = useState(null);
  const [history, setHistory] = useState([]);
  const [summary, setSummary] = useState(null);
  const [uptimeDays, setUptimeDays] = useState(7);
  const [uptime, setUptime] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const [detail, timeline, analytics] = await Promise.all([
        api.get(`/monitors/${monitorId}`),
        api.get(`/monitors/${monitorId}/history`),
        api.get(`/analytics?days=${uptimeDays}&monitorId=${monitorId}`).catch(() => null),
      ]);
      setMonitor(detail.monitor); setSummary(detail.summary); setHistory(timeline.items);
      setUptime(analytics);
    } catch (reason) { setError(reason.message || 'Could not load monitor details.'); }
    finally { setLoading(false); }
  }, [monitorId, uptimeDays]);
  useEffect(() => { load(); }, [load]);

  const trigger = async () => { setBusy(true); setError(''); try { await api.post(`/monitors/${monitorId}/check`, {}); await load(); notify('Manual health check recorded.'); } catch (reason) { setError(reason.message || 'Could not run a check.'); } finally { setBusy(false); } };
  const toggle = async () => { setBusy(true); setError(''); try { const result = await api.patch(`/monitors/${monitorId}`, { isActive: !monitor.isActive }); setMonitor(result.monitor); notify(result.monitor.isActive ? 'Monitor resumed.' : 'Monitor paused.'); } catch (reason) { setError(reason.message || 'Could not update monitor state.'); } finally { setBusy(false); } };
  const remove = async () => { setBusy(true); try { await api.delete(`/monitors/${monitorId}`); notify('Monitor and its retained history deleted.'); navigate('/monitors', { replace: true }); } catch (reason) { setError(reason.message || 'Could not delete monitor.'); setBusy(false); } finally { setConfirmRemove(false); } };

  if (loading) return <LoadingState label="Loading endpoint details…" />;
  if (error && !monitor) return <div className="page-error" role="alert">{error}<Link to="/monitors" className="button button-subtle">Back to monitors</Link></div>;
  if (!monitor) return null;
  return <div className="page-stack">
    <Link to="/monitors" className="back-link"><ArrowLeft size={15} />All monitors</Link>
    <PageHeader eyebrow="MONITORS / ENDPOINT DETAIL" title={monitor.name} description={<span className="url-description">{monitor.method} · {monitor.url}</span>} action={<div className="action-row"><label className="range-select"><span>UPTIME</span><select value={uptimeDays} onChange={(event) => setUptimeDays(Number(event.target.value))}><option value={1}>24 hours</option><option value={7}>7 days</option><option value={30}>30 days</option></select></label><button className="button button-subtle" disabled={busy} onClick={trigger}><RefreshCw size={15} className={busy ? 'spin' : ''} />{busy ? 'Checking…' : 'Check now'}</button><button className="button button-subtle" disabled={busy} onClick={toggle}>{monitor.isActive ? 'Pause' : 'Resume'}</button><Link className="button button-subtle" to={`/monitors/${monitorId}/edit`}><Edit3 size={15} />Edit</Link><button className="icon-button danger-icon" disabled={busy} onClick={() => setConfirmRemove(true)} aria-label="Delete monitor"><Trash2 size={16} /></button></div>} />
    {error && <div className="inline-error" role="alert">{error}</div>}
    <div className="detail-metrics"><article className="metric-card"><span>CURRENT STATUS</span><div className="detail-status"><StatusBadge status={monitor.currentStatus} /></div></article><article className="metric-card"><span>UPTIME · {uptimeDays === 1 ? '24H' : `${uptimeDays}D`}</span><strong>{uptime?.uptimePercentage == null ? '—' : `${uptime.uptimePercentage.toFixed(2)}%`}</strong><small>{uptime ? `${uptime.totalChecks} recorded checks` : 'No period data available'}</small></article><article className="metric-card"><span>LAST RESPONSE</span><strong>{monitor.responseTimeMs == null ? '—' : `${monitor.responseTimeMs} ms`}</strong><small>{monitor.statusCode ? `HTTP ${monitor.statusCode}` : monitor.failureReason || 'No response recorded'}</small></article><article className="metric-card"><span>CHECK CADENCE</span><strong>{monitor.intervalSeconds}s</strong><small>Request timeout: {monitor.timeoutMs} ms</small></article><article className="metric-card"><span>LATENCY POLICY</span><strong>&gt; {monitor.latencyThresholdMs ?? 1000} ms</strong><small>Degraded after {monitor.degradedAfterChecks ?? 3} consecutive slow checks</small></article><article className="metric-card"><span>RECORDED CHECKS</span><strong>{summary?.checksRecorded ?? 0}</strong><small>{summary?.openIncidents ?? 0} open incidents</small></article></div>
    <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">PERSISTED CHECK RESULTS</p><h2>Monitoring history</h2></div><span className="muted-cell">Latest {history.length} checks</span></div>
      {history.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>RESULT</th><th>HTTP</th><th>RESPONSE</th><th>TIME</th><th>DETAIL</th></tr></thead><tbody>{history.map((item) => <tr key={item.id}><td><StatusBadge status={item.outcome} /></td><td className="mono-cell">{item.statusCode || '—'}</td><td className="mono-cell">{item.responseTimeMs == null ? '—' : `${item.responseTimeMs} ms`}</td><td className="muted-cell">{formatDate(item.checkedAt)}</td><td className="muted-cell">{item.errorMessage || 'Response within expected range'}</td></tr>)}</tbody></table></div> : <EmptyState title="No checks have been recorded" description="The scheduler will begin checks at the configured interval. You can also trigger one manually." action={<button className="button button-primary" onClick={trigger} disabled={busy}><Play size={15} />Run first check</button>} />}
    </section>
    <div className="detail-note"><Clock3 size={15} /><span>Checks run from the backend. Redirects are followed only after revalidating each destination against the SSRF rules.</span><ShieldAlert size={15} /></div>
    <ConfirmDialog open={confirmRemove} title="Delete this monitor?" description={`“${monitor.name}” and its persisted history and incidents will be permanently removed.`} confirmLabel="Delete monitor" destructive busy={busy} onCancel={() => setConfirmRemove(false)} onConfirm={remove} />
  </div>;
}
