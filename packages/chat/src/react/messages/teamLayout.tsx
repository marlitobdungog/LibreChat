import { createContext, useContext } from 'react';
import type { Context, ReactNode } from 'react';
import type { TMessage } from 'librechat-data-provider';

/**
 * How a chat reads in the team view: like a messenger, not a console. Every turn sits on the
 * left under its author's name and time, with no bubbles, hover actions or model details.
 * `null` (the default) leaves rows as the rest of the app draws them.
 */
export type TeamMessageLayout = {
  /** What the reader's own turns are signed with, "You". */
  userLabel: string;
  /** The round avatar of an author, drawn from the name the row shows. */
  renderAvatar: (label: string, isUser: boolean) => ReactNode;
  /** A divider ("Today", "Dec 16") to draw above a row that starts a new day, else null. */
  dayLabel: (message: TMessage) => string | null;
};

export const TeamMessageLayoutContext: Context<TeamMessageLayout | null> =
  createContext<TeamMessageLayout | null>(null);

export const useTeamMessageLayout = (): TeamMessageLayout | null =>
  useContext(TeamMessageLayoutContext);
