import { useAuth } from './AuthContext';
import AuthLayout, { authButton } from './AuthLayout';

export default function PendingAccount() {
  const { me, logout, profileError } = useAuth();
  return (
    <AuthLayout>
      <div className="flex flex-col gap-4">
        <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">Account pending</p>
        <h2 className="text-2xl font-semibold text-white">{profileError ? 'Something went wrong' : 'Almost there'}</h2>
        <p className="text-sm text-slate-300">
          {profileError || (
            me?.requestedCompany ? (
              <>Thanks for registering, {me.name}. We couldn&rsquo;t automatically match <strong className="text-white">&ldquo;{me.requestedCompany}&rdquo;</strong> to one of the companies we support, so our IT team has been notified and will link your account shortly. Please check back soon, or contact your IT administrator.</>
            ) : (
              <>Your account <strong className="text-white">{me?.email}</strong> is signed in but hasn&rsquo;t been given access yet. An administrator needs to assign your role. Please contact your IT administrator.</>
            )
          )}
        </p>
        <button type="button" onClick={logout} className={authButton}>Sign out</button>
      </div>
    </AuthLayout>
  );
}
