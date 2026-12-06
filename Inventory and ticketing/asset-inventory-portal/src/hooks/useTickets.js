import { useEffect, useState } from 'react';
import { subscribeTickets } from '../lib/tickets';
import { useAuth } from '../auth/AuthContext';

// Staff get every ticket; client users get only their own.
export function useTickets() {
  const { currentUser, isStaff, isClient } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const uid = currentUser?.uid;

  useEffect(() => {
    if (!uid || (!isStaff && !isClient)) {
      setTickets([]);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    const unsubscribe = subscribeTickets(
      (data) => {
        setTickets(data);
        setLoading(false);
      },
      { clientUid: isStaff ? undefined : uid },
      () => setLoading(false),
    );
    return unsubscribe;
  }, [uid, isStaff, isClient]);

  return { tickets, loading };
}
