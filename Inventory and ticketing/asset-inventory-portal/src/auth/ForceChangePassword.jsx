import { useState } from 'react';
import { useAuth } from './AuthContext';
import { changeOwnPassword } from '../lib/users';
import { validatePassword } from '../roleConstants';
import AuthLayout, { AuthField, authButton, authInput } from './AuthLayout';
import PasswordInput from './PasswordInput';
import { friendlyAuthError } from './Login';

// Shown instead of the app when an admin/technician has set a temporary
// password: the user must choose their own before going any further.
export default function ForceChangePassword() {
  const { me, logout } = useAuth();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const err = validatePassword(pw);
    if (err) return setError(err);
    if (pw !== confirm) return setError('The two passwords do not match.');
    setSaving(true);
    setError('');
    try {
      await changeOwnPassword(null, pw);
    } catch (e2) {
      setError(e2.code ? friendlyAuthError(e2.code) : 'Could not update your password. Please try again.');
      setSaving(false);
    }
  };

  return (
    <AuthLayout>
      <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
        <div>
          <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">One more step</p>
          <h2 className="mt-1 text-2xl font-semibold text-white">Choose your own password</h2>
          <p className="mt-1 text-sm text-slate-400">
            Hi {me?.name?.split(' ')[0]} — you signed in with a temporary password. Please set a private password that only you know.
          </p>
        </div>
        <AuthField label="New password">
          <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} className={authInput} autoComplete="new-password" showStrength />
        </AuthField>
        <AuthField label="Confirm new password">
          <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} className={authInput} autoComplete="new-password" />
        </AuthField>
        {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
        <button type="submit" disabled={saving} className={authButton}>{saving ? 'Saving…' : 'Save and continue'}</button>
        <button type="button" onClick={logout} className="text-sm text-slate-400 hover:text-white">Sign out</button>
      </form>
    </AuthLayout>
  );
}
