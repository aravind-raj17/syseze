import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { auth } from '../firebase';
import { validatePassword } from '../roleConstants';
import AuthLayout, { AuthField, authButton, authInput } from './AuthLayout';
import PasswordInput from './PasswordInput';

// Landing page for the reset link in our own password-reset email
// (/reset-password?oobCode=...). Replaces Firebase's default handler page.
export default function ResetPassword() {
  const [params] = useSearchParams();
  const code = params.get('oobCode') || '';
  const [email, setEmail] = useState(undefined); // undefined = checking, null = invalid
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!code) { setEmail(null); return; }
    verifyPasswordResetCode(auth, code).then(setEmail).catch(() => setEmail(null));
  }, [code]);

  const submit = async (e) => {
    e.preventDefault();
    const pwErr = validatePassword(password);
    if (pwErr) return setError(pwErr);
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await confirmPasswordReset(auth, code, password);
      setDone(true);
    } catch (err) {
      setError(err?.code === 'auth/weak-password'
        ? 'That password is too weak. Use at least 10 characters with letters and numbers.'
        : 'This link has expired or was already used. Please request a new one.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      {email === undefined && <p className="text-sm text-slate-400">Checking your link…</p>}

      {email === null && (
        <div className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold text-white">This link has expired</h2>
          <p className="text-sm text-slate-400">Password reset links work once and expire after an hour. Request a new one and use the latest email.</p>
          <Link to="/forgot-password" className={`${authButton} text-center`}>Send a new link</Link>
        </div>
      )}

      {email && done && (
        <div className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold text-white">Password updated</h2>
          <p className="text-sm text-slate-400">You can now sign in with your new password.</p>
          <Link to="/login" className={`${authButton} text-center`}>Sign in</Link>
        </div>
      )}

      {email && !done && (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">Reset password</p>
            <h2 className="mt-1 text-2xl font-semibold text-white">Choose a new password</h2>
            <p className="mt-1 text-sm text-slate-400">For {email}</p>
          </div>
          <AuthField label="New password">
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} className={authInput} autoComplete="new-password" showStrength />
          </AuthField>
          <AuthField label="Confirm new password">
            <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} className={authInput} autoComplete="new-password" />
          </AuthField>
          <p className="-mt-2 text-xs text-slate-500">At least 10 characters, with letters and numbers.</p>
          {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">{error}</p>}
          <button type="submit" disabled={busy} className={authButton}>{busy ? 'Saving…' : 'Save new password'}</button>
        </form>
      )}
    </AuthLayout>
  );
}
