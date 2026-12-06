import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useTickets } from '../../hooks/useTickets';
import { useUsers } from '../../hooks/useUsers';
import { useAllApprovals } from '../../hooks/useApprovals';
import { useClients } from '../../hooks/useClients';
import { subscribeVaultRequests } from '../../lib/vault';
import { PERMISSIONS as P } from '../../roleConstants';
import { isOpenStatus } from '../../ticketConstants';
import Logo from '../Logo';
import ThemeToggle from '../ThemeToggle';
import Icon from '../ui/Icon';
import Avatar from '../ui/Avatar';
import { SHOW_INVENTORY, SHOW_TICKETS, SITE, SITE_NAME, assetsUrl, ticketingUrl } from '../../lib/sites';

function NavItem({ to, icon, label, badge, onClick, end }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
          isActive
            ? 'bg-white/10 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
            : 'text-slate-400 hover:bg-white/5 hover:text-white'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-linear-to-b from-accent-500 to-brand-500" />}
          <Icon name={icon} className={`h-5 w-5 ${isActive ? 'text-brand-400' : 'text-slate-500 group-hover:text-slate-300'}`} />
          <span className="flex-1">{label}</span>
          {badge > 0 && (
            <span className="rounded-full bg-accent-600/90 px-2 py-0.5 text-[11px] font-semibold text-white">{badge > 99 ? '99+' : badge}</span>
          )}
        </>
      )}
    </NavLink>
  );
}

function SiteLink({ href, icon, label, newTab }) {
  return (
    <a href={href} {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white">
      <Icon name={icon} className="h-[18px] w-[18px] text-slate-400" />
      <span className="flex-1">{label}</span>
      <Icon name="arrowRight" className="h-3.5 w-3.5 text-slate-500" />
    </a>
  );
}

function Section({ title, children }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="px-3 pt-4 pb-1 text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">{title}</p>
      {children}
    </div>
  );
}

