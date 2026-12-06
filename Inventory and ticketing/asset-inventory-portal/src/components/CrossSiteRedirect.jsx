import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { assetsUrl, ticketingUrl } from '../lib/sites';
import { FullPageLoader } from '../auth/ProtectedRoute';

/** Sends the browser to the same path on the other subdomain. */
export default function CrossSiteRedirect({ to }) {
  const { pathname, search, hash } = useLocation();
  const target = (to === 'assets' ? assetsUrl : ticketingUrl)(`${pathname}${search}${hash}`);
  useEffect(() => { window.location.replace(target); }, [target]);
  return <FullPageLoader label={to === 'assets' ? 'Opening Asset Inventory…' : 'Opening the Service Desk…'} />;
}
