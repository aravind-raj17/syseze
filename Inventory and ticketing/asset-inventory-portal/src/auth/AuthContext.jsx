import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { callApi, requestPasswordReset } from '../lib/api';
import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { ensureUserDoc, subscribeUserDoc } from '../lib/users';
import { hasPermission, isStaffRole, normalizeRole, roleDef } from '../roleConstants';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userDoc, setUserDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deactivatedNotice, setDeactivatedNotice] = useState(false);
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setProfileError('');
      if (!user) {
        setUserDoc(null);
        setLoading(false);
      } else {
        setLoading(true);
      }
    });
    return unsubscribeAuth;
  }, []);

  useEffect(() => {
    if (!currentUser) return undefined;

    let unsubscribeDoc;
    let cancelled = false;

    ensureUserDoc(currentUser)
      .then(() => {
        if (cancelled) return;
        unsubscribeDoc = subscribeUserDoc(
          currentUser.uid,
          (data) => {
            // Deactivation takes effect immediately — this listener fires
            // mid-session too, not just on next login.
            if (data && data.active === false) {
              setDeactivatedNotice(true);
              signOut(auth);
              return;
            }
            setUserDoc(data);
            setLoading(false);
          },
          () => {
            setProfileError('We could not load your profile. Please sign in again.');
            setLoading(false);
          },
        );
        // Best-effort "last seen" for the user list (rules allow this field).
        updateDoc(doc(db, 'users', currentUser.uid), { lastLoginAt: serverTimestamp() }).catch(() => {});
      })
      .catch(() => {
        if (cancelled) return;
        setProfileError('We could not load your profile. Please try again or contact IT support.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
      if (unsubscribeDoc) unsubscribeDoc();
    };
  }, [currentUser]);

  const login = useCallback(async (email, password) => {
    setDeactivatedNotice(false);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      // Sign-in log for admins (IP and browser are recorded by the server).
      callApi('log_signin').catch(() => {});
      return cred;
    } catch (err) {
      if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/user-disabled', 'auth/too-many-requests'].includes(err?.code)) {
        callApi('log_signin_failed', { email }, { auth: false }).catch(() => {});
      }
      throw err;
    }
  }, []);
  const logout = useCallback(() => signOut(auth), []);
  const clearDeactivatedNotice = useCallback(() => setDeactivatedNotice(false), []);
  const resetPassword = useCallback((email) => requestPasswordReset(email, () => sendPasswordResetEmail(auth, email)), []);

  const value = useMemo(() => {
    // Fails closed: unknown/missing role → 'pending' (no access).
    const role = normalizeRole(userDoc?.role);
    const can = (perm) => hasPermission(role, perm);
    return {
      currentUser,
      userDoc,
      // Convenience: a plain object with id/email/name for writes.
      me: currentUser
        ? { id: currentUser.uid, email: currentUser.email, name: userDoc?.name || currentUser.email, role }
        : null,
      role,
      roleLabel: roleDef(role).label,
      isAdmin: role === 'admin',
      isStaff: isStaffRole(role),
      // Company managers use the Service Desk exactly like client users.
      isClient: role === 'client' || role === 'manager',
      isManager: role === 'manager',
      isPending: role === 'pending',
      clientId: userDoc?.clientId || '',
      mustChangePassword: !!userDoc?.mustChangePassword,
      can,
      loading,
      profileError,
      login,
      logout,
      resetPassword,
      deactivatedNotice,
      clearDeactivatedNotice,
    };
  }, [currentUser, userDoc, loading, profileError, login, logout, resetPassword, deactivatedNotice, clearDeactivatedNotice]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
