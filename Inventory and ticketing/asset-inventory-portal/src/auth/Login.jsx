import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import AuthLayout, { AuthField, authButton, authInput } from './AuthLayout';
import { SITE, ticketingUrl } from '../lib/sites';

const IS_ASSETS = SITE === 'assets';
import PasswordInput from './PasswordInput';

export function friendlyAuthError(code) {
  switch (code) {
    case 'auth/invalid-email':
      return 'That email address looks invalid.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact your IT administrator.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/weak-password':
      return 'That password is too weak.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign in again before doing this.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

export default function Login() {
  const { login, deactivatedNotice, clearDeactivatedNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      const from = location.state?.from;
      navigate(from && from !== '/login' ? from : '/', { replace: true });
    } catch (err) {
      setError(friendlyAuthError(err.code));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
        <div>
          <p className={`text-xs font-semibold tracking-[0.14em] uppercase ${IS_ASSETS ? 'text-teal-300' : 'text-pink-300'}`}>{IS_ASSETS ? 'IT staff access' : 'Welcome back'}</p>
          <h2 className="mt-1 text-2xl font-semibold text-white">{IS_ASSETS ? 'Sign in to Asset Inventory' : 'Sign in to your account'}</h2>
          <p className="mt-1 text-sm text-slate-400">{IS_ASSETS ? 'Use your SysEze staff email and password.' : 'Use the email and password you registered with.'}</p>
        </div>

        <AuthField label="Email">
          <input
            type="email"
            autoComplete="username"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => { setEmail(e.target.value); clearDeactivatedNotice(); }}
            className={authInput}
          />
        </AuthField>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-sm font-medium text-slate-300">
            <label htmlFor="login-password">Password</label>
            <Link to="/forgot-password" className={`text-xs font-medium ${IS_ASSETS ? 'text-teal-300 hover:text-teal-200' : 'text-brand-400 hover:text-brand-300'}`}>Forgot password?</Link>
          </div>
          <PasswordInput id="login-password" value={password} onChange={(e) => setPassword(e.target.value)} className={authInput} />
        </div>

        {deactivatedNotice && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
            Your account has been deactivated. Contact your IT administrator if you think this is a mistake.
          </p>
        )}
        {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">{error}</p>}

        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>

        {IS_ASSETS ? (
          <p className="text-center text-xs text-slate-500">
            Need IT help?{' '}
            <a href={ticketingUrl('/login')} className="font-medium text-teal-300 hover:text-teal-200">Raise a request on the Service Desk &rarr;</a>
          </p>
        ) : (
          <p className="text-center text-xs text-slate-500">
            New here? <Link to="/register" className="font-medium text-brand-400 hover:text-brand-300">Create an account</Link>
          </p>
        )}
      </form>
    </AuthLayout>
  );
}
