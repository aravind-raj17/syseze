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
const ONBOARDING = 'New Staff Onboarding';
const EQUIPMENT = ['Laptop', 'Desktop', 'Monitor', 'Keyboard & mouse', 'Headset', 'Docking station', 'Mobile phone'];
const ACCOUNTS = ['Email account (Microsoft 365)', 'Microsoft Office apps', 'Microsoft Teams', 'Shared drives / folders', 'VPN / remote access', 'Printer access', 'Accounting / ERP system'];
const EMPTY_ONBOARDING = {
  fullName: '', jobTitle: '', department: '', startDate: '', manager: '', employmentType: 'Full-time',
  workLocation: 'Office', equipment: ['Laptop'], accounts: ['Email account (Microsoft 365)', 'Microsoft Office apps', 'Microsoft Teams'],
  software: '', access: '', notes: '',
};

function onboardingText(o) {
  const lines = [
    `New joiner: ${o.fullName}`,
    `Job title: ${o.jobTitle}`,
    o.department && `Department: ${o.department}`,
    `Start date: ${o.startDate}`,
    o.manager && `Reporting manager: ${o.manager}`,
    `Employment type: ${o.employmentType}`,
    `Work location: ${o.workLocation}`,
    '',
    `Equipment needed: ${o.equipment.length ? o.equipment.join(', ') : 'None'}`,
    `Accounts needed: ${o.accounts.length ? o.accounts.join(', ') : 'None'}`,
    o.software && `Other software: ${o.software}`,
    o.access && `Systems / folders to access: ${o.access}`,
    o.notes && `\nNotes: ${o.notes}`,
  ];
  return lines.filter((l) => typeof l === 'string').join('\n').replace(/\n{3,}/g, '\n\n');
}

function Checks({ options, value, onChange }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map((o) => (
        <label key={o} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-300">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={value.includes(o)}
            onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))} />
          {o}
        </label>
      ))}
    </div>
  );
}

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
  const [onb, setOnb] = useState(EMPTY_ONBOARDING);
  const isOnboarding = category === ONBOARDING;
  const setO = (k) => (e) => setOnb((o) => ({ ...o, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!category) return setError('Choose what the problem is about.');
    let values;
    if (isOnboarding) {
      if (!onb.fullName.trim() || !onb.jobTitle.trim() || !onb.startDate) return setError('Enter the new joiner’s name, job title and start date.');
      const o = Object.fromEntries(Object.entries(onb).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
      const daysAway = (new Date(o.startDate).getTime() - Date.now()) / 86400000;
      values = {
        title: `New joiner: ${o.fullName} (${o.jobTitle}) — starts ${o.startDate}`.slice(0, 200),
        description: onboardingText(o),
        category, urgency: daysAway <= 3 ? 'High' : 'Medium', impact: 'Low', location: o.workLocation,
        clientId, type: 'Request', source: 'Portal', assetId: '', dueDate: o.startDate, assignedTo: '', observers: '',
        onboarding: o,
      };
    } else {
      if (title.trim().length < 4) return setError('Give your request a short title.');
      if (description.trim().length < 10) return setError('Please describe the problem in a little more detail.');
      values = {
        title, description, category, urgency, impact, location,
        clientId, type: category === 'Hardware' || category === 'Software' ? 'Request' : 'Incident',
        source: 'Portal', assetId: '', dueDate: '', assignedTo: '', observers: '',
      };
    }
    setSaving(true);
    setError('');
    try {
      const id = await createTicket(values, me);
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
        <h1 className="page-title">Report an issue or make a request</h1>
        <p className="page-subtitle">A few quick details help us sort it out faster.</p>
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
            If a part needs replacing (for example a battery), we will send the cost to your business sponsor for approval before ordering.
          </p>
        )}
        {isOnboarding && (
          <p className="flex items-start gap-2 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:bg-sky-500/10 dark:text-sky-200">
            <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
            Tell us about the new joiner and what they need. We will prepare everything and send any costs to your business sponsor for approval.
          </p>
        )}
      </section>

      {isOnboarding && (
        <section className="card flex flex-col gap-5 p-5 sm:p-6">
          <p className="text-sm font-semibold text-slate-900 dark:text-white"><span className="text-brand-600">2.</span> About the new joiner</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Full name *<input className="input" value={onb.fullName} onChange={setO('fullName')} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Job title *<input className="input" value={onb.jobTitle} onChange={setO('jobTitle')} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Department<input className="input" value={onb.department} onChange={setO('department')} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Start date *<input type="date" className="input" value={onb.startDate} onChange={setO('startDate')} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Reporting manager<input className="input" value={onb.manager} onChange={setO('manager')} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Employment
                <select className="input" value={onb.employmentType} onChange={setO('employmentType')}>{['Full-time', 'Part-time', 'Contract', 'Intern'].map((x) => <option key={x}>{x}</option>)}</select>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Works from
                <select className="input" value={onb.workLocation} onChange={setO('workLocation')}>{['Office', 'Remote', 'Hybrid'].map((x) => <option key={x}>{x}</option>)}</select>
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Equipment needed</p>
            <Checks options={EQUIPMENT} value={onb.equipment} onChange={(v) => setOnb((o) => ({ ...o, equipment: v }))} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Accounts &amp; access</p>
            <Checks options={ACCOUNTS} value={onb.accounts} onChange={(v) => setOnb((o) => ({ ...o, accounts: v }))} />
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>Other software needed <span className="font-normal text-slate-400">(optional)</span></span>
            <input className="input" value={onb.software} onChange={setO('software')} placeholder="e.g. Adobe Acrobat, AutoCAD, Zoom" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>Systems, folders or mailing lists to access <span className="font-normal text-slate-400">(optional)</span></span>
            <input className="input" value={onb.access} onChange={setO('access')} placeholder="e.g. Finance shared drive, sales@ mailbox" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            <span>Anything else we should know? <span className="font-normal text-slate-400">(optional)</span></span>
            <textarea rows={3} className="input" value={onb.notes} onChange={setO('notes')} />
          </label>
        </section>
      )}

      {!isOnboarding && (
      <>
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
      </>
      )}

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
