import { useCallback, useEffect, useMemo, useState } from 'react';
import { callApi } from '../lib/api';
import { saveTicketSettings } from '../lib/settings';
import { useClients } from '../hooks/useClients';
import Icon from './ui/Icon';
import { useToast } from './ui/Toast';

// Settings → "Tickets from email" (admins). Emails to the IT support mailbox
// become tickets (from company users or a company's email domains) and
// replies with [REF] in the subject are added to that ticket. The server
// reads the mailbox every 5 minutes (Hostinger cron job calling mail_poll).

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function EmailTicketsSettings({ settings, loading, me }) {
  const toast = useToast();
  const { clients } = useClients();
  const [on, setOn] = useState(false);
  const [mailbox, setMailbox] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!loading) {
      setOn(!!settings.emailToTicket);
      setMailbox(settings.supportMailbox || '');
    }
  }, [loading, settings]);

  const loadStatus = useCallback(() => callApi('inbox_status').then(setStatus).catch(() => setStatus(null)), []);
  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  // Which companies have domains, and any domain claimed twice (ignored).
  const { withDomains, clashes } = useMemo(() => {
    const owners = {};
    const list = [];
    for (const c of clients.filter((x) => x.active !== false)) {
      const ds = (c.emailDomains || '').split(/[\s,;]+/).filter(Boolean);
      if (ds.length) list.push({ name: c.name, domains: ds });
      ds.forEach((d) => { (owners[d] ||= []).push(c.name); });
    }
    return { withDomains: list, clashes: Object.entries(owners).filter(([, names]) => names.length > 1) };
  }, [clients]);

  const save = async () => {
    const mb = mailbox.trim().toLowerCase();
    if (on && !/^\S+@\S+\.\S+$/.test(mb)) return toast('Enter the IT support mailbox address.', 'error');
    setSaving(true);
    try {
      await saveTicketSettings({ emailToTicket: on, supportMailbox: mb }, me.email);
      toast(on ? 'Tickets from email are on. New emails are checked every 5 minutes.' : 'Tickets from email are off.');
      setTimeout(loadStatus, 800);
    } catch {
      toast('Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  const checkNow = async () => {
    setChecking(true);
    try {
      const r = await callApi('mail_poll', {}, { auth: false });
      if (r.skipped === 'off') toast('Turn it on and save first.', 'error');
      else if (typeof r.skipped === 'string') toast('A check is already running. Try again in a minute.');
      else toast(`Checked: ${r.created} new ticket(s), ${r.replies} repl${r.replies === 1 ? 'y' : 'ies'}, ${r.skipped ?? 0} skipped.`);
    } catch (e) {
      toast(e.message || 'Could not read the mailbox.', 'error');
    } finally {
      setChecking(false);
      loadStatus();
    }
  };

  const dirty = !loading && (on !== !!settings.emailToTicket || mailbox.trim().toLowerCase() !== (settings.supportMailbox || ''));

  return (
    <section className="card flex flex-col gap-5 p-6">
      <div>
        <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><Icon name="mail" className="h-4 w-4" /> Tickets from email</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Emails to the IT support mailbox become tickets in Triage, from people with a portal login or from a company’s email domains (set them on the Companies page). Replies that keep the ticket number in the subject, e.g. [ARP-012], are added to that ticket, from the requester or from a technician. The mailbox is checked every 5 minutes.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[auto_1fr] sm:items-end">
        <label className="flex items-center gap-3 text-sm font-medium text-slate-700 dark:text-slate-300">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={on} onChange={(e) => setOn(e.target.checked)} />
          Create tickets from emails
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          IT support mailbox
          <input type="email" className="input" placeholder="e.g. support@syseze.com" value={mailbox} onChange={(e) => setMailbox(e.target.value)} />
        </label>
      </div>

      {status && (
        <div className="rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700">
          {!status.graph ? (
            <p className="flex items-start gap-2 text-amber-700 dark:text-amber-300"><Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />Microsoft 365 email is not set up on the server, so the mailbox can’t be read.</p>
          ) : !status.on ? (
            <p className="text-slate-500 dark:text-slate-400">Off. No emails are being turned into tickets.</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <p className="flex items-center gap-2">
                <Icon name={status.lastOk === false ? 'alert' : 'check'} className={`h-4 w-4 ${status.lastOk === false ? 'text-amber-600' : 'text-emerald-600'}`} />
                <span className="font-medium text-slate-900 dark:text-white">{status.lastRunAt ? `Last checked ${when(status.lastRunAt)}` : 'Not checked yet'}</span>
              </p>
              {status.lastError && <p className="text-amber-700 dark:text-amber-300">{status.lastError}</p>}
              {status.lastCounts && <p className="text-slate-500 dark:text-slate-400">Last check: {status.lastCounts.created} new ticket(s), {status.lastCounts.replies} repl{status.lastCounts.replies === 1 ? 'y' : 'ies'}, {status.lastCounts.skipped} skipped.</p>}
              {status.since && <p className="text-slate-500 dark:text-slate-400">Only emails received after {when(status.since)} are processed.</p>}
            </div>
          )}
        </div>
      )}

      <div className="text-sm">
        <p className="font-medium text-slate-900 dark:text-white">Companies with email domains</p>
        {withDomains.length ? (
          <ul className="mt-1.5 flex flex-col gap-1 text-slate-600 dark:text-slate-300">
            {withDomains.map((c) => <li key={c.name}><span className="font-medium">{c.name}</span>: {c.domains.join(', ')}</li>)}
          </ul>
        ) : (
          <p className="mt-1 text-slate-500 dark:text-slate-400">None yet. Without domains, only people with a portal login can raise tickets by email.</p>
        )}
        {clashes.map(([d, names]) => (
          <p key={d} className="mt-2 flex items-start gap-2 text-amber-700 dark:text-amber-300"><Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />{d} is listed on {names.join(' and ')}, so emails from it are not matched to either. Keep it on one company.</p>
        ))}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Each processed email is marked as read and gets an Outlook category such as “Portal: ticket ARP-012” or “Portal: unknown sender, no ticket”, so you can see what happened to it in the mailbox.
      </p>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-secondary" disabled={checking || !settings.emailToTicket || dirty} onClick={checkNow}>{checking ? 'Checking…' : 'Check mailbox now'}</button>
        <button type="button" className="btn btn-primary" disabled={saving || !dirty} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </section>
  );
}
