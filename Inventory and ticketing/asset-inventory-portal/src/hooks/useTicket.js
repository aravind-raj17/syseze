import { useEffect, useState } from 'react';
import { subscribeTicket } from '../lib/tickets';

export function useTicket(ticketId) {
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ticketId) {
      setTicket(null);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    const unsubscribe = subscribeTicket(
      ticketId,
      (data) => {
        setTicket(data);
        setLoading(false);
      },
      // Permission denied (e.g. a client opening someone else's ticket link)
      // reads as "not found" rather than an endless spinner.
      () => {
        setTicket(null);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [ticketId]);

  return { ticket, loading };
}
