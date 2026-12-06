import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { changeOwnPassword, updateOwnProfile } from '../lib/users';
import { validatePassword } from '../roleConstants';
import { friendlyAuthError } from '../auth/Login';
import Avatar from '../components/ui/Avatar';
import { useToast } from '../components/ui/Toast';

export default function Account() {
  const { me, userDoc, roleLabel } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(userDoc?.name || '');
  const [phone, setPhone] = useState(userDoc?.phone || '');
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwError, setPwError] = useState('');
  const [busy, setBusy] = useState(false);

  const saveProfile = async () => {
    if (!name.trim()) return toast('Name cannot be empty.', 'error');
    try {
      await updateOwnProfile(me.id, { name: name.trim(), phone: phone.trim() });
      toast('Profile updated.');
    } catch {
      toast('Could not update your profile.', 'error');
    }
  };

  const savePassword = async () => {
    const err = validatePassword(pw);
    if (!current) return setPwError('Enter your current password.');
    if (err) return setPwError(err);
    if (pw !== confirm) return setPwError('The new passwords do not match.');
    setBusy(true);
    setPwError('');
    try {
      await changeOwnPassword(current, pw);
      setCurrent('');
      setPw('');
      setConfirm('');
      toast('Password changed.');
    } catch (e) {
      setPwError(friendlyAuthError(e.code));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page max-w-[760px]">
      <div className="flex items-center gap-4">
        <Avatar name={me.name} size="lg" />
        <div>
          <h1 className="page-title">My account</h1>
          <p className="page-subtitle">{me.email} · {roleLabel}</p>
        </div>
      </div>

      <section className="card flex flex-col gap-4 p-6">
        <h2 className="font-semibold text-slate-900 dark:text-white">Profile</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Full name<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Phone<input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        </div>
        <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={saveProfile}>Save profile</button></div>
      </section>

      <section className="card flex flex-col gap-4 p-6">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">Change password</h2>
          <p className="text-sm text-slate-500">At least 10 characters with letters and numbers. Never share it with anyone — IT staff will never ask for it.</p>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Current password<input type="password" autoComplete="current-password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">New password<input type="password" autoComplete="new-password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Confirm new password<input type="password" autoComplete="new-password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        </div>
        {pwError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{pwError}</p>}
        <div className="flex justify-end"><button type="button" className="btn btn-primary" disabled={busy} onClick={savePassword}>{busy ? 'Updating…' : 'Update password'}</button></div>
      </section>
    </div>
  );
}
