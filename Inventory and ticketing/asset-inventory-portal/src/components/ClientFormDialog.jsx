import { useEffect, useState } from 'react';
import { useStaffUsers } from '../hooks/useUsers';
import Modal from './ui/Modal';

// Personal mail providers can never be a company domain (anyone can sign up).
const FREE_MAIL = ['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'passmail.net', 'gmx.com', 'zoho.com', 'yandex.com', 'mail.com', 'msn.com'];
const DOMAIN_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** "Acme.com, @acme.com.my" -> { list: ['acme.com', 'acme.com.my'], bad: [] } */
function parseDomains(text) {
  const list = [];
  const bad = [];
  for (const raw of (text || '').toLowerCase().split(/[\s,;]+/).filter(Boolean)) {
    const d = raw.replace(/^@/, '');
    if (!DOMAIN_RE.test(d) || FREE_MAIL.includes(d)) bad.push(raw);
    else if (!list.includes(d)) list.push(d);
  }
  return { list, bad };
}

export default function ClientFormDialog({ open, title, initialValues, saving, onSave, onClose }) {
  const [values, setValues] = useState(initialValues);
  const [error, setError] = useState('');
  const { staff } = useStaffUsers();

  // Reset only when the dialog opens — the parent re-renders on every live
  // Firestore update and would otherwise wipe what the user is typing.
  useEffect(() => {
    if (open) {
      setValues(initialValues);
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  const handleSave = () => {
    if (!values.name.trim() || !values.code.trim()) return setError('Company name and code are required.');
    if (values.approverEmail && !/^\S+@\S+\.\S+$/.test(values.approverEmail.trim())) return setError('Approver email looks invalid.');
    const domains = parseDomains(values.emailDomains);
    if (domains.bad.length) return setError(`These can't be used as company email domains: ${domains.bad.join(', ')}. Use the company's own domain, e.g. acme.com (not Gmail, Outlook.com and similar).`);
    const person = staff.find((s) => s.email === values.defaultAssigneeEmail);
    onSave({
      ...values,
      defaultAssigneeEmail: values.defaultAssigneeEmail || '',
      defaultAssigneeName: person?.name || '',
      approverEmail: (values.approverEmail || '').trim().toLowerCase(),
      emailDomains: domains.list.join(', '),
    });
  };

  return (
    <Modal
      open={open}
      size="lg"
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button type="button" onClick={handleSave} disabled={saving} className="btn btn-primary">{saving ? 'Saving…' : 'Save company'}</button>
        </>
      }
    >
      {values && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
            <Field label="Company name *"><input className="input" value={values.name} onChange={set('name')} /></Field>
            <Field label="Code *"><input className="input" placeholder="e.g. CMAT" value={values.code} onChange={set('code')} /></Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Contact person"><input className="input" value={values.contactPerson} onChange={set('contactPerson')} /></Field>
            <Field label="Contact email" hint="Receives the monthly asset & support report."><input type="email" className="input" value={values.contactEmail} onChange={set('contactEmail')} /></Field>
          </div>
          <Field label="Address"><input className="input" value={values.address} onChange={set('address')} /></Field>
          <Field label="Other names people use" hint="Comma-separated. When someone signs up and types any of these (or the name/code above) as their company, they are added to this company automatically. Spelling variations and “Pvt Ltd / Sdn Bhd” are handled for you.">
            <input className="input" placeholder="e.g. ARP, ARP Advisory, ARP Advisory Private Limited" value={values.aliases || ''} onChange={set('aliases')} />
          </Field>

          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Ticket routing &amp; approvals</p>
            <div className="mt-3 flex flex-col gap-3">
              <Field label="Technician for this company" hint="New tickets from this company are assigned here. Leave on default to use the global setting.">
                <select className="input" value={values.defaultAssigneeEmail || ''} onChange={set('defaultAssigneeEmail')}>
                  <option value="">Use the default technician (Settings)</option>
                  {staff.map((s) => <option key={s.id} value={s.email}>{s.name} ({s.email})</option>)}
                </select>
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Approver name" hint="Who signs off on costs (e.g. office manager)."><input className="input" value={values.approverName || ''} onChange={set('approverName')} /></Field>
                <Field label="Approver email"><input type="email" className="input" value={values.approverEmail || ''} onChange={set('approverEmail')} /></Field>
              </div>
              <Field label="Email domains" hint="Comma-separated. Emails to IT support from these domains become tickets for this company automatically (when “Tickets from email” is on in Settings). People with a portal login for this company are recognised anyway.">
                <input className="input" placeholder="e.g. acme.com, acme.com.my" value={values.emailDomains || ''} onChange={set('emailDomains')} />
              </Field>
            </div>
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
        </div>
      )}
    </Modal>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}
