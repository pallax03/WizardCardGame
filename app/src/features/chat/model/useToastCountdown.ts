import { useEffect, useRef } from "react";

export function useToastCountdown(
  durationMs: number,
  paused: boolean,
  onExpire: () => void,
): void {
  const remainingRef = useRef(durationMs);
  const startedAtRef = useRef(0);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (paused) return;
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onExpireRef.current();
    }, remainingRef.current);

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [paused]);
}
