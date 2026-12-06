import { useEffect, useState } from 'react';
import { subscribeTicketSettings } from '../lib/settings';

export function useTicketSettings() {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  useEffect(() => subscribeTicketSettings((data) => {
    setSettings(data);
    setLoading(false);
  }), []);
  return { settings, loading };
}
