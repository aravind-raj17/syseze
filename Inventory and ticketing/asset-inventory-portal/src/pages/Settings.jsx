import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useStaffUsers } from '../hooks/useUsers';
import { useTicketSettings } from '../hooks/useTicketSettings';
import { saveTicketSettings } from '../lib/settings';
import { apiHealth } from '../lib/api';
import { CURRENCIES } from '../ticketConstants';
import Icon from '../components/ui/Icon';
import EmailTicketsSettings from '../components/EmailTicketsSettings';
import ResetTicketsSection from '../components/ResetTicketsSection';
import { useToast } from '../components/ui/Toast';

function StatusRow({ ok, label, help }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${ok === undefined ? 'bg-slate-100 text-slate-400 dark:bg-slate-800' : ok ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300'}`}>
        <Icon name={ok === undefined ? 'clock' : ok ? 'check' : 'alert'} className="h-3.5 w-3.5" strokeWidth={2.5} />
      </span>
      <div>
        <p className="text-sm font-medium text-slate-900 dark:text-white">{label}</p>
        {help && <p className="text-xs text-slate-500 dark:text-slate-400">{help}</p>}
      </div>
    </div>
  );
}

export default function Settings() {
  const { me, isAdmin } = useAuth();
  const toast = useToast();
  const { staff } = useStaffUsers();
  const { settings, loading } = useTicketSettings();
  const [assignee, setAssignee] = useState('');
  const [currency, setCurrency] = useState('MYR');
  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    if (!loading) {
      setAssignee(settings.defaultAssigneeEmail || '');
      setCurrency(settings.currency || 'MYR');
    }
  }, [loading, settings]);

  useEffect(() => {
    apiHealth().then(setHealth);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const person = staff.find((s) => s.email === assignee);
      await saveTicketSettings({
        defaultAssigneeEmail: assignee,
        defaultAssigneeName: person?.name || '',
        defaultAssigneeUid: person?.id || '',
        currency,
      }, me.email);
      toast('Settings saved.');
    } catch {
      toast('Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page max-w-[900px]">
      <div>
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">How tickets are routed, and the health of email and security features.</p>
      </div>

      <section className="card flex flex-col gap-5 p-6">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">Automatic assignment</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Every new ticket is assigned automatically. A company can have its own technician (set it on the Companies page); otherwise tickets go to the default technician below.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            Default technician
            <select className="input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">— Leave unassigned —</option>
              {staff.map((s) => <option key={s.id} value={s.email}>{s.name} ({s.email})</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            Default currency for approvals
            <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>
        {!assignee && !loading && (
          <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            <Icon name="alert" className="h-4 w-4" /> No default technician — new tickets will sit in “Unassigned”.
          </p>
        )}
        <div className="flex justify-end">
          <button type="button" className="btn btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save settings'}</button>
        </div>
      </section>

      {isAdmin && <EmailTicketsSettings settings={settings} loading={loading} me={me} />}

      {isAdmin && <ResetTicketsSection />}

      <section className="card p-6">
        <h2 className="font-semibold text-slate-900 dark:text-white">Email &amp; server features</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">Notification emails, approval emails, temporary passwords and login lockouts use the server API.</p>
        <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          <StatusRow ok={health ? health.ok : undefined} label="Server API reachable" help={health && !health.ok ? 'The PHP API did not respond. Tickets still work; emails will not be sent.' : undefined} />
          <StatusRow ok={health ? !!health.email : undefined} label={health?.emailVia === 'microsoft365' ? 'Outgoing email configured (Microsoft 365)' : 'Outgoing email configured'} help="Needed for ticket notifications, approval emails and feedback requests." />
          <StatusRow ok={health ? !!health.admin : undefined} label="Firebase service account configured" help="Needed for temporary passwords, disabling logins and approval notifications." />
          <StatusRow ok={health ? !!health.adminReport : undefined} label="Monthly report recipient set" help="ADMIN_REPORT_EMAIL in the server .env receives the per-company monthly ticket report." />
        </div>
      </section>

      <section className="card p-6">
        <h2 className="font-semibold text-slate-900 dark:text-white">Security in place</h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 text-sm text-slate-600 sm:grid-cols-2 dark:text-slate-300">
          {[
            'Role-based access enforced in the database rules',
            'Client users see only their own tickets',
            'Registration only through company invite links',
            'Strong password policy + forced change of temporary passwords',
            'Deactivated users are locked out instantly',
            'Automatic sign-out after inactivity',
            'Tamper-proof audit log of security events',
            'Strict browser security headers (CSP, HSTS, anti-framing)',
          ].map((t) => (
            <li key={t} className="flex items-start gap-2"><Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />{t}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
