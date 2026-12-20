import { act, renderHook } from '@testing-library/react';
import { useResizableWidth } from '../useResizableWidth';

const opts = {
  storageKey: 'test:width',
  defaultWidth: 300,
  min: 200,
  max: 400,
  edge: 'right' as const,
};
const key = (k: string, shiftKey = false) =>
  ({ key: k, shiftKey, preventDefault: jest.fn() }) as never;

describe('useResizableWidth', () => {
  beforeEach(() => localStorage.clear());

  it('starts at the default and restores a stored width, clamped', () => {
    expect(renderHook(() => useResizableWidth(opts)).result.current.width).toBe(300);
    localStorage.setItem('test:width', '9999');
    expect(renderHook(() => useResizableWidth(opts)).result.current.width).toBe(400);
  });

  it('resizes with arrow keys, clamps, and persists', () => {
    const { result } = renderHook(() => useResizableWidth(opts));
    act(() => result.current.handleProps.onKeyDown(key('ArrowRight')));
    expect(result.current.width).toBe(316);
    act(() => result.current.handleProps.onKeyDown(key('ArrowLeft', true)));
    expect(result.current.width).toBe(268);
    act(() => result.current.handleProps.onKeyDown(key('End')));
    expect(result.current.width).toBe(400);
    expect(localStorage.getItem('test:width')).toBe('400');
  });

  it('inverts the arrows for a left-edge handle', () => {
    const { result } = renderHook(() => useResizableWidth({ ...opts, edge: 'left' }));
    act(() => result.current.handleProps.onKeyDown(key('ArrowLeft')));
    expect(result.current.width).toBe(316);
  });

  it('resets on double-click and forgets the stored value', () => {
    const { result } = renderHook(() => useResizableWidth(opts));
    act(() => result.current.handleProps.onKeyDown(key('Home')));
    expect(localStorage.getItem('test:width')).toBe('200');
    act(() => result.current.handleProps.onDoubleClick());
    expect(result.current.width).toBe(300);
    expect(localStorage.getItem('test:width')).toBeNull();
  });
});
