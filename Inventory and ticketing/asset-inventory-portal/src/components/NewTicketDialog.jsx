import { useEffect, useMemo, useState } from 'react';
import { useClients } from '../hooks/useClients';
import { useClientAssets } from '../hooks/useClientAssets';
import { useUsers } from '../hooks/useUsers';
import { useTicketSettings } from '../hooks/useTicketSettings';
import { useAuth } from '../auth/AuthContext';
import { createTicket } from '../lib/tickets';
import { resolveAutoAssignee } from '../lib/settings';
import { PERMISSIONS } from '../roleConstants';
import {
  TICKET_TYPE_INFO,
  TICKET_CATEGORIES,
  REQUEST_SOURCES,
  URGENCY_LEVELS,
  IMPACT_LEVELS,
  EMPTY_TICKET_FORM,
  computePriority,
} from '../ticketConstants';
import TicketPriorityBadge from './TicketPriorityBadge';
import Icon from './ui/Icon';

const STAFF = ['admin', 'agent', 'helpdesk', 'standard'];

// Staff-side ticket creation (phone calls, walk-ins, emails). Slide-over
// panel; the requester can be one of the company's registered users so the
// ticket also appears in their own portal.
export default function NewTicketDialog({ open, defaultClientId, onClose, onCreated }) {
  const { me, can } = useAuth();
  const { clients } = useClients();
  const { users } = useUsers();
  const { settings } = useTicketSettings();
  const [values, setValues] = useState(EMPTY_TICKET_FORM);
  const [requesterUid, setRequesterUid] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { assets } = useClientAssets(can(PERMISSIONS.INVENTORY) ? values.clientId : null);

  useEffect(() => {
    if (open) {
      setValues({ ...EMPTY_TICKET_FORM, clientId: defaultClientId || '', source: 'Phone' });
      setRequesterUid('');
      setError('');
    }
  }, [open, defaultClientId]);

  const staff = useMemo(() => users.filter((u) => STAFF.includes(u.role) && u.active !== false), [users]);
  const companyUsers = useMemo(
    () => users.filter((u) => ['client', 'manager'].includes(u.role) && u.clientId === values.clientId && u.active !== false),
    [users, values.clientId],
  );
  const client = clients.find((c) => c.id === values.clientId);
  const auto = resolveAutoAssignee(client, settings);

  if (!open) return null;

  const set = (field) => (e) => {
    const value = e.target.value;
    setValues((v) => (field === 'clientId' ? { ...v, clientId: value, assetId: '' } : { ...v, [field]: value }));
    if (field === 'clientId') setRequesterUid('');
  };

  const handleSave = async () => {
    if (!values.title.trim() || !values.clientId || !values.description.trim()) {
      setError('Title, company and description are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const requester = companyUsers.find((u) => u.id === requesterUid);
      const assignee = staff.find((s) => s.email === values.assignedTo);
      const ticketId = await createTicket(
        { ...values, assignedToName: assignee?.name || values.assignedTo },
        me,
        { requester: requester ? { id: requester.id, email: requester.email, name: requester.name } : undefined, client },
      );
      onCreated(ticketId);
    } catch {
      setError('Could not create the ticket. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const priority = computePriority(values.urgency, values.impact);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/50 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="animate-slide-in flex h-full w-full max-w-[520px] flex-col bg-white shadow-2xl dark:bg-slate-900" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">New ticket</h3>
            <p className="text-xs text-slate-500">Log a request received by phone, email or in person.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="btn btn-ghost p-1.5"><Icon name="x" className="h-5 w-5" /></button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
          <Field label="Company *">
            <select className="input" value={values.clientId} onChange={set('clientId')}>
              <option value="">Select company…</option>
              {clients.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </select>
          </Field>

          <Field label="Requester" hint={values.clientId && companyUsers.length === 0 ? 'No registered users for this company yet — the ticket will be logged under your name.' : 'Pick the employee so they can follow the ticket in their portal.'}>
            <select className="input" value={requesterUid} onChange={(e) => setRequesterUid(e.target.value)} disabled={!values.clientId}>
              <option value="">Myself ({me.name})</option>
              {companyUsers.map((u) => <option key={u.id} value={u.id}>{u.name} — {u.email}</option>)}
            </select>
          </Field>

          <Field label="Title *">
            <input className="input" placeholder="Short summary of the issue" value={values.title} onChange={set('title')} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select className="input" value={values.type} onChange={set('type')}>
                <option value="">Triage later</option>
                {TICKET_TYPE_INFO.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="Category">
              <select className="input" value={values.category} onChange={set('category')}>
                {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Description *">
            <textarea rows={4} className="input" placeholder="What's going on?" value={values.description} onChange={set('description')} />
          </Field>

          {can(PERMISSIONS.INVENTORY) && (
            <Field label="Related asset (optional)">
              <select className="input" value={values.assetId} onChange={set('assetId')} disabled={!values.clientId}>
                <option value="">No specific asset</option>
                {assets.map((a) => <option key={a.id} value={a.id}>{a.assetTag} — {[a.brand, a.model].filter(Boolean).join(' ')}</option>)}
              </select>
            </Field>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Urgency">
              <select className="input" value={values.urgency} onChange={set('urgency')}>
                {URGENCY_LEVELS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </Field>
            <Field label="Impact">
              <select className="input" value={values.impact} onChange={set('impact')}>
                {IMPACT_LEVELS.map((i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </Field>
          </div>
          <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">Priority: <TicketPriorityBadge priority={priority} /></div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Location">
              <input className="input" placeholder="Site / building" value={values.location} onChange={set('location')} />
            </Field>
            <Field label="Due date">
              <input type="date" className="input" value={values.dueDate} onChange={set('dueDate')} />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Source">
              <select className="input" value={values.source} onChange={set('source')}>
                {REQUEST_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Assign to">
              <select className="input" value={values.assignedTo} onChange={set('assignedTo')}>
                <option value="">Auto{auto.email ? ` (${auto.name})` : ' (unassigned)'}</option>
                {staff.map((s) => <option key={s.id} value={s.email}>{s.name}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Watchers (optional)" hint="Comma-separated emails to keep in the loop.">
            <input className="input" placeholder="manager@company.com" value={values.observers} onChange={set('observers')} />
          </Field>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button type="button" onClick={handleSave} disabled={saving} className="btn btn-primary">{saving ? 'Creating…' : 'Create ticket'}</button>
        </div>
      </div>
    </div>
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
