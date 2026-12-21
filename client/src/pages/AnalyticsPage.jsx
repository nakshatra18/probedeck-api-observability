import { useEffect, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, CheckCircle2, Clock3, RefreshCw, ShieldAlert } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api/client.js';
import { EmptyState, LoadingState, PageHeader } from '../components/ui.jsx';

function duration(value) { return value === null || value === undefined ? '—' : `${Math.round(value)} ms`; }
function date(value) { return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }

export default function AnalyticsPage() {
  const [days, setDays] = useState(7);
  const [monitorId, setMonitorId] = useState('');
  const [monitors, setMonitors] = useState([]);
  const [chartMetric, setChartMetric] = useState('latency');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [monitorError, setMonitorError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const filter = new URLSearchParams({ days: String(days) });
      if (monitorId) filter.set('monitorId', monitorId);
      setData(await api.get(`/analytics?${filter.toString()}`));
    } catch (reason) {
      setError(reason.message || 'Could not load analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    api.get('/monitors?limit=100').then((result) => { if (active) setMonitors(result.items); })
      .catch((reason) => { if (active) setMonitorError(reason.message || 'Monitor filters are unavailable.'); });
    return () => { active = false; };
  }, []);
  useEffect(() => { load(); }, [days, monitorId]);

  const periodLabel = days === 1 ? '24 hours' : `${days} days`;
  if (loading && !data) return <LoadingState label="Calculating analytics from recorded checks…" />;
  if (error && !data) return <div className="inline-error" role="alert">{error}<button className="button button-subtle" onClick={load}>Retry</button></div>;

  const cards = [
    { label: `UPTIME · ${periodLabel.toUpperCase()}`, value: data.uptimePercentage === null ? '—' : `${data.uptimePercentage.toFixed(2)}%`, icon: Activity, note: `${data.totalChecks} recorded checks` },
    { label: 'SUCCESSFUL CHECKS', value: data.successfulChecks, icon: CheckCircle2, note: 'HTTP availability results' },
    { label: 'FAILED CHECKS', value: data.failedChecks, icon: ShieldAlert, note: 'Connection or HTTP failures' },
    { label: 'AVERAGE LATENCY', value: duration(data.averageResponseTimeMs), icon: Clock3, note: 'Recorded response times' },
    { label: 'OPEN INCIDENTS', value: data.incidents.open, icon: ShieldAlert, note: 'Awaiting acknowledgement' },
    { label: 'ACKNOWLEDGED', value: data.incidents.acknowledged, icon: CheckCircle2, note: 'Active incidents' },
    { label: 'RESOLVED INCIDENTS', value: data.incidents.resolved, icon: ArrowUpRight, note: 'Started in this period' },
  ];

  return <div className="page-stack">
    <PageHeader eyebrow="PROBEDECK / PERFORMANCE" title="Analytics" description="Availability and latency are calculated from persisted check results only." action={<div className="analytics-controls"><label className="range-select"><span>PERIOD</span><select value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label><label className="range-select"><span>MONITOR</span><select value={monitorId} onChange={(event) => setMonitorId(event.target.value)}><option value="">All monitors</option>{monitors.map((monitor) => <option value={monitor.id} key={monitor.id}>{monitor.name}</option>)}</select></label><button className="icon-button analytics-refresh" type="button" onClick={load} disabled={loading} aria-label="Refresh analytics" title="Refresh analytics"><RefreshCw size={16} className={loading ? 'spin' : ''} /></button></div>} />
    {monitorError && <div className="inline-error" role="status">{monitorError}</div>}
    {error && <div className="inline-error" role="alert">{error}<button className="button button-subtle" onClick={load}>Retry</button></div>}
    <div className="metric-grid analytics-metrics">{cards.map(({ label, value, icon: Icon, note }) => <article className="metric-card" key={label}><div className="metric-card-top"><span>{label}</span><span className="metric-icon tone-blue"><Icon size={16} /></span></div><strong>{value}</strong><small>{note}</small></article>)}</div>
    <section className="panel analytics-summary"><div className="panel-heading"><div><p className="eyebrow">LATENCY DISTRIBUTION</p><h2>Response-time summary</h2></div><span className="muted-cell">Milliseconds</span></div><div className="latency-stats"><div><span>MINIMUM</span><strong>{duration(data.minimumResponseTimeMs)}</strong></div><div><span>MEDIAN · P50</span><strong>{duration(data.p50ResponseTimeMs)}</strong></div><div><span>AVERAGE</span><strong>{duration(data.averageResponseTimeMs)}</strong></div><div><span>P95</span><strong>{duration(data.p95ResponseTimeMs)}</strong></div><div><span>P99</span><strong>{data.p99ResponseTimeMs === null ? 'Insufficient samples' : duration(data.p99ResponseTimeMs)}</strong></div><div><span>MAXIMUM</span><strong>{duration(data.maximumResponseTimeMs)}</strong></div></div></section>
    <section className="panel chart-panel analytics-chart"><div className="panel-heading"><div><p className="eyebrow">RECORDED OBSERVATIONS · {periodLabel.toUpperCase()}</p><h2>{chartMetric === 'latency' ? 'Average response-time trend' : 'Recorded uptime trend'}</h2></div><div className="chart-heading-actions"><div className="chart-modes" role="group" aria-label="Chart metric"><button type="button" aria-pressed={chartMetric === 'latency'} onClick={() => setChartMetric('latency')}>Latency</button><button type="button" aria-pressed={chartMetric === 'uptime'} onClick={() => setChartMetric('uptime')}>Uptime</button></div><span className="chart-legend"><i className={chartMetric === 'uptime' ? 'legend-uptime' : ''} />{chartMetric === 'latency' ? 'Average ms' : 'Availability %'}</span></div></div>
      {data.days.length ? <div className="chart-wrap chart-large"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.days} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}><defs><linearGradient id="analyticsLatencyFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={chartMetric === 'latency' ? '#66d2d5' : '#79baff'} stopOpacity={0.24} /><stop offset="100%" stopColor={chartMetric === 'latency' ? '#66d2d5' : '#79baff'} stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#20394f" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="date" tickFormatter={date} stroke="#748da4" tickLine={false} axisLine={false} fontSize={10} minTickGap={20} /><YAxis domain={chartMetric === 'uptime' ? [0, 100] : ['auto', 'auto']} stroke="#748da4" tickLine={false} axisLine={false} fontSize={10} width={48} /><Tooltip contentStyle={{ background: '#0e1e2e', border: '1px solid #34536d', borderRadius: 7, color: '#e7f1fb' }} labelFormatter={(value) => date(value)} formatter={(value) => [chartMetric === 'latency' ? `${Math.round(value)} ms` : `${Number(value).toFixed(2)}%`, chartMetric === 'latency' ? 'Average response' : 'Availability']} /><Area type="monotone" dataKey={chartMetric === 'latency' ? 'averageResponseTimeMs' : 'uptimePercentage'} stroke={chartMetric === 'latency' ? '#66d2d5' : '#79baff'} fill="url(#analyticsLatencyFill)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} animationDuration={450} /></AreaChart></ResponsiveContainer></div> : <EmptyState title="No recorded checks in this period" description="Analytics will appear after real scheduled or manual checks are stored." />}
    </section>
    <div className="analytics-lower-grid"><section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">SLOWEST BY AVERAGE</p><h2>Endpoint comparison</h2></div></div>{data.slowestEndpoints.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>MONITOR</th><th>UPTIME</th><th>AVERAGE</th><th>P95</th><th>THRESHOLD</th></tr></thead><tbody>{data.slowestEndpoints.map((item) => <tr key={item.monitorId}><td><span className="endpoint-name">{item.name}<small>{item.url}</small></span></td><td className="mono-cell">{item.uptimePercentage?.toFixed(2) ?? '—'}%</td><td className="mono-cell">{duration(item.averageResponseTimeMs)}</td><td className="mono-cell">{duration(item.p95ResponseTimeMs)}</td><td className="mono-cell">{duration(item.latencyThresholdMs)}</td></tr>)}</tbody></table></div> : <EmptyState title="No endpoint comparison yet" description="A monitor needs recorded check results before it can appear here." />}</section>
      <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">PERIOD COMPARISON</p><h2>Change from previous {periodLabel}</h2></div></div><div className="comparison-stats"><div><span>UPTIME CHANGE</span><strong className={data.comparison.uptimeChangePercentagePoints === null ? '' : data.comparison.uptimeChangePercentagePoints < 0 ? 'negative-change' : 'positive-change'}>{data.comparison.uptimeChangePercentagePoints === null ? '—' : `${data.comparison.uptimeChangePercentagePoints > 0 ? '+' : ''}${data.comparison.uptimeChangePercentagePoints.toFixed(2)} pp`}</strong></div><div><span>AVERAGE LATENCY CHANGE</span><strong className={data.comparison.averageResponseTimeChangeMs === null ? '' : data.comparison.averageResponseTimeChangeMs > 0 ? 'negative-change' : 'positive-change'}>{data.comparison.averageResponseTimeChangeMs === null ? '—' : `${data.comparison.averageResponseTimeChangeMs > 0 ? '+' : ''}${data.comparison.averageResponseTimeChangeMs} ms`}</strong></div></div><p className="field-help">{data.comparison.uptimePercentage === null ? 'No checks were recorded in the previous comparison period.' : `Previous-period uptime: ${data.comparison.uptimePercentage.toFixed(2)}%.`}</p></section></div>
    {data.fastestEndpoints.length > 0 && <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">FASTEST BY AVERAGE</p><h2>Lowest observed latency</h2></div><ArrowDownRight size={17} aria-hidden="true" /></div><div className="table-scroll"><table className="data-table"><thead><tr><th>MONITOR</th><th>AVERAGE</th><th>MINIMUM</th><th>CHECKS</th><th>UPTIME</th></tr></thead><tbody>{data.fastestEndpoints.map((item) => <tr key={item.monitorId}><td><span className="endpoint-name">{item.name}<small>{item.url}</small></span></td><td className="mono-cell">{duration(item.averageResponseTimeMs)}</td><td className="mono-cell">{duration(item.minimumResponseTimeMs)}</td><td className="mono-cell">{item.totalChecks}</td><td className="mono-cell">{item.uptimePercentage?.toFixed(2) ?? '—'}%</td></tr>)}</tbody></table></div></section>}
    {data.days.length > 0 && <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">DAILY BREAKDOWN</p><h2>Recorded availability</h2></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>DATE</th><th>CHECKS</th><th>SUCCESSFUL</th><th>FAILED</th><th>UPTIME</th><th>AVG. RESPONSE</th></tr></thead><tbody>{data.days.map((day) => <tr key={day.date}><td>{date(day.date)}</td><td className="mono-cell">{day.checks}</td><td className="mono-cell">{day.up}</td><td className="mono-cell">{day.checks - day.up}</td><td className="mono-cell">{day.uptimePercentage.toFixed(2)}%</td><td className="mono-cell">{duration(day.averageResponseTimeMs)}</td></tr>)}</tbody></table></div></section>}
  </div>;
}