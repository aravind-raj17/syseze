import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import Logo from '../Logo';
import ThemeToggle from '../ThemeToggle';
import Icon from '../ui/Icon';
import Avatar from '../ui/Avatar';
import { SITE, assetsUrl } from '../../lib/sites';

export default function ClientShell({ children }) {
  const { me, logout, isManager } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const link = ({ isActive }) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      isActive ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
    }`;

  return (
    <div className="app-canvas min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-slate-950/85">
        <div className="mx-auto flex max-w-[1100px] items-center gap-4 px-4 py-3 sm:px-6">
          <button type="button" onClick={() => navigate('/portal')} className="flex items-center gap-2.5">
            <Logo className="h-8" />
            <span className="hidden leading-tight sm:block">
              <span className="block text-sm font-semibold text-slate-900 dark:text-white">SysEze IT Support</span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">Help centre</span>
            </span>
          </button>
          <nav className="ml-2 flex items-center gap-1">
            <NavLink to="/portal" end className={link}>My requests</NavLink>
            <NavLink to="/portal/new" className={link}>
              <span className="hidden sm:inline">Report an issue</span>
              <span className="sm:hidden">New</span>
            </NavLink>
            {isManager && (
              <a href={SITE === 'all' ? '/dashboard' : assetsUrl('/dashboard')} {...(SITE === 'all' ? {} : { target: '_blank', rel: 'noopener noreferrer' })} className={link({ isActive: false })}>
                <span className="hidden sm:inline">Our assets</span>
                <span className="sm:hidden">Assets</span>
              </a>
            )}
          </nav>
          <div className="relative ml-auto">
            <button type="button" onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-2 rounded-full p-0.5 pr-2 hover:bg-slate-100 dark:hover:bg-slate-800" aria-haspopup="menu" aria-expanded={menuOpen}>
              <Avatar name={me.name} size="sm" />
              <Icon name="chevronDown" className="h-4 w-4 text-slate-400" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                <div className="animate-fade-up absolute right-0 z-20 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900" role="menu">
                  <div className="px-3 py-2">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{me.name}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{me.email}</p>
                  </div>
                  <div className="px-3 py-2"><ThemeToggle /></div>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('/account'); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
                    <Icon name="user" className="h-4 w-4" /> My account
                  </button>
                  <button type="button" role="menuitem" onClick={handleLogout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                    <Icon name="logout" className="h-4 w-4" /> Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>
      <main>{children}</main>
      <footer className="mx-auto max-w-[1100px] px-6 py-8 text-center text-xs text-slate-400 dark:text-slate-500">
        SysEze IT Support · Your session signs out automatically after inactivity.
      </footer>
    </div>
  );
}
