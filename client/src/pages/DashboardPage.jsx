import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, Clock3, Globe2, Plus, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api/client.js';
import { EmptyState, LoadingState, PageHeader, StatusBadge } from '../components/ui.jsx';

function formatTime(value) {
  if (!value) return 'No checks yet';
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' }).format(new Date(value));
}
function formatDuration(value) { return value === null || value === undefined ? '—' : `${Math.round(value)} ms`; }
const distributionMeta = [
  { key: 'up', label: 'Operational', color: '#55d391' },
  { key: 'down', label: 'Down', color: '#ff747c' },
  { key: 'degraded', label: 'Degraded', color: '#f0c77b' },
  { key: 'unknown', label: 'Pending', color: '#eab969' },
  { key: 'paused', label: 'Paused', color: '#71849a' },
];

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = async () => {
    setError(''); setLoading(true);
    try { setData(await api.get('/dashboard')); }
    catch (reason) { setError(reason.message || 'Unable to load dashboard data.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  if (loading) return <LoadingState label="Loading your monitoring data…" />;
  if (error) return <div className="page-error" role="alert"><ShieldAlert size={18} /><span>{error}</span><button className="button button-subtle" onClick={load}>Retry</button></div>;
  const totals = data.totals;
  const statusData = distributionMeta.map((item) => ({ ...item, count: data.statusDistribution?.[item.key] || 0 }));
  const activeStatusData = statusData.filter((item) => item.count > 0);
  const cards = [
    { label: 'MONITORED ENDPOINTS', value: totals.monitors, icon: Globe2, tone: 'blue', note: 'Registered endpoints' },
    { label: 'OPERATIONAL', value: totals.healthy, icon: Activity, tone: 'green', note: 'Current healthy status' },
    { label: 'DOWN', value: totals.down, icon: ShieldAlert, tone: 'red', note: 'Needs attention' },
    { label: 'DEGRADED', value: totals.degraded, icon: Activity, tone: 'amber', note: 'Latency threshold exceeded' },
    { label: 'UPTIME · 24H', value: totals.uptimePercentage === null ? '—' : `${totals.uptimePercentage.toFixed(2)}%`, icon: ArrowUpRight, tone: 'blue', note: `${totals.checksLast24Hours} recorded checks` },
    { label: 'AVG. RESPONSE · 24H', value: formatDuration(totals.averageResponseTimeMs), icon: Clock3, tone: 'blue', note: 'From recorded checks' },
    { label: 'OPEN INCIDENTS', value: totals.openIncidents, icon: ShieldAlert, tone: 'red', note: `${totals.acknowledgedIncidents} acknowledged` },
  ];

  return <div className="page-stack">
    <PageHeader eyebrow="PROBEDECK / OVERVIEW" title="API health at a glance" description="A clear view of endpoint health, recorded checks, and incidents." action={<Link to="/monitors/new" className="button button-primary"><Plus size={16} />Add monitor</Link>} />
    <div className="metric-grid overview-metrics">{cards.map(({ label, value, icon: Icon, tone, note }) => <article className="metric-card metric-card-motion" key={label}><div className="metric-card-top"><span>{label}</span><span className={`metric-icon tone-${tone}`}><Icon size={16} /></span></div><strong>{value}</strong><small>{note}</small></article>)}</div>
    <div className="dashboard-grid">
      <section className="panel chart-panel dashboard-panel-motion"><div className="panel-heading"><div><p className="eyebrow">LAST 24 HOURS</p><h2>Response time</h2></div><span className="chart-legend"><i /> Average ms</span></div>
        {data.responseTrend.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.responseTrend} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}><defs><linearGradient id="responseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#58a8ff" stopOpacity={0.24} /><stop offset="100%" stopColor="#58a8ff" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#1d3044" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="timestamp" tickFormatter={(value) => new Date(value).toLocaleTimeString([], { hour: 'numeric' })} stroke="#5b718a" tickLine={false} axisLine={false} fontSize={10} minTickGap={30} /><YAxis stroke="#5b718a" tickLine={false} axisLine={false} fontSize={10} width={42} /><Tooltip contentStyle={{ background: '#0c1b2b', border: '1px solid #29405a', borderRadius: 8, color: '#deebfa' }} labelFormatter={(value) => formatTime(value)} formatter={(value) => [`${Math.round(value)} ms`, 'Average']} /><Area type="monotone" dataKey="averageResponseTimeMs" stroke="#69adff" fill="url(#responseFill)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} animationDuration={650} /></AreaChart></ResponsiveContainer></div> : <div className="chart-empty"><EmptyState title="No response data yet" description="Response trends appear after real checks have been recorded." action={totals.monitors === 0 ? <Link to="/monitors/new" className="text-link">Create your first monitor <ArrowUpRight size={14} /></Link> : null} /> </div>}
      </section>
      <section className="panel incident-panel dashboard-panel-motion"><div className="panel-heading"><div><p className="eyebrow">ATTENTION</p><h2>Recent incidents</h2></div><Link to="/incidents" className="subtle-link">View all <ArrowUpRight size={14} /></Link></div>
        {data.recentIncidents.length ? <div className="incident-list">{data.recentIncidents.map((incident) => <Link to={`/incidents/${incident.id}`} className="incident-item" key={incident.id}><span className={`incident-mark ${incident.status}`}><ShieldAlert size={15} /></span><span className="incident-copy"><strong>{incident.monitorName}</strong><small>{incident.summary}</small><time>{formatTime(incident.startedAt)}</time></span><span className={`incident-state ${incident.status}`}>{incident.status}</span></Link>)}</div> : <div className="panel-empty"><span className="quiet-check">✓</span><strong>No incidents recorded</strong><p>Incident history appears after a recorded UP-to-DOWN transition.</p></div>}
      </section>
    </div>
    <div className="dashboard-grid dashboard-grid-secondary">
      <section className="panel distribution-panel dashboard-panel-motion"><div className="panel-heading"><div><p className="eyebrow">CURRENT SNAPSHOT</p><h2>API status distribution</h2></div><span className="muted-cell">{totals.monitors} total</span></div>
        {activeStatusData.length ? <div className="distribution-layout"><div className="distribution-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={activeStatusData} dataKey="count" nameKey="label" innerRadius="67%" outerRadius="91%" paddingAngle={3} stroke="none" animationDuration={650}>{activeStatusData.map((item) => <Cell key={item.key} fill={item.color} />)}</Pie><Tooltip contentStyle={{ background: '#0c1b2b', border: '1px solid #29405a', borderRadius: 8, color: '#deebfa' }} formatter={(value, name) => [value, name]} /></PieChart></ResponsiveContainer><div className="distribution-total"><strong>{totals.monitors}</strong><span>monitors</span></div></div><div className="distribution-legend">{statusData.map((item) => <div className="distribution-row" key={item.key}><span className="distribution-name"><i style={{ background: item.color }} />{item.label}</span><strong>{item.count}</strong></div>)}</div></div> : <EmptyState title="No endpoints to summarize" description="Add a monitor to see the current distribution of operational, down, pending, and paused APIs." action={<Link to="/monitors/new" className="text-link">Add a monitor <ArrowUpRight size={14} /></Link>} />}
      </section>
      <section className="panel activity-panel dashboard-panel-motion"><div className="panel-heading"><div><p className="eyebrow">RECORDED CHECKS</p><h2>Recent monitoring activity</h2></div><Link to="/monitors" className="subtle-link">Monitors <ArrowUpRight size={14} /></Link></div>
        {data.recentActivity.length ? <div className="activity-list">{data.recentActivity.map((item) => <Link className="activity-item" to={`/monitors/${item.monitorId}`} key={item.id}><span className={`activity-pulse ${item.outcome}`} /><span className="activity-copy"><strong>{item.monitorName}</strong><small>{item.errorMessage || (item.statusCode ? `HTTP ${item.statusCode}` : 'Check completed')} · {formatDuration(item.responseTimeMs)}</small></span><span className="activity-time">{formatTime(item.checkedAt)}</span><StatusBadge status={item.outcome} /></Link>)}</div> : <div className="panel-empty"><span className="quiet-check">·</span><strong>No checks recorded yet</strong><p>This feed appears after scheduled or manual checks are persisted.</p></div>}
      </section>
    </div>
    <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR ENDPOINTS</p><h2>Monitors</h2></div><Link to="/monitors" className="subtle-link">Manage monitors <ArrowUpRight size={14} /></Link></div>
      {data.monitors.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>MONITOR</th><th>STATUS</th><th>RESPONSE</th><th>LAST CHECK</th><th /></tr></thead><tbody>{data.monitors.map((monitor) => <tr key={monitor.id}><td><Link to={`/monitors/${monitor.id}`} className="endpoint-name">{monitor.name}<small>{monitor.method} · {monitor.url}</small></Link></td><td><StatusBadge status={monitor.currentStatus} /></td><td className="mono-cell">{formatDuration(monitor.responseTimeMs)}</td><td className="muted-cell">{formatTime(monitor.lastCheckedAt)}</td><td><Link to={`/monitors/${monitor.id}`} className="table-arrow" aria-label={`View ${monitor.name}`}><ArrowUpRight size={15} /></Link></td></tr>)}</tbody></table></div> : <EmptyState title="Your monitor list is empty" description="Add an endpoint to start collecting live availability and response-time data." action={<Link to="/monitors/new" className="button button-primary"><Plus size={15} />Add your first monitor</Link>} />}
    </section>
  </div>;
}
