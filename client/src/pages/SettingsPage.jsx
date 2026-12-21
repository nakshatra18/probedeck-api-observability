import { useEffect, useState } from 'react';
import { ArrowUpRight, BellRing, KeyRound, LogOut, Mail, Save, ShieldCheck, UserRound } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../api/client.js';
import { PageHeader } from '../components/ui.jsx';
import { useToast } from '../components/ui.jsx';

export default function SettingsPage() {
  const { user, logout } = useAuth(); const navigate = useNavigate(); const notify = useToast();
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [notificationSettings, setNotificationSettings] = useState(null);
  const [notificationError, setNotificationError] = useState('');
  const [notificationLoading, setNotificationLoading] = useState(true);
  const [notificationSaving, setNotificationSaving] = useState(false);
  const [notificationTestBusy, setNotificationTestBusy] = useState(false);
  const [smtpStatus, setSmtpStatus] = useState(null);
  useEffect(() => {
    let active = true;
    api.get('/auth/notifications').then(({ settings, smtp }) => {
      if (active) { setNotificationSettings(settings); setSmtpStatus(smtp); }
    })
      .catch((reason) => { if (active) setNotificationError(reason.message || 'Could not load notification preferences.'); })
      .finally(() => { if (active) setNotificationLoading(false); });
    return () => { active = false; };
  }, []);
  const signOut = async () => { setBusy(true); setError(''); try { await logout(); navigate('/login', { replace: true }); } catch (reason) { setError(reason.message || 'Could not end this session.'); } finally { setBusy(false); } };
  const saveNotifications = async (event) => {
    event.preventDefault(); setNotificationSaving(true); setNotificationError('');
    try {
      const result = await api.patch('/auth/notifications', notificationSettings);
      setNotificationSettings(result.settings);
      setSmtpStatus(result.smtp);
      notify('Notification preferences saved.');
    } catch (reason) { setNotificationError(reason.message || 'Could not save notification preferences.'); }
    finally { setNotificationSaving(false); }
  };
  const updateNotification = (key) => (event) => setNotificationSettings((current) => ({
    ...current,
    [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value,
  }));
  const sendTestEmail = async () => {
    setNotificationTestBusy(true); setNotificationError('');
    try {
      await api.post('/auth/notifications/test', {});
      notify(`Test email sent to ${notificationSettings.notificationEmail}.`);
    } catch (reason) { setNotificationError(reason.message || 'Test email could not be delivered.'); }
    finally { setNotificationTestBusy(false); }
  };
  return <div className="page-stack"><PageHeader eyebrow="WORKSPACE / PREFERENCES" title="Settings" description="Manage alert delivery, account details, and session security." />
    <section className="panel settings-panel"><div className="panel-heading"><div><p className="eyebrow">ACCOUNT</p><h2>Profile</h2></div><span className="metric-icon tone-blue"><UserRound size={17} /></span></div><div className="settings-row"><span>Name</span><strong>{user?.name || '—'}</strong></div><div className="settings-row"><span>Email</span><strong>{user?.email || '—'}</strong></div><div className="settings-row"><span>Account created</span><strong>{user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</strong></div><Link className="button button-subtle settings-edit-link" to="/profile">Edit profile and password <ArrowUpRight size={14} /></Link></section>
    <form className="panel form-panel notification-settings" onSubmit={saveNotifications}><div className="panel-heading"><div><p className="eyebrow">DELIVERY</p><h2>Email notifications</h2></div><span className="metric-icon tone-blue"><BellRing size={17} /></span></div>
      {notificationLoading ? <div className="loading-state" role="status">Loading notification preferences…</div> : notificationSettings && <>
        <label className="toggle-row"><span><strong>Enable email alerts</strong><small>SMTP must also be configured by the service operator.</small></span><input type="checkbox" checked={notificationSettings.emailNotificationsEnabled} onChange={updateNotification('emailNotificationsEnabled')} /></label>
        <label className="field-label">Recipient email<input type="email" autoComplete="email" maxLength={254} required={notificationSettings.emailNotificationsEnabled} value={notificationSettings.notificationEmail} onChange={updateNotification('notificationEmail')} placeholder="ops@example.com" /><span className="field-help">Test messages and alerts are sent only to this configured address. Alert delivery requires server-side SMTP.</span></label>
        <div className="notification-events"><label><input type="checkbox" checked={notificationSettings.notifyOnDown} onChange={updateNotification('notifyOnDown')} /><span>Endpoint down</span></label><label><input type="checkbox" checked={notificationSettings.notifyOnRecovery} onChange={updateNotification('notifyOnRecovery')} /><span>Endpoint recovery</span></label><label><input type="checkbox" checked={notificationSettings.notifyOnPerformance} onChange={updateNotification('notifyOnPerformance')} /><span>Performance degradation</span></label></div>
        {smtpStatus && !smtpStatus.configured && <div className="inline-error smtp-config-note" role="status">SMTP is not ready. Configure these server variables: {[...smtpStatus.missingVariables, ...smtpStatus.invalidVariables].join(', ') || 'SMTP configuration is incomplete'}.</div>}
        {notificationError && <div className="form-error" role="alert">{notificationError}</div>}
        <div className="form-actions"><button className="button button-subtle" type="button" disabled={notificationTestBusy || !notificationSettings.notificationEmail || !smtpStatus?.configured} onClick={sendTestEmail}><Mail size={15} />{notificationTestBusy ? 'Sending test…' : 'Send test email'}</button><button className="button button-primary" type="submit" disabled={notificationSaving}><Save size={15} />{notificationSaving ? 'Saving…' : 'Save notification settings'}</button></div>
      </>}
      {!notificationLoading && notificationError && !notificationSettings && <div className="inline-error" role="alert">{notificationError}</div>}
      <div className="security-note"><Mail size={15} /><span>ProbeDeck sends one message per state transition, not one message per failed check. Missing or failed SMTP delivery never interrupts monitoring.</span></div>
    </form>
    <section className="panel settings-panel"><div className="panel-heading"><div><p className="eyebrow">SECURITY</p><h2>Session controls</h2></div><span className="metric-icon tone-green"><ShieldCheck size={17} /></span></div><div className="security-note settings-note"><KeyRound size={16} /><span>Your session uses a signed JWT in an HTTP-only cookie. Passwords are stored as bcrypt hashes and are never returned by the API. Password changes rotate this session cookie.</span></div>{error && <div className="form-error" role="alert">{error}</div>}<button className="button button-subtle danger-button" onClick={signOut} disabled={busy}><LogOut size={15} />{busy ? 'Signing out…' : 'Sign out of this device'}</button></section>
  </div>;
}
