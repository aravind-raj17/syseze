import Logo from '../components/Logo';
import Icon from '../components/ui/Icon';
import { SITE, SITE_NAME } from '../lib/sites';
import AssetsAuthLayout from './AssetsAuthLayout';

const IS_ASSETS = SITE === 'assets';

const POINTS = [
  { icon: 'ticket', title: 'Raise a request in seconds', body: 'Tell us what is wrong and it goes straight to your IT technician.' },
  { icon: 'clock', title: 'Track every step', body: 'See progress, replies and approvals in one place, in real time.' },
  { icon: 'shield', title: 'Secure by design', body: 'Role-based access, encrypted sessions and automatic sign-out.' },
];

// Split-screen auth layout: brand story on the left (desktop), form card on
// the right. Used by sign-in, registration, password and approval pages.
export default function AuthLayout({ children, eyebrow = SITE_NAME }) {
  if (IS_ASSETS) return <AssetsAuthLayout>{children}</AssetsAuthLayout>;
  return (
    <div className="relative flex min-h-screen overflow-hidden">
      <div className="cyber-backdrop">
        <div className="cyber-glow cyber-glow--magenta" />
        <div className="cyber-glow cyber-glow--blue" />
        <div className="cyber-glow cyber-glow--indigo" />
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-4 py-10 lg:grid-cols-[1.1fr_1fr] lg:px-10">
        <section className="hidden flex-col gap-10 text-white lg:flex">
          <div className="flex items-center gap-3">
            <Logo className="h-12" />
            <div>
              <p className="text-lg font-semibold">SysEze</p>
              <p className="text-sm text-slate-300">{eyebrow}</p>
            </div>
          </div>
          <div>
            <h1 className="max-w-lg text-4xl leading-tight font-semibold tracking-tight">
              IT support that{' '}
              <span className="bg-linear-to-r from-pink-400 via-fuchsia-300 to-indigo-300 bg-clip-text text-transparent">just works</span>
              , for every team we look after.
            </h1>
            <p className="mt-4 max-w-md text-slate-300">One place for tickets, approvals and the devices behind them.</p>
          </div>
          <ul className="flex max-w-md flex-col gap-4">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-accent-500/80 to-brand-500/80">
                  <Icon name={p.icon} className="h-5 w-5 text-white" />
                </span>
                <span>
                  <span className="block font-medium">{p.title}</span>
                  <span className="block text-sm text-slate-300">{p.body}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex justify-center lg:justify-end">
          <div className="animate-fade-up w-full max-w-[420px] rounded-2xl border border-white/10 bg-slate-900/75 p-8 text-slate-200 shadow-2xl backdrop-blur-xl">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <Logo className="h-10" />
              <div>
                <p className="font-semibold text-white">SysEze</p>
                <p className="text-xs text-slate-400">{eyebrow}</p>
              </div>
            </div>
            {children}
          </div>
        </section>
      </div>
    </div>
  );
}

export function AuthField({ label, children, hint }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-slate-500">{hint}</span>}
    </label>
  );
}

export const authInput = IS_ASSETS
  ? 'w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-teal-400 focus:ring-4 focus:ring-teal-500/25'
  : 'w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-brand-400 focus:ring-4 focus:ring-brand-500/25';

export const authButton = IS_ASSETS
  ? 'w-full rounded-lg bg-linear-to-r from-teal-500 via-emerald-500 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-teal-900/40 transition hover:brightness-110 disabled:opacity-60'
  : 'w-full rounded-lg bg-linear-to-r from-accent-600 via-fuchsia-600 to-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-brand-900/40 transition hover:brightness-110 disabled:opacity-60';
