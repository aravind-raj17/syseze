import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getRegistrationLink } from '../lib/settings';
import { registerClientUser } from '../lib/users';
import { validatePassword } from '../roleConstants';
import { useAuth } from './AuthContext';
import AuthLayout, { AuthField, authButton, authInput } from './AuthLayout';
import PasswordInput from './PasswordInput';
import { friendlyAuthError } from './Login';
import { callApi } from '../lib/api';

// Self-registration for client users.
//   /register          open sign-up: the person types their company name and
//                      the server matches it to one of our companies (or
//                      leaves the account pending for an admin).
//   /register/<token>  company invite link: the token decides the company.
export default function Register() {
  const { token } = useParams();
  return token ? <InviteRegister token={token} /> : <OpenRegister />;
}

function OpenRegister() {
  const navigate = useNavigate();
  const { currentUser, login } = useAuth();
  const [values, setValues] = useState({ name: '', email: '', company: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!values.name.trim()) return setError('Enter your full name.');
    if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) return setError('Enter a valid email address.');
    if (values.company.trim().length < 2) return setError('Enter the name of the company you work for.');
    const pwErr = validatePassword(values.password);
    if (pwErr) return setError(pwErr);
    if (values.password !== values.confirm) return setError('The two passwords do not match.');
    setError('');
    setSubmitting(true);
    const email = values.email.trim().toLowerCase();
    try {
      await callApi('register', {
        name: values.name.trim(),
        email,
        company: values.company.trim(),
        phone: values.phone.trim(),
        password: values.password,
      }, { auth: false });
    } catch (err) {
      setError(err.message || 'We could not create your account. Please try again.');
      setSubmitting(false);
      return;
    }
    try {
      await login(email, values.password);
      navigate('/', { replace: true });
    } catch {
      navigate('/login', { replace: true });
    }
  };

  if (currentUser && !submitting) {
    return (
      <AuthLayout>
        <div className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold text-white">You are already signed in</h2>
          <p className="text-sm text-slate-400">Sign out first if you want to register a different account.</p>
          <Link to="/" className={`${authButton} text-center`}>Go to the portal</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div>
          <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">Create your account</p>
          <h2 className="mt-1 text-2xl font-semibold text-white">Register for IT support</h2>
          <p className="mt-1 text-sm text-slate-400">Register once, then raise and track IT requests any time.</p>
        </div>

        <AuthField label="Full name">
          <input autoComplete="name" value={values.name} onChange={set('name')} className={authInput} placeholder="e.g. Priya Sharma" />
        </AuthField>
        <AuthField label="Work email">
          <input type="email" autoComplete="email" value={values.email} onChange={set('email')} className={authInput} placeholder="you@company.com" />
        </AuthField>
        <AuthField label="Company name" hint="The company you work for — e.g. ARP Advisory or CMART Solutions.">
          <input autoComplete="organization" value={values.company} onChange={set('company')} className={authInput} placeholder="Your company" />
        </AuthField>
        <AuthField label="Phone (optional)">
          <input type="tel" autoComplete="tel" value={values.phone} onChange={set('phone')} className={authInput} placeholder="+60 12 345 6789" />
        </AuthField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AuthField label="Password">
            <PasswordInput value={values.password} onChange={set('password')} className={authInput} autoComplete="new-password" showStrength />
          </AuthField>
          <AuthField label="Confirm password">
            <PasswordInput value={values.confirm} onChange={set('confirm')} className={authInput} autoComplete="new-password" />
          </AuthField>
        </div>
        <p className="-mt-2 text-xs text-slate-500">At least 10 characters, with letters and numbers. Only you will know it.</p>

        {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">{error}</p>}

        <button type="submit" disabled={submitting} className={authButton}>
          {submitting ? 'Creating your account…' : 'Create account'}
        </button>
        <p className="text-center text-sm text-slate-400">
          Already registered? <Link to="/login" className="font-medium text-brand-400 hover:text-brand-300">Sign in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}

function InviteRegister({ token }) {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [link, setLink] = useState(undefined); // undefined = loading, null = invalid
  const [values, setValues] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setLink(null);
      return undefined;
    }
    getRegistrationLink(token).then((l) => !cancelled && setLink(l && l.active ? l : null));
    return () => { cancelled = true; };
  }, [token]);

  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!values.name.trim()) return setError('Enter your full name.');
    if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) return setError('Enter a valid work email address.');
    const pwErr = validatePassword(values.password);
    if (pwErr) return setError(pwErr);
    if (values.password !== values.confirm) return setError('The two passwords do not match.');
    if (!agree) return setError('Please confirm that you are an employee of this company.');
    setError('');
    setSubmitting(true);
    try {
      await registerClientUser({
        name: values.name.trim(),
        email: values.email.trim().toLowerCase(),
        phone: values.phone.trim(),
        password: values.password,
        token,
        clientId: link.clientId,
      });
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err.code ? friendlyAuthError(err.code) : 'We could not create your account. The registration link may have expired — please ask your IT administrator for a new one.');
      setSubmitting(false);
    }
  };

  if (currentUser && !submitting) {
    return (
      <AuthLayout>
        <div className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold text-white">You are already signed in</h2>
          <p className="text-sm text-slate-400">Sign out first if you want to register a different account.</p>
          <Link to="/" className={`${authButton} text-center`}>Go to the portal</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      {link === undefined && <p className="text-sm text-slate-400">Checking your registration link…</p>}

      {link === null && (
        <div className="flex flex-col gap-4">
          <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">Registration</p>
          <h2 className="text-2xl font-semibold text-white">This link isn&rsquo;t valid</h2>
          <p className="text-sm text-slate-400">
            Registration is by invitation only. The link may be incomplete, disabled or replaced by a newer one.
            Please ask your IT administrator for your company&rsquo;s current registration link.
          </p>
          <Link to="/login" className={`${authButton} text-center`}>Back to sign in</Link>
        </div>
      )}

      {link && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">Create your account</p>
            <h2 className="mt-1 text-2xl font-semibold text-white">Join {link.clientName}</h2>
            <p className="mt-1 text-sm text-slate-400">Register once, then raise and track IT requests any time.</p>
          </div>

          <AuthField label="Full name">
            <input autoComplete="name" value={values.name} onChange={set('name')} className={authInput} placeholder="e.g. Priya Sharma" />
          </AuthField>
          <AuthField label="Work email">
            <input type="email" autoComplete="email" value={values.email} onChange={set('email')} className={authInput} placeholder="you@company.com" />
          </AuthField>
          <AuthField label="Phone (optional)" hint="Helps your technician reach you quickly.">
            <input type="tel" autoComplete="tel" value={values.phone} onChange={set('phone')} className={authInput} placeholder="+60 12 345 6789" />
          </AuthField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <AuthField label="Password">
              <PasswordInput value={values.password} onChange={set('password')} className={authInput} autoComplete="new-password" showStrength />
            </AuthField>
            <AuthField label="Confirm password">
              <PasswordInput value={values.confirm} onChange={set('confirm')} className={authInput} autoComplete="new-password" />
            </AuthField>
          </div>
          <p className="-mt-2 text-xs text-slate-500">At least 10 characters, with letters and numbers. Only you will know it.</p>

          <label className="flex items-start gap-2 text-sm text-slate-300">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 rounded accent-pink-500" />
            I confirm I work for {link.clientName} and will keep my login private.
          </label>

          {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">{error}</p>}

          <button type="submit" disabled={submitting} className={authButton}>
            {submitting ? 'Creating your account…' : 'Create account'}
          </button>
          <p className="text-center text-sm text-slate-400">
            Already registered? <Link to="/login" className="font-medium text-brand-400 hover:text-brand-300">Sign in</Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
