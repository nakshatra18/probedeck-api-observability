import { useEffect, useState } from 'react';
import { KeyRound, Save, ShieldCheck, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { PageHeader, useToast } from '../components/ui.jsx';

export default function ProfilePage() {
  const { user, updateProfile, changePassword } = useAuth();
  const notify = useToast();
  const [profile, setProfile] = useState({ name: user?.name || '', email: user?.email || '' });
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setProfile({ name: user?.name || '', email: user?.email || '' }); }, [user?.name, user?.email]);

  const saveProfile = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await updateProfile(profile); notify('Profile details saved.'); }
    catch (reason) { setError(reason.message || 'Could not update profile.'); }
    finally { setBusy(false); }
  };
  const savePassword = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    if (password.newPassword !== password.confirmPassword) { setError('The new password entries do not match.'); setBusy(false); return; }
    try {
      await changePassword({ currentPassword: password.currentPassword, newPassword: password.newPassword });
      setPassword({ currentPassword: '', newPassword: '', confirmPassword: '' });
      notify('Password updated. This session remains signed in.');
    } catch (reason) { setError(reason.message || 'Could not change password.'); }
    finally { setBusy(false); }
  };

  return <div className="page-stack narrow-page">
    <PageHeader eyebrow="ACCOUNT / PROFILE" title="Your profile" description="Manage account details and credentials for your ProbeDeck account." action={<Link to="/settings" className="button button-subtle">Settings</Link>} />
    <form className="panel form-panel" onSubmit={saveProfile}>
      <div className="panel-heading"><div><p className="eyebrow">PROFILE DETAILS</p><h2>Identity</h2></div><span className="metric-icon tone-blue"><UserRound size={17} /></span></div>
      <label className="field-label">Display name<input autoComplete="name" required minLength={1} maxLength={100} value={profile.name} onChange={(event) => setProfile((current) => ({ ...current, name: event.target.value }))} /></label>
      <label className="field-label">Email address<input type="email" autoComplete="email" required maxLength={254} value={profile.email} onChange={(event) => setProfile((current) => ({ ...current, email: event.target.value }))} /></label>
      <div className="field-help">Email is used as your sign-in identifier. Changing it does not expose or alter monitor ownership.</div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="form-actions"><button className="button button-primary" type="submit" disabled={busy}><Save size={15} />{busy ? 'Saving…' : 'Save profile'}</button></div>
    </form>
    <form className="panel form-panel" onSubmit={savePassword}>
      <div className="panel-heading"><div><p className="eyebrow">SECURITY</p><h2>Change password</h2></div><span className="metric-icon tone-green"><ShieldCheck size={17} /></span></div>
      <label className="field-label">Current password<input type="password" autoComplete="current-password" required maxLength={72} value={password.currentPassword} onChange={(event) => setPassword((current) => ({ ...current, currentPassword: event.target.value }))} /></label>
      <div className="form-grid"><label className="field-label">New password<input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password.newPassword} onChange={(event) => setPassword((current) => ({ ...current, newPassword: event.target.value }))} /></label><label className="field-label">Confirm new password<input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password.confirmPassword} onChange={(event) => setPassword((current) => ({ ...current, confirmPassword: event.target.value }))} /></label></div>
      <div className="security-note"><KeyRound size={15} /><span>Your current password is verified before the replacement is stored as a bcrypt hash. The current session cookie is rotated after the change.</span></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="form-actions"><button className="button button-primary" type="submit" disabled={busy}><Save size={15} />{busy ? 'Updating…' : 'Update password'}</button></div>
    </form>
  </div>;
}
