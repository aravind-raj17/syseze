import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './AuthContext';
import AuthLayout, { AuthField, authButton, authInput } from './AuthLayout';

export default function ForgotPassword() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await resetPassword(email.trim());
    } catch {
      // Deliberately ignored: we show the same message whether or not the
      // account exists, so this form can't be used to discover accounts.
    } finally {
      setSubmitting(false);
      setSent(true);
    }
  };

  return (
    <AuthLayout>
      {sent ? (
        <div className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold text-white">Check your inbox</h2>
          <p className="text-sm text-slate-300">
            If an account exists for <strong className="text-white">{email}</strong>, we have sent a link to reset your password.
            It can take a few minutes. Remember to check your spam or junk folder.
          </p>
          <p className="text-sm text-slate-400">Still stuck? Your IT technician can reset your password for you.</p>
          <Link to="/login" className={`${authButton} text-center`}>Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">Password help</p>
            <h2 className="mt-1 text-2xl font-semibold text-white">Reset your password</h2>
            <p className="mt-1 text-sm text-slate-400">Enter your email and we will send you a secure reset link.</p>
          </div>
          <AuthField label="Email">
            <input type="email" autoComplete="username" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className={authInput} />
          </AuthField>
          {error && <p className="text-sm text-red-300">{error}</p>}
          <button type="submit" disabled={submitting} className={authButton}>{submitting ? 'Sending…' : 'Send reset link'}</button>
          <Link to="/login" className="text-center text-sm text-brand-400 hover:text-brand-300">Back to sign in</Link>
        </form>
      )}
    </AuthLayout>
  );
}
