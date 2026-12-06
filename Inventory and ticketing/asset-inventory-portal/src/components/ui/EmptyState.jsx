import Icon from './Icon';

export default function EmptyState({ icon = 'sparkles', title, body, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <div>
        <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
        {body && <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">{body}</p>}
      </div>
      {action}
    </div>
  );
}
