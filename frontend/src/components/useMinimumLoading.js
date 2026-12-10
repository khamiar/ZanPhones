import { useCallback, useRef, useState } from "react";

export function useMinimumLoading(initial = false, duration = 400) {
  const [loading, setLoading] = useState(initial);
  const startedAt = useRef(0);
  const timerRef = useRef(null);

  const start = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    startedAt.current = Date.now();
    setLoading(true);
  }, []);

  const finish = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const elapsed = Date.now() - startedAt.current;
    const remaining = Math.max(0, duration - elapsed);
    timerRef.current = window.setTimeout(() => {
      setLoading(false);
      timerRef.current = null;
    }, remaining);
  }, [duration]);

  return [loading, start, finish];
}
