import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

// Staff sessions (which can see every company's data) time out sooner than
// client users, who may be mid-way through describing a problem.
// Everyone is signed out after 10 minutes without activity.
const STAFF_IDLE_MS = 10 * 60 * 1000;
const CLIENT_IDLE_MS = 10 * 60 * 1000;
const ACTIVITY_EVENTS = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'wheel'];

export default function IdleLogoutWatcher() {
  const { currentUser, isStaff, logout } = useAuth();
  const navigate = useNavigate();
  const timerRef = useRef(null);

  useEffect(() => {
    if (!currentUser) return undefined;
    const timeout = isStaff ? STAFF_IDLE_MS : CLIENT_IDLE_MS;

    const resetTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(async () => {
        await logout();
        navigate('/login', { replace: true });
      }, timeout);
    };

    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, resetTimer));
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [currentUser, isStaff, logout, navigate]);

  return null;
}
