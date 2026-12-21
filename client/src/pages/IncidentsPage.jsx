import { useEffect, useState } from 'react';
import { ArrowUpRight, BellRing, Check, Search, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { EmptyState, LoadingState, PageHeader, useToast } from '../components/ui.jsx';

function date(value) { return value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'; }
function duration(milliseconds) {
  if (milliseconds == null) return '—';
  const totalMinutes = Math.floor(milliseconds / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export default function IncidentsPage() {
  const notify = useToast();
  const [items, setItems] = useState([]); const [status, setStatus] = useState('all'); const [severity, setSeverity] = useState('all');
  const [monitorId, setMonitorId] = useState(''); const [monitors, setMonitors] = useState([]);
  const [search, setSearch] = useState(''); const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [busyId, setBusyId] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try {
      const filters = new URLSearchParams({ status, severity, search: query });
      if (monitorId) filters.set('monitorId', monitorId);
      const result = await api.get(`/incidents?${filters.toString()}`);
      setItems(result.items);
    } catch (reason) { setError(reason.message || 'Could not load incidents.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [status, severity, monitorId, query]);
  useEffect(() => {
    let active = true;
    api.get('/monitors?limit=100').then((result) => { if (active) setMonitors(result.items); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const searchSubmit = (event) => { event.preventDefault(); setQuery(search.trim()); };
  const updateIncident = async (id, action) => {
    setBusyId(id); setError('');
    try {
      await api.post(`/incidents/${id}/${action}`, {});
      notify(action === 'acknowledge' ? 'Incident acknowledged.' : 'Incident marked resolved.');
      await load();
    } catch (reason) { setError(reason.message || `Could not ${action} incident.`); }
    finally { setBusyId(''); }
  };
  return <div className="page-stack">
    <PageHeader eyebrow="OPERATIONS / INCIDENTS" title="Incident management" description="Review endpoint outages, inspect evidence, and follow their recovery timeline." />
    <section className="panel list-panel"><div className="list-toolbar"><form className="search-box" onSubmit={searchSubmit}><Search size={16} /><input aria-label="Search incidents" placeholder="Search monitor name…" value={search} onChange={(event) => setSearch(event.target.value)} /><button className="search-submit" type="submit">Search</button></form><label className="filter-select"><span>STATE</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All states</option><option value="open">Open</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option></select></label><label className="filter-select"><span>SEVERITY</span><select value={severity} onChange={(event) => setSeverity(event.target.value)}><option value="all">All severity</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label><label className="filter-select"><span>MONITOR</span><select value={monitorId} onChange={(event) => setMonitorId(event.target.value)}><option value="">All monitors</option>{monitors.map((monitor) => <option value={monitor.id} key={monitor.id}>{monitor.name}</option>)}</select></label></div>
      {loading ? <LoadingState label="Loading incident history…" /> : error ? <div className="inline-error" role="alert">{error}<button className="button button-subtle" onClick={load}>Retry</button></div> : items.length ? <div className="incident-table">{items.map((incident) => <article className="incident-row" key={incident.id}><div className={`incident-mark ${incident.status}`}><ShieldAlert size={17} /></div><div className="incident-main"><Link className="incident-title incident-detail-link" to={`/incidents/${incident.id}`}><strong>{incident.title || incident.monitorName}</strong><ArrowUpRight size={13} /></Link><div className="incident-tags"><span className={`incident-state ${incident.status}`}>{incident.status}</span><span className={`severity-pill severity-${incident.severity || 'high'}`}>{incident.severity || 'high'}</span></div><p>{incident.description || incident.summary}</p><div className="incident-dates"><span>Started {date(incident.startedAt)}</span>{incident.acknowledgedAt && <span>Acknowledged {date(incident.acknowledgedAt)}</span>}<span>{incident.resolvedAt ? `Resolved ${date(incident.resolvedAt)}` : `Duration ${duration(incident.durationMs)}`}</span></div></div><div className="incident-actions">{incident.status === 'open' && <button className="button button-subtle" disabled={busyId === incident.id} onClick={() => updateIncident(incident.id, 'acknowledge')}><BellRing size={14} />{busyId === incident.id ? 'Saving…' : 'Acknowledge'}</button>}{incident.status !== 'resolved' && <button className="button button-subtle" disabled={busyId === incident.id} onClick={() => updateIncident(incident.id, 'resolve')}><Check size={14} />Resolve</button>}<Link to={`/monitors/${incident.monitorId}`} className="icon-button" aria-label={`Open monitor ${incident.monitorName}`} title="Open monitor"><ArrowUpRight size={16} /></Link></div></article>)}</div> : <EmptyState title={query || status !== 'all' || severity !== 'all' || monitorId ? 'No incidents match these filters' : 'No incidents recorded'} description={query || status !== 'all' || severity !== 'all' || monitorId ? 'Try another search term or filter.' : 'When an endpoint transitions from operational to down, its incident will appear here.'} />}
    </section>
  </div>;
}
