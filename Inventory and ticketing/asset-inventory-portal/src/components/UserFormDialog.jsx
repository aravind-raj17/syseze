import { useEffect, useState } from 'react';
import { ASSIGNABLE_ROLES, EMPTY_USER_FORM, ROLE_DEFS, roleHasCompany, validatePassword } from '../roleConstants';
import Modal from './ui/Modal';
import Icon from './ui/Icon';

export function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(14);
  crypto.getRandomValues(arr);
  let pw = Array.from(arr, (n) => alphabet[n % alphabet.length]).join('');
  if (!/\d/.test(pw)) pw = `${pw.slice(0, 12)}7${pw.slice(13)}`;
  return pw;
}

export function RolePicker({ value, onChange, roles = ASSIGNABLE_ROLES }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {roles.map((r) => (
        <button
          key={r}
          type="button"
          onClick={() => onChange(r)}
          aria-pressed={value === r}
          className={`rounded-xl border p-3 text-left transition ${value === r ? 'border-brand-500 bg-brand-50 ring-4 ring-brand-100 dark:bg-brand-500/10 dark:ring-brand-500/20' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'}`}
        >
          <span className="block text-sm font-semibold text-slate-900 dark:text-white">{ROLE_DEFS[r].label}</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">{ROLE_DEFS[r].description}</span>
        </button>
      ))}
    </div>
  );
}

export default function UserFormDialog({ open, saving, clients, onSave, onClose }) {
  const [values, setValues] = useState(EMPTY_USER_FORM);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setValues({ ...EMPTY_USER_FORM, password: generatePassword() });
      setError('');
    }
  }, [open]);

  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  const handleSave = async () => {
    if (!values.name.trim() || !values.email.trim()) return setError('Name and email are required.');
    const pwErr = validatePassword(values.password);
    if (pwErr) return setError(`Password: ${pwErr}`);
    if (roleHasCompany(values.role) && !values.clientId) return setError('Choose the company this user belongs to.');
    try {
      await onSave(values);
    } catch (err) {
      setError(friendlyError(err.code));
    }
  };

  return (
    <Modal
      open={open}
      size="lg"
      title="Create user"
      subtitle="They will be asked to choose their own password the first time they sign in."
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button type="button" onClick={handleSave} disabled={saving} className="btn btn-primary">{saving ? 'Creating…' : 'Create user'}</button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Full name *"><input className="input" value={values.name} onChange={set('name')} /></Field>
          <Field label="Email *"><input type="email" className="input" value={values.email} onChange={set('email')} /></Field>
        </div>
        <Field label="Temporary password *">
          <div className="flex gap-2">
            <input className="input font-mono" value={values.password} onChange={set('password')} />
            <button type="button" className="btn btn-secondary" onClick={() => setValues((v) => ({ ...v, password: generatePassword() }))} title="Generate">
              <Icon name="refresh" className="h-4 w-4" />
            </button>
          </div>
          <span className="text-xs font-normal text-slate-500">Share it with the user privately (e.g. phone or chat). It works only until they set their own.</span>
        </Field>
        <Field label="Role"><RolePicker value={values.role} onChange={(role) => setValues((v) => ({ ...v, role }))} /></Field>
        {roleHasCompany(values.role) && (
          <Field label="Company *">
            <select className="input" value={values.clientId} onChange={set('clientId')}>
              <option value="">Select company…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        {roleHasCompany(values.role) && (
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-600" checked={!!values.isSponsor} onChange={(e) => setValues((v) => ({ ...v, isSponsor: e.target.checked }))} />
              <span>
                <span className="block font-medium text-slate-900 dark:text-white">Business sponsor</span>
                <span className="block text-xs text-slate-500">Can approve requests for their company (purchases, software, onboarding). Suggested first when a technician asks for approval.</span>
              </span>
            </label>
        )}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
      </div>
    </Modal>
  );
}

function friendlyError(code) {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with that email already exists.';
    case 'auth/invalid-email':
      return 'That email address looks invalid.';
    case 'auth/weak-password':
      return 'Password is too weak.';
    default:
      return 'Something went wrong creating that user.';
  }
}

function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
      {label}
      {children}
    </label>
  );
}
