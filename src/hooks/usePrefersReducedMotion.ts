import { useEffect, useState } from 'react';

/** True when the user prefers reduced motion (or the media query is unavailable). */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    // Prefer the safe default when detection is unavailable.
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}
