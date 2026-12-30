import { useCallback, useRef, useState } from 'react';
import type { TouchEvent } from 'react';

interface UseSwipeGestureOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  enabled?: boolean;
  threshold?: number;
  velocityThreshold?: number;
}

interface SwipeState {
  startX: number;
  startY: number;
  startTime: number;
  lastX: number;
  lockedAxis: 'none' | 'x' | 'y';
  active: boolean;
}

/**
 * Reusable horizontal touch-swipe hook with axis locking so vertical page
 * scrolling is never blocked, 1:1 drag feedback during touch move, and smooth
 * snap release on touchend/touchcancel.
 */
export function useSwipeGesture({
  onSwipeLeft,
  onSwipeRight,
  enabled = true,
  threshold = 42,
  velocityThreshold = 0.35,
}: UseSwipeGestureOptions) {
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const stateRef = useRef<SwipeState>({
    startX: 0,
    startY: 0,
    startTime: 0,
    lastX: 0,
    lockedAxis: 'none',
    active: false,
  });

  const resetSwipe = useCallback(() => {
    stateRef.current.active = false;
    stateRef.current.lockedAxis = 'none';
    setIsDragging(false);
    setDragOffset(0);
  }, []);

  const onTouchStart = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      if (!enabled || e.touches.length !== 1) return;
      const touch = e.touches[0];
      stateRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        lastX: touch.clientX,
        lockedAxis: 'none',
        active: true,
      };
    },
    [enabled]
  );

  const onTouchMove = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      if (!enabled || !stateRef.current.active || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - stateRef.current.startX;
      const dy = touch.clientY - stateRef.current.startY;

      if (stateRef.current.lockedAxis === 'none') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          stateRef.current.lockedAxis = 'y';
          stateRef.current.active = false;
          setIsDragging(false);
          setDragOffset(0);
          return;
        }
        stateRef.current.lockedAxis = 'x';
        setIsDragging(true);
      }

      if (stateRef.current.lockedAxis === 'x') {
        stateRef.current.lastX = touch.clientX;
        const clamped = Math.max(-180, Math.min(180, dx * 0.85));
        setDragOffset(clamped);
      }
    },
    [enabled]
  );

  const onTouchEnd = useCallback(() => {
    const s = stateRef.current;
    if (!enabled || s.lockedAxis !== 'x') {
      resetSwipe();
      return;
    }

    const dx = s.lastX - s.startX;
    const elapsed = Math.max(1, Date.now() - s.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const shouldTrigger = Math.abs(dx) >= threshold || (Math.abs(dx) >= 20 && velocity >= velocityThreshold);

    resetSwipe();

    if (shouldTrigger) {
      if (dx < 0) {
        onSwipeLeft?.();
      } else {
        onSwipeRight?.();
      }
    }
  }, [enabled, onSwipeLeft, onSwipeRight, resetSwipe, threshold, velocityThreshold]);

  const onTouchCancel = useCallback(() => {
    resetSwipe();
  }, [resetSwipe]);

  return {
    dragOffset,
    isDragging,
    swipeHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    },
  };
}
