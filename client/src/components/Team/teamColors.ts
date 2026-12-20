/** One colour per teammate, the same everywhere the teammate shows. */
const PALETTE = ['#0E6E66', '#4652B8', '#B4540A', '#7446A8', '#2F7D4E', '#B03A5B'];

export const USER_COLOR = '#5B6B75';

export function agentColor(key?: string | null): string {
  const text = key ?? '';
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}
