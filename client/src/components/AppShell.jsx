import { useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, BarChart3, BellRing, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, Radar, Settings2, UserRound, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';

const navigation = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/monitors', label: 'Monitors', icon: Activity },
  { to: '/incidents', label: 'Incidents', icon: BellRing },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
];

export default function AppShell() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const onLogout = async () => { await logout(); navigate('/login', { replace: true }); };
  const closeMobile = () => setMobileOpen(false);

  return <div className={`app-frame ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand"><span className="brand-mark"><Radar size={17} strokeWidth={1.8} /></span><span className="brand-copy"><strong>Probe<span>Deck</span></strong><small>API OBSERVABILITY</small></span><button className="icon-button sidebar-close" onClick={closeMobile} aria-label="Close menu"><X size={18} /></button></div>
      <div className="workspace-label">WORKSPACE <span className="workspace-dot" /></div>
      <nav className="side-nav" aria-label="Main navigation">
        {navigation.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} title={label} aria-label={label} onClick={closeMobile} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={17} /><span>{label}</span></NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <NavLink to="/profile" title="Profile" aria-label="Profile" onClick={closeMobile} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><UserRound size={17} /><span>Profile</span></NavLink>
        <NavLink to="/settings" title="Settings" aria-label="Settings" onClick={closeMobile} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Settings2 size={17} /><span>Settings</span></NavLink>
        <div className="sidebar-user"><div className="avatar">{user?.name?.slice(0, 1).toUpperCase() || 'U'}</div><div className="user-copy"><strong>{user?.name}</strong><span>{user?.email}</span></div><button className="icon-button logout-button" onClick={onLogout} aria-label="Sign out" title="Sign out"><LogOut size={16} /></button></div>
      </div>
    </aside>
    {mobileOpen && <button className="mobile-scrim" onClick={closeMobile} aria-label="Close navigation" />}
    <div className="main-column">
      <header className="app-topbar"><button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button><button className="icon-button desktop-sidebar-toggle" onClick={() => setSidebarCollapsed((current) => !current)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button><div className="topbar-context"><span className="workspace-indicator" /> Monitoring workspace</div><Link className="button button-primary button-small" to="/monitors/new"><Plus size={15} />Add monitor</Link></header>
      <AnimateOutlet pathname={location.pathname} />
      <footer className="app-footer"><span>ProbeDeck</span><span>API Health. Clearly in View.</span></footer>
    </div>
  </div>;
}

function AnimateOutlet({ pathname }) {
  return <motion.main className="page-content" key={pathname} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={{ duration: 0.18, ease: 'easeOut' }}><Outlet /></motion.main>;
}
