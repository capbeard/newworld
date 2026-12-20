import { useEffect, useRef, useState } from 'react';

export const TAB_REFRESH_EVENT = 'nw:tab-refresh';

export type NavTabId = 'discover' | 'apps' | 'selfhost' | 'favorites' | 'settings';

interface Options {
  tab: NavTabId;
  onRefresh: () => void | Promise<unknown>;
  threshold?: number;
  maxPull?: number;
  disabled?: boolean;
}

/**
 * Reusable mobile pull-to-refresh + active bottom-tab click-to-refresh hook.
 * Only activates touch pull when scrolled to top (scrollY <= 0).
 */
export function usePullToRefresh({
  tab,
  onRefresh,
  threshold = 56,
  maxPull = 84,
  disabled = false
}: Options): {
  pullDistance: number;
  readyToRefresh: boolean;
  isPulling: boolean;
} {
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const distanceRef = useRef(0);
  const lockedAxisRef = useRef<'none' | 'vertical' | 'horizontal'>('none');

  useEffect(() => {
    const handleTabRefresh = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: string }>).detail;
      if (!detail || detail.tab !== tab) return;
      if (disabled) return;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      void onRefreshRef.current();
    };
    window.addEventListener(TAB_REFRESH_EVENT, handleTabRefresh);
    return () => window.removeEventListener(TAB_REFRESH_EVENT, handleTabRefresh);
  }, [tab, disabled]);

  useEffect(() => {
    if (disabled || typeof window === 'undefined') return;

    const handleTouchStart = (e: TouchEvent) => {
      if (window.scrollY > 1) {
        startYRef.current = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], input, textarea, select')) {
        startYRef.current = null;
        return;
      }
      const touch = e.touches[0];
      if (!touch) return;
      startYRef.current = touch.clientY;
      startXRef.current = touch.clientX;
      lockedAxisRef.current = 'none';
      distanceRef.current = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (startYRef.current === null || startXRef.current === null) return;
      if (window.scrollY > 1) {
        startYRef.current = null;
        distanceRef.current = 0;
        setPullDistance(0);
        setIsPulling(false);
        return;
      }
      const touch = e.touches[0];
      if (!touch) return;
      const dy = touch.clientY - startYRef.current;
      const dx = touch.clientX - startXRef.current;

      if (lockedAxisRef.current === 'none') {
        if (Math.abs(dy) < 10 && Math.abs(dx) < 10) return;
        lockedAxisRef.current = Math.abs(dy) > Math.abs(dx) * 1.2 ? 'vertical' : 'horizontal';
      }

      if (lockedAxisRef.current !== 'vertical' || dy <= 0) {
        distanceRef.current = 0;
        setPullDistance(0);
        setIsPulling(false);
        return;
      }

      const damped = Math.min(maxPull, Math.round(dy * 0.52));
      distanceRef.current = damped;
      setPullDistance(damped);
      setIsPulling(true);
    };

    const handleTouchEnd = () => {
      if (startYRef.current === null) return;
      const finalDist = distanceRef.current;
      startYRef.current = null;
      startXRef.current = null;
      lockedAxisRef.current = 'none';
      distanceRef.current = 0;
      setPullDistance(0);
      setIsPulling(false);
      if (finalDist >= threshold) {
        void onRefreshRef.current();
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [disabled, threshold, maxPull]);

  return {
    pullDistance,
    readyToRefresh: pullDistance >= threshold,
    isPulling
  };
}
