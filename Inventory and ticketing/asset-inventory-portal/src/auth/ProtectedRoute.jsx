import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import ForceChangePassword from './ForceChangePassword';
import PendingAccount from './PendingAccount';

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
  return <Outlet />;
}

export function RequireStaff() {
  const { isStaff } = useAuth();
  return isStaff ? <Outlet /> : <Navigate to="/portal" replace />;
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
  const { isClient } = useAuth();
  return <Navigate to={isClient ? '/portal' : '/dashboard'} replace />;
}
