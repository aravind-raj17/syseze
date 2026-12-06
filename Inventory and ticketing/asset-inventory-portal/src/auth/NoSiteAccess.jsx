import { useAuth } from './AuthContext';
import AuthLayout, { authButton } from './AuthLayout';
import { SITE, assetsUrl, ticketingUrl } from '../lib/sites';

// Shown when a signed-in account belongs to the other site:
//   - Service Desk users (clients, helpdesk) on assets.syseze.com
//   - Company managers on tickets.syseze.com
// The database rules block the data as well; this is the friendly message.
export default function NoSiteAccess() {
  const { me, isManager, logout } = useAuth();
  const onAssets = SITE === 'assets';
  return (
    <AuthLayout>
      <div className="flex flex-col gap-4">
        <p className={`text-xs font-semibold tracking-[0.14em] uppercase ${onAssets ? 'text-teal-300' : 'text-pink-300'}`}>No access</p>
        <h2 className="text-2xl font-semibold text-white">{onAssets ? 'This account can’t use the Asset Inventory' : 'This account is for the Asset Inventory'}</h2>
        <p className="text-sm text-slate-300">
          {onAssets ? (
            <>You are signed in as <strong className="text-white">{me?.email}</strong>. The Asset Inventory is only for SysEze IT staff and company managers who have been given access. To raise or follow up a request, use the Service Desk.</>
          ) : (
            <>You are signed in as <strong className="text-white">{me?.email}</strong>, a company manager account. It works on the Asset Inventory only.</>
          )}
        </p>
        {onAssets && !isManager ? (
          <a href={ticketingUrl('/')} className={authButton + ' text-center'}>Go to the Service Desk</a>
        ) : (
          <a href={assetsUrl('/')} className={authButton + ' text-center'}>Go to the Asset Inventory</a>
        )}
        <button type="button" onClick={logout} className="text-sm font-medium text-slate-400 hover:text-white">Sign out</button>
      </div>
    </AuthLayout>
  );
}
