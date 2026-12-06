import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { useAuth } from './AuthContext';
import ForceChangePassword from './ForceChangePassword';
import PendingAccount from './PendingAccount';
import NoSiteAccess from './NoSiteAccess';
import { SITE } from '../lib/sites';
import { INVENTORY_SITE_ROLES, PERMISSIONS } from '../roleConstants';

export function FullPageLoader({ label = 'Loading…' }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      {label}
    </div>
  );
}

// Signed-in gate. Also routes the two "not yet" states (forced password
// change, pending role) to their own screens so nothing else renders.
export default function ProtectedRoute() {
  const { currentUser, loading, isPending, mustChangePassword, profileError } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader />;
  if (!currentUser) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (profileError || isPending) return <PendingAccount />;
  if (mustChangePassword) return <ForceChangePassword />;
  return <SiteGate />;
}

// assets.syseze.com is for admins, technicians and company managers only.
// (Company managers also use the Service Desk, as client users.)
function SiteGate() {
  const { role } = useAuth();
  if (SITE === 'assets' && !INVENTORY_SITE_ROLES.includes(role)) return <NoSiteAccess />;
  return <Outlet />;
}

/** Where a company manager lands: inventory on the assets site, else the portal. */
export const managerHome = () => (SITE === 'ticketing' ? '/portal' : '/dashboard');

/** Staff, or a company manager outside the Service Desk (dashboard). */
export function RequireStaffOrManager() {
  const { isStaff, isManager } = useAuth();
  if (isStaff || (isManager && SITE !== 'ticketing')) return <Outlet />;
  return <Navigate to="/portal" replace />;
}

/**
 * One company's inventory pages: technicians/admins for any company, a
 * company manager only for their own (read-only).
 */
export function RequireCompanyAccess() {
  const { can, isManager, clientId } = useAuth();
  const { clientId: param } = useParams();
  if (can(PERMISSIONS.INVENTORY)) return <Outlet />;
  if (isManager && clientId && param === clientId) return <Outlet />;
  return <Navigate to="/dashboard" replace />;
}

export function RequireStaff() {
  const { isStaff, isManager } = useAuth();
  if (isStaff) return <Outlet />;
  return <Navigate to={isManager ? managerHome() : '/portal'} replace />;
}

export function RequireClient() {
  const { isClient } = useAuth();
  return isClient ? <Outlet /> : <Navigate to="/dashboard" replace />;
}

export function RequirePerm({ perm, anyOf }) {
  const { can } = useAuth();
  const ok = anyOf ? anyOf.some((p) => can(p)) : can(perm);
  return ok ? <Outlet /> : <Navigate to="/dashboard" replace />;
}

export function RoleHome() {
  const { isClient, isManager } = useAuth();
  if (isManager) return <Navigate to={SITE === 'assets' ? '/dashboard' : '/portal'} replace />;
  return <Navigate to={isClient ? '/portal' : '/dashboard'} replace />;
}
