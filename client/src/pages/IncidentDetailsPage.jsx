import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Clock3, ShieldAlert } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { EmptyState, LoadingState, PageHeader, StatusBadge } from '../components/ui.jsx';

function date(value) { return value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'; }

export default function IncidentDetailsPage() {
  const { incidentId } = useParams();
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    api.get(`/incidents/${incidentId}`).then((result) => { if (active) setRecord(result); })
      .catch((reason) => { if (active) setError(reason.message || 'Could not load incident details.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [incidentId]);
  if (loading) return <LoadingState label="Loading incident evidence…" />;
  if (error) return <div className="page-stack"><div className="page-error" role="alert"><span>{error}</span><Link to="/incidents" className="button button-subtle">Back to incidents</Link></div></div>;
  if (!record) return null;
  const { incident, checks } = record;
  return <div className="page-stack">
    <Link to="/incidents" className="back-link"><ArrowLeft size={15} />All incidents</Link>
    <PageHeader eyebrow="OPERATIONS / INCIDENT DETAIL" title={incident.title || incident.monitorName} description={incident.description || incident.summary} action={<Link className="button button-subtle" to={`/monitors/${incident.monitorId}`}>Open monitor <ArrowUpRight size={15} /></Link>} />
    <section className="panel incident-detail-card"><div className="incident-detail-top"><span className={`incident-mark ${incident.status}`}><ShieldAlert size={18} /></span><div><p className="eyebrow">INCIDENT STATE</p><div className="incident-tags"><span className={`incident-state ${incident.status}`}>{incident.status}</span><span className={`severity-pill severity-${incident.severity || 'high'}`}>{incident.severity || 'high'}</span></div></div></div>
      <div className="incident-facts"><div><span>STARTED</span><strong>{date(incident.startedAt)}</strong></div><div><span>ACKNOWLEDGED</span><strong>{incident.acknowledgedAt ? date(incident.acknowledgedAt) : 'Not acknowledged'}</strong></div><div><span>RESOLVED</span><strong>{incident.resolvedAt ? date(incident.resolvedAt) : 'Still active'}</strong></div><div><span>DURATION</span><strong>{incident.durationMs == null ? '—' : `${Math.floor(incident.durationMs / 60000)}m`}</strong></div><div><span>ENDPOINT</span><strong className="mono-value">{incident.monitorMethod ? `${incident.monitorMethod} · ` : ''}{incident.monitorUrl || 'Monitor was removed'}</strong></div></div>
    </section>
    <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">OBSERVED EVIDENCE</p><h2>Checks during this incident</h2></div><span className="muted-cell">{checks.length} persisted checks</span></div>
      {checks.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>RESULT</th><th>HTTP</th><th>RESPONSE</th><th>TIME</th><th>DETAIL</th></tr></thead><tbody>{checks.map((check) => <tr key={check.id}><td><StatusBadge status={check.outcome} /></td><td className="mono-cell">{check.statusCode || '—'}</td><td className="mono-cell">{check.responseTimeMs == null ? '—' : `${Math.round(check.responseTimeMs)} ms`}</td><td className="muted-cell">{date(check.checkedAt)}</td><td className="muted-cell">{check.errorMessage || 'HTTP response recorded'}</td></tr>)}</tbody></table></div> : <EmptyState title="No check evidence is available" description="The incident record is retained, but there are no persisted checks inside its start and resolution window." />}
    </section>
    <div className="detail-note"><Clock3 size={15} /><span>Timeline entries are persisted health-check results returned by the authenticated API; no synthetic checks are added.</span></div>
  </div>;
}
