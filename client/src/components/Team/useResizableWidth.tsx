import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

const STEP = 16;
const BIG_STEP = 48;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function readStored(key: string, fallback: number, min: number, max: number) {
  try {
    const raw = Number(localStorage.getItem(key));
    return raw > 0 ? clamp(raw, min, max) : fallback;
  } catch {
    return fallback;
  }
}

interface Options {
  storageKey: string;
  defaultWidth: number;
  min: number;
  max: number;
  /** Which side of the column the handle sits on: dragging right grows a `right`-edge column. */
  edge: 'left' | 'right';
}

/** A column width the user can drag, nudge with arrow keys, reset by double-click, and that is
 *  remembered in localStorage. */
export function useResizableWidth({ storageKey, defaultWidth, min, max, edge }: Options) {
  const [width, setWidth] = useState(() => readStored(storageKey, defaultWidth, min, max));
  const [dragging, setDragging] = useState(false);
  const start = useRef({ x: 0, w: 0 });
  const latest = useRef(width);
  latest.current = width;

  const persist = useCallback(
    (w: number) => {
      try {
        if (w === defaultWidth) {
          localStorage.removeItem(storageKey);
        } else {
          localStorage.setItem(storageKey, String(w));
        }
      } catch {
        /* storage unavailable: the width just won't be remembered */
      }
    },
    [storageKey, defaultWidth],
  );

  const commit = useCallback(
    (w: number) => {
      const next = clamp(Math.round(w), min, max);
      setWidth(next);
      persist(next);
    },
    [min, max, persist],
  );

  useEffect(() => {
    if (!dragging) {
      return;
    }
    const prev = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';
    return () => {
      document.body.style.cursor = prev;
    };
  }, [dragging]);

  const sign = edge === 'right' ? 1 : -1;
  const handleProps = {
    role: 'separator' as const,
    'aria-orientation': 'vertical' as const,
    'aria-valuenow': width,
    'aria-valuemin': min,
    'aria-valuemax': max,
    tabIndex: 0,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current = { x: e.clientX, w: latest.current };
      setDragging(true);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (dragging) {
        setWidth(clamp(start.current.w + sign * (e.clientX - start.current.x), min, max));
      }
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      if (!dragging) {
        return;
      }
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragging(false);
      commit(latest.current);
    },
    onPointerCancel: () => {
      setDragging(false);
      commit(latest.current);
    },
    onDoubleClick: () => commit(defaultWidth),
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? BIG_STEP : STEP;
      const grow = edge === 'right' ? 'ArrowRight' : 'ArrowLeft';
      const shrink = edge === 'right' ? 'ArrowLeft' : 'ArrowRight';
      if (e.key === grow) {
        commit(latest.current + step);
      } else if (e.key === shrink) {
        commit(latest.current - step);
      } else if (e.key === 'Home') {
        commit(min);
      } else if (e.key === 'End') {
        commit(max);
      } else if (e.key === 'Enter') {
        commit(defaultWidth);
      } else {
        return;
      }
      e.preventDefault();
    },
  };

  return { width, dragging, handleProps };
}

interface HandleProps {
  edge: 'left' | 'right';
  label: string;
  dragging: boolean;
  props: ReturnType<typeof useResizableWidth>['handleProps'];
  testId: string;
}

/** The thin draggable strip on a column's inner edge. Hidden on phones. */
export function ResizeHandle({ edge, label, dragging, props, testId }: HandleProps) {
  return (
    <div
      {...props}
      aria-label={label}
      data-testid={testId}
      className={`team-resize-handle absolute inset-y-0 z-20 hidden w-1.5 cursor-col-resize touch-none md:block ${
        edge === 'right' ? '-right-0.5' : '-left-0.5'
      } ${dragging ? 'is-dragging' : ''}`}
    />
  );
}

/** The right-hand panel (profile or chat list): both share one remembered width. */
export const useResizablePanel = () =>
  useResizableWidth({
    storageKey: 'team:panelWidth',
    defaultWidth: 320,
    min: 260,
    max: 560,
    edge: 'left',
  });
