import { useEffect, useState } from 'react';
import { subscribeTicketComments } from '../lib/tickets';
import { useAuth } from '../auth/AuthContext';

export function useTicketComments(ticketId) {
  const { currentUser, isStaff } = useAuth();
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const uid = currentUser?.uid;

  useEffect(() => {
    if (!ticketId || !uid) {
      setComments([]);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    const unsubscribe = subscribeTicketComments(
      ticketId,
      (data) => {
        setComments(data);
        setLoading(false);
      },
      { clientUid: isStaff ? undefined : uid },
    );
    return unsubscribe;
  }, [ticketId, uid, isStaff]);

  return { comments, loading };
}
