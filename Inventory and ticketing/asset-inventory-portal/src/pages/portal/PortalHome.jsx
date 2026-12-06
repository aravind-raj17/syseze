import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useTickets } from '../../hooks/useTickets';
import { CATEGORY_META, isOpenStatus, ticketRef, wantsFeedback } from '../../ticketConstants';
import TicketStatusBadge from '../../components/TicketStatusBadge';
import EmptyState from '../../components/ui/EmptyState';
import Icon from '../../components/ui/Icon';
import { timeAgo } from '../../components/tickets/Conversation';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function PortalHome() {
  const { me } = useAuth();
  const { tickets, loading } = useTickets();
  const navigate = useNavigate();
  const [tab, setTab] = useState('open');

  const open = useMemo(() => tickets.filter((t) => isOpenStatus(t.status)), [tickets]);
  const done = useMemo(() => tickets.filter((t) => !isOpenStatus(t.status)), [tickets]);
  const toRate = done.filter((t) => !t.rating && wantsFeedback(t));
  const awaitingApproval = open.filter((t) => t.status === 'Awaiting Approval');
  const list = tab === 'open' ? open : done;

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-4 py-6 sm:px-6">
      <section className="hero-surface relative overflow-hidden rounded-3xl px-6 py-8 text-white shadow-xl sm:px-10 sm:py-10">
        <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm text-indigo-200">{greeting()},</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">{me.name.split(' ')[0]} 👋</h1>
            <p className="mt-2 max-w-md text-indigo-100/90">Something not working? Tell us and your IT technician will pick it up straight away.</p>
          </div>
          <button type="button" onClick={() => navigate('/portal/new')} className="group inline-flex items-center gap-2 self-start rounded-xl bg-white px-5 py-3 text-sm font-semibold text-ink-900 shadow-lg transition hover:-translate-y-0.5 md:self-auto">
            <Icon name="plus" className="h-5 w-5 text-accent-600" /> Report an issue
            <Icon name="arrowRight" className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </button>
        </div>
        <div className="relative z-10 mt-8 grid grid-cols-2 gap-3 sm:max-w-xl sm:grid-cols-4">
          {[
            ['Open', open.length],
            ['Pending approval', awaitingApproval.length],
            ['Closed', done.length],
            ['To rate', toRate.length],
          ].map(([label, n]) => (
            <div key={label} className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
              <p className="text-2xl font-semibold">{n}</p>
              <p className="text-xs text-indigo-100">{label}</p>
            </div>
          ))}
        </div>
      </section>

      {toRate.length > 0 && (
        <button type="button" onClick={() => navigate(`/portal/tickets/${toRate[0].id}`)} className="card flex items-center gap-4 p-4 text-left transition hover:shadow-md">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
            <Icon name="star" className="h-5 w-5" fill="currentColor" />
          </span>
          <span className="flex-1">
            <span className="block text-sm font-semibold text-slate-900 dark:text-white">Rate your recent support</span>
            <span className="block text-sm text-slate-500 dark:text-slate-400">&ldquo;{toRate[0].title}&rdquo; is complete. It takes 5 seconds.</span>
          </span>
          <Icon name="chevronRight" className="h-5 w-5 text-slate-400" />
        </button>
      )}

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">My requests</h2>
          <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            {[['open', `Open (${open.length})`], ['done', `Closed (${done.length})`]].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${tab === k ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'}`}>
                {l}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-3">{[0, 1, 2].map((i) => <div key={i} className="card h-20 animate-pulse" />)}</div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={tab === 'open' ? 'sparkles' : 'check'}
            title={tab === 'open' ? 'All clear — no open requests' : 'No closed requests yet'}
            body={tab === 'open' ? 'When something needs fixing, report it here and track every step.' : 'Requests we have finished for you will appear here.'}
            action={tab === 'open' && <button type="button" onClick={() => navigate('/portal/new')} className="btn btn-primary"><Icon name="plus" className="h-4 w-4" /> Report an issue</button>}
          />
        ) : (
          <ul className="grid gap-3">
            {list.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => navigate(`/portal/tickets/${t.id}`)} className="card group flex w-full items-center gap-4 p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xl dark:bg-slate-800">{CATEGORY_META[t.category]?.emoji || '💬'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium text-slate-900 dark:text-white">{t.title}</span>
                      <TicketStatusBadge status={t.status} resolution={t.resolution} client />
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                      {ticketRef(t)} · {t.category} · updated {timeAgo(t.updatedAt || t.createdAt)}
                      {t.assignedToName ? ` · with ${t.assignedToName}` : ''}
                    </span>
                    {isOpenStatus(t.status) && t.approvalStatus === 'pending' && (
                      <span className="mt-1 block text-xs font-medium text-fuchsia-600 dark:text-fuchsia-300">Waiting for approval{t.approverName ? ` from ${t.approverName}` : ''}</span>
                    )}
                    {isOpenStatus(t.status) && t.approvalStatus === 'approved' && (
                      <span className="mt-1 block text-xs font-medium text-emerald-600 dark:text-emerald-300">Approved · work in progress</span>
                    )}
                  </span>
                  <Icon name="chevronRight" className="h-5 w-5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
