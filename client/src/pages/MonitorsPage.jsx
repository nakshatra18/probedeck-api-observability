import { useEffect, useState } from 'react';
import { Activity, Plus, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { EmptyState, LoadingState, PageHeader, StatusBadge } from '../components/ui.jsx';

function timeAgo(value) {
  if (!value) return 'Never';
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

export default function MonitorsPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try { const result = await api.get(`/monitors?search=${encodeURIComponent(query)}&status=${status}`); setItems(result.items); setTotal(result.total); }
    catch (reason) { setError(reason.message || 'Could not load monitors.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [query, status]);
  const submitSearch = (event) => { event.preventDefault(); setQuery(search.trim()); };

  return <div className="page-stack">
    <PageHeader eyebrow="MONITORING / ENDPOINTS" title="Monitors" description="Manage endpoint checks and inspect current health." action={<Link to="/monitors/new" className="button button-primary"><Plus size={16} />Add monitor</Link>} />
    <section className="panel list-panel">
      <div className="list-toolbar"><form className="search-box" onSubmit={submitSearch}><Search size={16} /><input aria-label="Search monitors" placeholder="Search by monitor name…" value={search} onChange={(event) => setSearch(event.target.value)} /><button type="submit" className="search-submit">Search</button></form><label className="filter-select"><span>STATUS</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="up">Operational</option><option value="down">Down</option><option value="degraded">Degraded</option><option value="unknown">Pending</option><option value="paused">Paused</option></select></label><span className="result-count">{total} {total === 1 ? 'monitor' : 'monitors'}</span></div>
      {loading ? <LoadingState label="Loading monitors…" /> : error ? <div className="inline-error" role="alert">{error}<button className="button button-subtle" onClick={load}>Retry</button></div> : items.length ? <div className="table-scroll"><table className="data-table monitor-table"><thead><tr><th>ENDPOINT</th><th>METHOD</th><th>STATUS</th><th>RESPONSE</th><th>LAST CHECK</th><th>INTERVAL</th><th /></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><Link to={`/monitors/${item.id}`} className="endpoint-name">{item.name}<small>{item.url}</small></Link></td><td><span className="method-chip">{item.method}</span></td><td><StatusBadge status={item.currentStatus} /></td><td className="mono-cell">{item.responseTimeMs == null ? '—' : `${item.responseTimeMs} ms`}</td><td className="muted-cell">{timeAgo(item.lastCheckedAt)}</td><td className="muted-cell">Every {item.intervalSeconds}s</td><td><Link to={`/monitors/${item.id}`} className="table-arrow" aria-label={`Open ${item.name}`}><Activity size={15} /></Link></td></tr>)}</tbody></table></div> : <EmptyState title={query || status !== 'all' ? 'No matching monitors' : 'No monitors yet'} description={query || status !== 'all' ? 'Adjust your search or status filter to find an endpoint.' : 'Register an HTTP or HTTPS endpoint to begin monitoring.'} action={!query && status === 'all' ? <Link to="/monitors/new" className="button button-primary"><Plus size={15} />Add monitor</Link> : null} />}
    </section>
  </div>;
}
