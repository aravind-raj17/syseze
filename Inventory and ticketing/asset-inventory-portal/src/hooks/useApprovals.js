import { useEffect, useState } from 'react';
import { subscribeAllApprovals, subscribeTicketApprovals } from '../lib/approvals';
import { useAuth } from '../auth/AuthContext';

export function useTicketApprovals(ticketId) {
  const { isStaff } = useAuth();
  const [approvals, setApprovals] = useState([]);
  useEffect(() => {
    if (!ticketId || !isStaff) {
      setApprovals([]);
      return undefined;
    }
    return subscribeTicketApprovals(ticketId, setApprovals);
  }, [ticketId, isStaff]);
  return approvals;
}

export function useAllApprovals() {
  const { isStaff } = useAuth();
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!isStaff) {
      setLoading(false);
      return undefined;
    }
    return subscribeAllApprovals((rows) => {
      setApprovals(rows);
      setLoading(false);
    });
  }, [isStaff]);
  return { approvals, loading };
}
