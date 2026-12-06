// One app, two subdomains:
//   tickets.syseze.com    → service desk (tickets, approvals, client portal)
//   assets.syseze.com     → inventory (assets, employees)
// Both share the same Firebase project, users and data. Shared admin pages
// (companies, users, settings, reports, daily tasks) work on either.
//
// The split only switches on when the build sets VITE_SITE_SPLIT=true, so
// assets.syseze.com keeps everything until tickets.syseze.com is live.
// Any other host (localhost, previews) always shows everything.

export const TICKETING_ORIGIN = 'https://tickets.syseze.com';
export const ASSETS_ORIGIN = 'https://assets.syseze.com';

const SPLIT = import.meta.env.VITE_SITE_SPLIT === 'true';
const host = typeof window !== 'undefined' ? window.location.hostname : '';

export const SITE = !SPLIT ? 'all'
  : host.startsWith('tickets.') ? 'ticketing'
  : host.startsWith('assets.') ? 'assets'
  : 'all';

export const SHOW_TICKETS = SITE !== 'assets';
export const SHOW_INVENTORY = SITE !== 'ticketing';

export const SITE_NAME = SITE === 'ticketing' ? 'Service Desk' : SITE === 'assets' ? 'Asset Inventory' : 'IT Service Portal';

const here = () => window.location.origin;

/** Absolute URL on the ticketing site (links in emails, invite links). */
export function ticketingUrl(path = '/') {
  return `${SITE === 'all' ? here() : TICKETING_ORIGIN}${path}`;
}

/** Absolute URL on the inventory site. */
export function assetsUrl(path = '/') {
  return `${SITE === 'all' ? here() : ASSETS_ORIGIN}${path}`;
}

/**
 * Go to an inventory page. On the Service Desk the inventory lives on
 * assets.syseze.com, so it opens there in a new tab and the Service Desk
 * stays open; on the inventory site it is a normal in-app move.
 */
export function openInventory(navigate, path) {
  if (SITE === 'ticketing') window.open(assetsUrl(path), '_blank', 'noopener');
  else navigate(path);
}

if (typeof document !== 'undefined' && SITE !== 'all') document.title = `SysEze ${SITE_NAME}`;
// The inventory site uses the teal look of its sign-in page throughout
// (see .site-assets in index.css).
if (typeof document !== 'undefined' && SITE === 'assets') document.documentElement.classList.add('site-assets');
