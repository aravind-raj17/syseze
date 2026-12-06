import { useEffect, useState } from 'react';
import { subscribeUsers } from '../lib/users';
import { useAuth } from '../auth/AuthContext';

// Only staff may list users (rules); everyone else gets an empty list.
export function useUsers() {
  const { isStaff } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isStaff) {
      setUsers([]);
      setLoading(false);
      return undefined;
    }
    const unsubscribe = subscribeUsers(
      (data) => {
        setUsers(data);
        setLoading(false);
      },
      () => setLoading(false),
    );
    return unsubscribe;
  }, [isStaff]);

  return { users, loading };
}

export function useStaffUsers() {
  const { users, loading } = useUsers();
  const staff = users.filter((u) => ['admin', 'agent', 'helpdesk', 'standard'].includes(u.role) && u.active !== false);
  return { staff, loading };
}