export default function StaffShell({ children }) {
  const { me, roleLabel, can, logout, isManager, clientId } = useAuth();
  const { clients } = useClients();
  const myCompany = isManager ? clients[0] : null;
  const [vaultPending, setVaultPending] = useState(0);
  const vaultOn = can(P.VAULT) && SHOW_INVENTORY;
  useEffect(() => {
    if (!vaultOn) return undefined;
    return subscribeVaultRequests((rows) => setVaultPending(rows.filter((r) => r.status === 'pending' && r.requesterUid !== me.id).length), {}, () => {});
  }, [vaultOn, me.id]);
  const { tickets } = useTickets();
  const { approvals } = useAllApprovals();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  const myOpen = useMemo(
    () => tickets.filter((t) => isOpenStatus(t.status) && (t.assignedTo || '').toLowerCase() === me.email.toLowerCase()).length,
    [tickets, me.email],
  );
  const { users } = useUsers();
  const pendingAccounts = useMemo(() => users.filter((u) => u.role === 'pending' && u.active !== false).length, [users]);
  const pendingApprovals = useMemo(() => approvals.filter((a) => a.status === 'pending').length, [approvals]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const close = () => setOpen(false);

  const sidebar = (
    <aside className="sidebar-surface flex h-full w-72 flex-col text-slate-300 lg:w-64">
      <div className="flex items-center gap-3 px-5 pt-5 pb-3">
        <Logo className="h-9" />
        <div className="leading-tight">
          <p className="text-sm font-semibold text-white">SysEze</p>
          <p className="text-[11px] tracking-wide text-slate-400">{SITE_NAME}</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col overflow-y-auto px-3 pb-4">
        {isManager && (
          <Section title={myCompany?.name || 'My company'}>
            <NavItem to="/dashboard" icon="dashboard" label="Overview" onClick={close} />
            <NavItem to={`/clients/${clientId}`} end icon="box" label="Assets" onClick={close} />
            <NavItem to={`/clients/${clientId}/employees`} icon="users" label="Employees" onClick={close} />
            <NavItem to={`/clients/${clientId}/passwords`} icon="lock" label="Passwords" onClick={close} />
          </Section>
        )}
        {isManager && (
          <Section title="Service Desk">
            {SITE === 'all'
              ? <NavItem to="/portal/new" icon="ticket" label="Report an issue" onClick={close} />
              : <SiteLink href={ticketingUrl('/portal/new')} icon="ticket" label="Report an issue" newTab />}
            {SITE === 'all'
              ? <NavItem to="/portal" icon="chat" label="My requests" onClick={close} />
              : <SiteLink href={ticketingUrl('/portal')} icon="chat" label="My requests" newTab />}
          </Section>
        )}
        {!isManager && <Section title={SITE === 'assets' ? 'Workspace' : 'Service desk'}>
          <NavItem to="/dashboard" icon="dashboard" label="Dashboard" onClick={close} />
          {SHOW_TICKETS && can(P.TICKETS_MANAGE) && <NavItem to="/tickets" icon="ticket" label="Tickets" badge={myOpen} onClick={close} />}
          {SHOW_TICKETS && can(P.TICKETS_MANAGE) && <NavItem to="/approvals" icon="approval" label="Approvals" badge={pendingApprovals} onClick={close} />}
          {can(P.DAILY_TASKS) && <NavItem to="/daily-tasks" icon="calendar" label="Daily tasks" onClick={close} />}
        </Section>}

        {can(P.INVENTORY) && (
          <Section title={SHOW_INVENTORY ? 'Inventory' : 'Companies'}>
            <NavItem to="/clients" icon="building" label={SHOW_INVENTORY ? 'Companies & assets' : 'Companies'} onClick={close} />
          </Section>
        )}

        {vaultOn && (
          <Section title="Security">
            <NavItem to="/vault" end icon="lock" label="Password vault" onClick={close} />
            <NavItem to="/vault/requests" icon="key" label="Access requests" badge={vaultPending} onClick={close} />
          </Section>
        )}

        {(can(P.REPORTS) || can(P.USERS_MANAGE) || can(P.USERS_RESET) || can(P.SETTINGS)) && (
          <Section title="Administration">
            {can(P.REPORTS) && <NavItem to="/reports" icon="chart" label="Reports" onClick={close} />}
            {(can(P.USERS_MANAGE) || can(P.USERS_RESET)) && <NavItem to={pendingAccounts ? '/admin/users?tab=pending' : '/admin/users'} icon="users" label="Users & access" badge={pendingAccounts} onClick={close} />}
            {can(P.SIGNIN_LOGS) && <NavItem to="/admin/sign-ins" icon="shield" label="Sign-in logs" onClick={close} />}
            {can(P.SETTINGS) && <NavItem to="/settings" icon="settings" label="Settings" onClick={close} />}
          </Section>
        )}

        {SITE === 'ticketing' && can(P.INVENTORY) && (
          <Section title="Switch to">
            <SiteLink href={assetsUrl('/clients')} icon="box" label="Asset Inventory" newTab />
          </Section>
        )}
        {SITE === 'assets' && can(P.TICKETS_MANAGE) && (
          <Section title="Switch to">
            <SiteLink href={ticketingUrl('/dashboard')} icon="ticket" label="Service Desk" />
          </Section>
        )}
      </nav>

      <div className="flex flex-col gap-3 border-t border-white/10 p-4">
        <ThemeToggle variant="dark" />
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate('/account')} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 text-left hover:bg-white/5" title="My account">
            <Avatar name={me.name} size="sm" className="ring-ink-900" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-white">{me.name}</span>
              <span className="block truncate text-xs text-slate-400">{roleLabel}</span>
            </span>
          </button>
          <button type="button" onClick={handleLogout} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white" title="Sign out" aria-label="Sign out">
            <Icon name="logout" className="h-5 w-5" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <div className="app-canvas min-h-screen">
      <div className="fixed inset-y-0 left-0 z-30 hidden lg:block">{sidebar}</div>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/60" onClick={close} />
          <div className="animate-slide-in absolute inset-y-0 left-0">{sidebar}</div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200/80 bg-white/80 px-4 py-2.5 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-950/80">
          <button type="button" onClick={() => setOpen(true)} className="btn btn-ghost p-2" aria-label="Open menu">
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <Logo className="h-7" />
          <span className="text-sm font-semibold text-slate-900 dark:text-white">{SITE === 'all' ? 'IT Service Portal' : `SysEze ${SITE_NAME}`}</span>
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}
