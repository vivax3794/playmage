import { useEffect, useState } from 'react';
import { useSettings } from '../stores/settings';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Whether looks should stay still: animations off in Settings, or reduced motion asked for by the system. */
export function useStill(): boolean {
  const animations = useSettings((settings) => settings.settings.animations);
  const [reduced, setReduced] = useState(prefersReducedMotion);
  useEffect(() => {
    const query = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
    if (!query) return;
    const change = () => setReduced(query.matches);
    query.addEventListener?.('change', change);
    return () => query.removeEventListener?.('change', change);
  }, []);
  return !animations || reduced;
}
