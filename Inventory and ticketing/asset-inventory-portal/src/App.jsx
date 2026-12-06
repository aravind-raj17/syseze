import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import ProtectedRoute, { FullPageLoader, RequireClient, RequireCompanyAccess, RequirePerm, RequireStaff, RequireStaffOrManager, RoleHome } from './auth/ProtectedRoute';
import IdleLogoutWatcher from './auth/IdleLogoutWatcher';
import Login from './auth/Login';
import Register from './auth/Register';
import ForgotPassword from './auth/ForgotPassword';
import ResetPassword from './auth/ResetPassword';
import StaffShell from './components/layout/StaffShell';
import ClientShell from './components/layout/ClientShell';
import { ToastProvider } from './components/ui/Toast';
import { PERMISSIONS as P } from './roleConstants';
import { useAuth } from './auth/AuthContext';
import Dashboard from './pages/Dashboard';
import ClientList from './pages/ClientList';
const ClientAssets = lazy(() => import('./pages/ClientAssets'));
const EmployeeList = lazy(() => import('./pages/EmployeeList'));
const ClientPasswords = lazy(() => import('./pages/ClientPasswords'));
const Vault = lazy(() => import('./pages/Vault'));
const SignInLogs = lazy(() => import('./pages/SignInLogs'));
import TicketList from './pages/TicketList';
import TicketDetail from './pages/TicketDetail';
import Approvals from './pages/Approvals';
import ApprovePage from './pages/ApprovePage';
const Reports = lazy(() => import('./pages/Reports'));
const DailyTasks = lazy(() => import('./pages/DailyTasks'));
import UserManagement from './pages/UserManagement';
import Settings from './pages/Settings';
import Account from './pages/Account';
import PortalHome from './pages/portal/PortalHome';
import PortalNewTicket from './pages/portal/PortalNewTicket';
import PortalTicket from './pages/portal/PortalTicket';
import CrossSiteRedirect from './components/CrossSiteRedirect';
import { SHOW_INVENTORY, SHOW_TICKETS, SITE } from './lib/sites';

// Ticket pages live on the ticketing subdomain, asset pages on the assets one.
const T = (el) => (SHOW_TICKETS ? el : <CrossSiteRedirect to="ticketing" />);
const I = (el) => (SHOW_INVENTORY ? el : <CrossSiteRedirect to="assets" />);

const Staff = ({ children }) => (
  <>
    <IdleLogoutWatcher />
    <StaffShell>
      <Suspense fallback={<FullPageLoader label="Loading…" />}>{children}</Suspense>
    </StaffShell>
  </>
);

const Client = ({ children }) => (
  <>
    <IdleLogoutWatcher />
    <ClientShell>{children}</ClientShell>
  </>
);

function AccountRoute() {
  const { isClient, isManager } = useAuth();
  // Managers on the inventory site keep the inventory layout.
  const portalLayout = isClient && !(isManager && SITE === 'assets');
  return portalLayout ? <Client><Account /></Client> : <Staff><Account /></Staff>;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Routes>
          {/* Public */}
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/register" element={T(<Register />)} />
          <Route path="/register/:token" element={T(<Register />)} />
          <Route path="/approve/:token" element={T(<ApprovePage />)} />

          {/* Signed in */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<RoleHome />} />
            <Route path="/account" element={<AccountRoute />} />

            {/* Client users: self-service portal */}
            <Route element={<RequireClient />}>
              <Route path="/portal" element={T(<Client><PortalHome /></Client>)} />
              <Route path="/portal/new" element={T(<Client><PortalNewTicket /></Client>)} />
              <Route path="/portal/tickets/:ticketId" element={T(<Client><PortalTicket /></Client>)} />
            </Route>

            {/* Staff and company managers */}
            <Route element={<RequireStaffOrManager />}>
              <Route path="/dashboard" element={<Staff><Dashboard /></Staff>} />
              <Route element={<RequireCompanyAccess />}>
                <Route path="/clients/:clientId" element={I(<Staff><ClientAssets /></Staff>)} />
                <Route path="/clients/:clientId/employees" element={I(<Staff><EmployeeList /></Staff>)} />
                <Route path="/clients/:clientId/passwords" element={I(<Staff><ClientPasswords /></Staff>)} />
              </Route>
            </Route>

            {/* Staff */}
            <Route element={<RequireStaff />}>
              <Route element={<RequirePerm perm={P.VAULT} />}>
                <Route path="/vault" element={I(<Staff><Vault /></Staff>)} />
                <Route path="/vault/requests" element={I(<Staff><Vault /></Staff>)} />
                <Route path="/vault/activity" element={I(<Staff><Vault /></Staff>)} />
              </Route>

              <Route element={<RequirePerm perm={P.TICKETS_MANAGE} />}>
                <Route path="/tickets" element={T(<Staff><TicketList /></Staff>)} />
                <Route path="/tickets/:ticketId" element={T(<Staff><TicketDetail /></Staff>)} />
                <Route path="/approvals" element={T(<Staff><Approvals /></Staff>)} />
              </Route>

              <Route element={<RequirePerm perm={P.DAILY_TASKS} />}>
                <Route path="/daily-tasks" element={<Staff><DailyTasks /></Staff>} />
              </Route>

              <Route element={<RequirePerm perm={P.INVENTORY} />}>
                <Route path="/clients" element={<Staff><ClientList /></Staff>} />
              </Route>

              <Route element={<RequirePerm perm={P.REPORTS} />}>
                <Route path="/reports" element={<Staff><Reports /></Staff>} />
              </Route>
              <Route element={<RequirePerm anyOf={[P.USERS_MANAGE, P.USERS_RESET]} />}>
                <Route path="/admin/users" element={<Staff><UserManagement /></Staff>} />
              </Route>
              <Route element={<RequirePerm perm={P.SIGNIN_LOGS} />}>
                <Route path="/admin/sign-ins" element={<Staff><SignInLogs /></Staff>} />
              </Route>
              <Route element={<RequirePerm perm={P.SETTINGS} />}>
                <Route path="/settings" element={<Staff><Settings /></Staff>} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
