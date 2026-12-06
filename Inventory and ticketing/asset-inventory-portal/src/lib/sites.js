// One app, two subdomains:
//   ticketing.syseze.com  → service desk (tickets, approvals, client portal)
//   assets.syseze.com     → inventory (assets, employees)
// Both share the same Firebase project, users and data. Shared admin pages
// (companies, users, settings, reports, daily tasks) work on either.
//
// The split only switches on when the build sets VITE_SITE_SPLIT=true, so
// assets.syseze.com keeps everything until ticketing.syseze.com is live.
// Any other host (localhost, previews) always shows everything.

export const TICKETING_ORIGIN = 'https://ticketing.syseze.com';
export const ASSETS_ORIGIN = 'https://assets.syseze.com';

const SPLIT = import.meta.env.VITE_SITE_SPLIT === 'true';
const host = typeof window !== 'undefined' ? window.location.hostname : '';

export const SITE = !SPLIT ? 'all'
  : host.startsWith('ticketing.') ? 'ticketing'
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

if (typeof document !== 'undefined' && SITE !== 'all') document.title = `SysEze ${SITE_NAME}`;
