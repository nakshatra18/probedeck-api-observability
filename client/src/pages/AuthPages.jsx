import { useState } from 'react';
import { Activity, ArrowRight, Eye, EyeOff, Radar, ShieldCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';

function AuthFrame({ title, subtitle, children, alternate }) {
  return <main className="auth-frame"><Link to="/login" className="auth-brand"><span className="brand-mark"><Radar size={18} strokeWidth={1.8} /></span><strong>Probe<span>Deck</span></strong></Link><section className="auth-card"><div className="auth-symbol"><Activity size={20} /></div><p className="eyebrow">API HEALTH. CLEARLY IN VIEW.</p><h1>{title}</h1><p className="auth-subtitle">{subtitle}</p>{children}<div className="auth-alternate">{alternate}</div><div className="auth-security"><ShieldCheck size={14} />Passwords are protected with bcrypt hashing.</div></section><div className="auth-footer">ProbeDeck <span>API Health. Clearly in View.</span></div></main>;
}

function PasswordField({ value, onChange, autoComplete, label = 'Password', minLength }) {
  const [visible, setVisible] = useState(false);
  return <label className="field-label">{label}<div className="password-wrap"><input type={visible ? 'text' : 'password'} value={value} onChange={onChange} required minLength={minLength} maxLength={72} autoComplete={autoComplete} /><button type="button" className="password-toggle" onClick={() => setVisible((current) => !current)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>;
}

export function LoginPage() {
  const { user, login, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  if (!loading && user) return <Navigate to="/dashboard" replace />;
  const submit = async (event) => {
    event.preventDefault(); setError(''); setSaving(true);
    try { await login(form); navigate(location.state?.from || '/dashboard', { replace: true }); }
    catch (reason) { setError(reason.message || 'Could not sign in.'); }
    finally { setSaving(false); }
  };
  return <AuthFrame title="Good to see you." subtitle="Sign in to keep your endpoints in view." alternate={<>New to ProbeDeck? <Link to="/register">Create an account <ArrowRight size={13} /></Link></>}>
    <form className="auth-form" onSubmit={submit}>
      <label className="field-label">Email address<input type="email" autoComplete="email" required maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
      <PasswordField label="Password" autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="button button-primary auth-submit" type="submit" disabled={saving}>{saving ? 'Signing in…' : 'Sign in'} <ArrowRight size={16} /></button>
    </form>
  </AuthFrame>;
}

export function RegisterPage() {
  const { user, register, loading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  if (!loading && user) return <Navigate to="/dashboard" replace />;
  const submit = async (event) => {
    event.preventDefault(); setError(''); setSaving(true);
    try { await register(form); navigate('/dashboard', { replace: true }); }
    catch (reason) { setError(reason.message || 'Could not create your account.'); }
    finally { setSaving(false); }
  };
  return <AuthFrame title="Create your workspace." subtitle="Start monitoring the APIs your team depends on." alternate={<>Already have an account? <Link to="/login">Sign in <ArrowRight size={13} /></Link></>}>
    <form className="auth-form" onSubmit={submit}>
      <label className="field-label">Your name<input autoComplete="name" required minLength={1} maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
      <label className="field-label">Email address<input type="email" autoComplete="email" required maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
      <PasswordField label="Password" autoComplete="new-password" minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
      <p className="field-help">Use 8–72 characters. A password manager is recommended.</p>
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="button button-primary auth-submit" type="submit" disabled={saving}>{saving ? 'Creating account…' : 'Create account'} <ArrowRight size={16} /></button>
    </form>
  </AuthFrame>;
}
