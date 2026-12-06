import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { subscribeClients } from '../lib/firestore';
import { useAuth } from '../auth/AuthContext';

// Staff see every company. A company manager may only read their own
// company document (rules), so they get a one-item list.
export function useClients() {
  const { isManager, clientId } = useAuth();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isManager) {
      if (!clientId) {
        setClients([]);
        setLoading(false);
        return undefined;
      }
      return onSnapshot(
        doc(db, 'clients', clientId),
        (snap) => {
          setClients(snap.exists() ? [{ id: snap.id, ...snap.data() }] : []);
          setLoading(false);
        },
        () => setLoading(false),
      );
    }
    const unsubscribe = subscribeClients((data) => {
      setClients(data);
      setLoading(false);
    });
    return unsubscribe;
  }, [isManager, clientId]);

  return { clients, loading };
}
