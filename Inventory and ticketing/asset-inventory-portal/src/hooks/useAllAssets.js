import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';

// Dashboard-wide aggregation needs every asset across every client. Pass
// enabled=false for roles without inventory access (the rules would deny it).
export function useAllAssets(enabled = true) {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setAssets([]);
      setLoading(false);
      return undefined;
    }
    const unsubscribe = onSnapshot(
      collection(db, 'assets'),
      (snap) => {
        setAssets(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      () => setLoading(false),
    );
    return unsubscribe;
  }, [enabled]);

  return { assets, loading };
}
