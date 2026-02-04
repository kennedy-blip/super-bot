import { useState, useEffect, useCallback, useRef } from 'react';

export function useIncognito(enabled: boolean) {
  const [isHidden, setIsHidden] = useState(false);
  const lastTapRef = useRef<number>(0);

  const handleDoubleTap = useCallback((e: TouchEvent) => {
    if (!enabled) return;
    
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 300;
    
    if (now - lastTapRef.current < DOUBLE_TAP_DELAY) {
      e.preventDefault();
      setIsHidden(prev => !prev);
    }
    
    lastTapRef.current = now;
  }, [enabled]);

  useEffect(() => {
    if (enabled) {
      document.addEventListener('touchend', handleDoubleTap);
      return () => {
        document.removeEventListener('touchend', handleDoubleTap);
      };
    } else {
      setIsHidden(false);
    }
  }, [enabled, handleDoubleTap]);

  const toggleVisibility = useCallback(() => {
    if (enabled) {
      setIsHidden(prev => !prev);
    }
  }, [enabled]);

  return { isHidden, toggleVisibility };
}
