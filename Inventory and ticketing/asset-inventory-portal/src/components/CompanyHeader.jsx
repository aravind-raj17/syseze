import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { PERMISSIONS } from '../roleConstants';
import Icon from './ui/Icon';

const TABS = [
  ['assets', 'Assets', 'box', ''],
  ['employees', 'Employees', 'users', '/employees'],
  ['passwords', 'Passwords', 'lock', '/passwords'],
];

/** Company banner + Assets / Employees / Passwords tabs, with page actions. */
export default function CompanyHeader({ client, clientId, active, children }) {
  const navigate = useNavigate();
  const { can, isManager } = useAuth();
  const showPasswords = isManager || can(PERMISSIONS.VAULT);
  const initials = (client?.code || client?.name || '?').slice(0, 2).toUpperCase();

  return (
    <section className="hero-surface relative overflow-hidden rounded-3xl px-6 pt-6 text-white shadow-xl sm:px-8">
      <div className="relative z-10 flex flex-col gap-5">
        <div className="flex flex-wrap items-start gap-4">
          {!isManager && (
            <button type="button" onClick={() => navigate('/clients')} className="rounded-xl border border-white/20 bg-white/10 p-2 text-white backdrop-blur hover:bg-white/20" aria-label="All companies" title="All companies">
              <Icon name="chevronLeft" className="h-5 w-5" />
            </button>
          )}
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-lg font-semibold ring-1 ring-white/20 backdrop-blur">{initials}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{client?.name || '…'}</h1>
              {client?.code && <span className="rounded-full border border-white/25 bg-white/10 px-2 py-0.5 font-mono text-xs">{client.code}</span>}
            </div>
            <p className="mt-0.5 text-sm text-white/70">{[client?.contactPerson, client?.contactEmail].filter(Boolean).join(' · ') || ' '}</p>
          </div>
          {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
        </div>
        <nav className="-mb-px flex gap-1">
          {TABS.filter(([k]) => k !== 'passwords' || showPasswords).map(([key, label, icon, path]) => (
            <button
              key={key}
              type="button"
              onClick={() => navigate(`/clients/${clientId}${path}`)}
              className={`flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-sm font-medium transition ${active === key ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'}`}
            >
              <Icon name={icon} className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
      </div>
    </section>
  );
}

/** Light button style for actions placed on the company banner. */
export const heroBtn = 'inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20 disabled:opacity-50';
export const heroBtnPrimary = 'inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 shadow transition hover:bg-brand-50';
