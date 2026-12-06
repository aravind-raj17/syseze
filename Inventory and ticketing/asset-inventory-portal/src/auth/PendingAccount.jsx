import { useAuth } from './AuthContext';
import AuthLayout, { authButton } from './AuthLayout';

export default function PendingAccount() {
  const { me, logout, profileError } = useAuth();
  return (
    <AuthLayout>
      <div className="flex flex-col gap-4">
        <p className="text-xs font-semibold tracking-[0.14em] text-pink-300 uppercase">Account pending</p>
        <h2 className="text-2xl font-semibold text-white">{profileError ? 'Something went wrong' : 'Waiting for approval'}</h2>
        <p className="text-sm text-slate-300">
          {profileError || (
            me?.requestedCompany ? (
              <>Thanks for registering, {me.name}. Your account is <strong className="text-white">waiting for approval</strong> by our IT team. You will get an email at <strong className="text-white">{me.email}</strong> as soon as it is approved, and then you can sign in and raise requests.</>
            ) : (
              <>Your account <strong className="text-white">{me?.email}</strong> is signed in but hasn&rsquo;t been given access yet. An administrator needs to approve it. Please contact your IT administrator.</>
            )
          )}
        </p>
        <button type="button" onClick={logout} className={authButton}>Sign out</button>
      </div>
    </AuthLayout>
  );
}
