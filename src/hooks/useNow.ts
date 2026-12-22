import { useEffect, useState } from 'react';

/** Current time that re-renders the component, e.g. for "x seconds ago". */
export default function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
