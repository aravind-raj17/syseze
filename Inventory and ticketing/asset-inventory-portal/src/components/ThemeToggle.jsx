import { useTheme } from '../theme/ThemeContext';
import Icon from './ui/Icon';

const OPTIONS = [
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'system', label: 'Device', icon: 'monitor' },
];

// variant="dark" for use on the ink sidebar.
export default function ThemeToggle({ variant = 'light' }) {
  const { mode, setTheme } = useTheme();
  const wrap = variant === 'dark'
    ? 'border-white/10 bg-white/5'
    : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800';
  const off = variant === 'dark'
    ? 'text-slate-400 hover:text-white'
    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100';

  return (
    <div className={`flex items-center gap-0.5 rounded-lg border p-0.5 ${wrap}`} role="group" aria-label="Theme">
      {OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => setTheme(opt.value)}
          aria-pressed={mode === opt.value}
          title={opt.label}
          className={`flex flex-1 items-center justify-center rounded-md px-2 py-1 transition ${
            mode === opt.value ? 'bg-brand-600 text-white shadow-sm' : off
          }`}
        >
          <Icon name={opt.icon} className="h-4 w-4" />
          <span className="sr-only">{opt.label}</span>
        </button>
      ))}
    </div>
  );
}
