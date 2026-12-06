import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { createTicket } from '../../lib/tickets';
import { CATEGORY_META, TICKET_CATEGORIES, ticketRef } from '../../ticketConstants';
import Icon from '../../components/ui/Icon';

const URGENCY = [
  { value: 'Low', label: 'It can wait', hint: 'A minor annoyance' },
  { value: 'Medium', label: 'Soon, please', hint: 'Slowing me down' },
  { value: 'High', label: 'Urgent', hint: 'I can’t work' },
];
const IMPACT = [
  { value: 'Low', label: 'Just me' },
  { value: 'Medium', label: 'My team' },
  { value: 'High', label: 'Whole office' },
];

function Choice({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-xl border p-3 text-left text-sm transition ${
        active
          ? 'border-brand-500 bg-brand-50 ring-4 ring-brand-100 dark:border-brand-400 dark:bg-brand-500/10 dark:ring-brand-500/20'
          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
      }`}
    >
      {children}
    </button>
  );
}

export default function PortalNewTicket() {
  const { me, clientId } = useAuth();
  const navigate = useNavigate();
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState('Medium');
  const [impact, setImpact] = useState('Low');
  const [location, setLocation] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (!category) return setError('Choose what the problem is about.');
    if (title.trim().length < 4) return setError('Give your request a short title.');
    if (description.trim().length < 10) return setError('Please describe the problem in a little more detail.');
    setSaving(true);
    setError('');
    try {
      const id = await createTicket(
        {
          title, description, category, urgency, impact, location,
          clientId, type: category === 'Hardware' || category === 'Software' ? 'Request' : 'Incident',
          source: 'Portal', assetId: '', dueDate: '', assignedTo: '', observers: '',
        },
        me,
      );
      setCreated(id);
    } catch {
      setError('We could not submit your request. Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-5 px-4 py-16 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 ring-8 ring-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/5">
          <Icon name="check" className="h-8 w-8" strokeWidth={2.5} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Request submitted</h1>
          <p className="mt-2 text-slate-500 dark:text-slate-400">
            Your reference is <strong className="text-slate-900 dark:text-white">{ticketRef(created)}</strong>. It has been sent to your IT technician,
            and we will email you as it progresses.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className="btn btn-primary" onClick={() => navigate(`/portal/tickets/${created}`)}>View request</button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/portal')}>Back to my requests</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6" noValidate>
      <div>
        <button type="button" onClick={() => navigate('/portal')} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
          <Icon name="chevronLeft" className="h-4 w-4" /> My requests
        </button>
        <h1 className="page-title">Report an issue</h1>
        <p className="page-subtitle">A few quick details help us fix it faster.</p>
      </div>

      <section className="card flex flex-col gap-4 p-5 sm:p-6">
        <p className="text-sm font-semibold text-slate-900 dark:text-white"><span className="text-brand-600">1.</span> What is it about?</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {TICKET_CATEGORIES.map((c) => (
            <Choice key={c} active={category === c} onClick={() => setCategory(c)}>
              <span className="text-2xl">{CATEGORY_META[c].emoji}</span>
              <span className="mt-1 block font-medium text-slate-900 dark:text-white">{c}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{CATEGORY_META[c].hint}</span>
            </Choice>
          ))}
        </div>
        {category === 'Hardware' && (
          <p className="flex items-start gap-2 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:bg-sky-500/10 dark:text-sky-200">
            <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
            If a part needs replacing (for example a battery), we will send the cost to your manager for approval before ordering.
          </p>
        )}
      </section>

      <section className="card flex flex-col gap-4 p-5 sm:p-6">
        <p className="text-sm font-semibold text-slate-900 dark:text-white"><span className="text-brand-600">2.</span> Tell us what is happening</p>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          Short title
          <input className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Laptop battery drains in an hour" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          Details
          <textarea rows={5} className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What happened? When did it start? Any error messages? What have you tried?" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span>Where are you? <span className="font-normal text-slate-400">(optional)</span></span>
          <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Office / floor / desk, or ‘working from home’" />
        </label>
      </section>

      <section className="card flex flex-col gap-4 p-5 sm:p-6">
        <p className="text-sm font-semibold text-slate-900 dark:text-white"><span className="text-brand-600">3.</span> How urgent is it?</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {URGENCY.map((u) => (
            <Choice key={u.value} active={urgency === u.value} onClick={() => setUrgency(u.value)}>
              <span className="block font-medium text-slate-900 dark:text-white">{u.label}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{u.hint}</span>
            </Choice>
          ))}
        </div>
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Who is affected?</p>
        <div className="grid grid-cols-3 gap-3">
          {IMPACT.map((i) => (
            <Choice key={i.value} active={impact === i.value} onClick={() => setImpact(i.value)}>
              <span className="block text-center font-medium text-slate-900 dark:text-white">{i.label}</span>
            </Choice>
          ))}
        </div>
      </section>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{error}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/portal')}>Cancel</button>
        <button type="submit" disabled={saving} className="btn btn-primary px-5">
          <Icon name="send" className="h-4 w-4" /> {saving ? 'Submitting…' : 'Submit request'}
        </button>
      </div>
    </form>
  );
}
