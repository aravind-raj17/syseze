const STYLES = {
  Low: 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-700/50 dark:text-slate-300',
  Medium: 'bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-500/10 dark:text-blue-300',
  High: 'bg-orange-50 text-orange-700 ring-orange-600/20 dark:bg-orange-500/10 dark:text-orange-300',
  'Very High': 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-500/10 dark:text-red-300',
};

export default function TicketPriorityBadge({ priority }) {
  return <span className={`chip ring-1 ring-inset ${STYLES[priority] || STYLES.Medium}`}>{priority}</span>;
}
