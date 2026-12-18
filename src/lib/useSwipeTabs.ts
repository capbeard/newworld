import { useRef, type TouchEvent } from 'react';

const IGNORE_SELECTOR =
  '.overflow-x-auto, [data-no-swipe], input, textarea, select, pre, code';

export function useSwipeNavigation(options: {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
}) {
  const startRef = useRef<{ x: number; y: number; time: number; blocked: boolean } | null>(null);

  const onTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) {
      startRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const blocked = Boolean(target?.closest(IGNORE_SELECTOR));
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), blocked };
  };

  const onTouchEnd = (e: TouchEvent<HTMLElement>) => {
    const start = startRef.current;
    startRef.current = null;
    if (!start || start.blocked || e.changedTouches.length !== 1) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const elapsed = Date.now() - start.time;

    if (elapsed > 650 || Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.4) {
      return;
    }

    if (dx < 0) options.onSwipeLeft?.();
    else if (dx > 0) options.onSwipeRight?.();
  };

  const onTouchCancel = () => {
    startRef.current = null;
  };

  return { onTouchStart, onTouchEnd, onTouchCancel };
}

export function useSwipeTabs<T extends string>(
  tabs: readonly T[],
  activeTab: T,
  onSelect: (tab: T) => void
) {
  return useSwipeNavigation({
    onSwipeLeft: () => {
      const idx = tabs.indexOf(activeTab);
      if (idx !== -1 && idx < tabs.length - 1) {
        onSelect(tabs[idx + 1]);
      }
    },
    onSwipeRight: () => {
      const idx = tabs.indexOf(activeTab);
      if (idx > 0) {
        onSelect(tabs[idx - 1]);
      }
    }
  });
}
