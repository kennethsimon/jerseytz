import { useEffect, useState } from 'react';

export function useDelayedPending(pending: boolean) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setVisible(true), 160);
    return () => {
      window.clearTimeout(timer);
      setVisible(false);
    };
  }, [pending]);
  return pending && visible;
}
