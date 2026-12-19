import { Link } from 'react-router-dom';
import { isConversationUnseen } from '~/utils';
import { useChatsWithAgent } from './useTeammates';
import { formatWhen } from './useTeammateActivity';
import { ResizeHandle, useResizablePanel } from './useResizableWidth';
import { useMediaQuery } from '@librechat/client';
import { useLocalize } from '~/hooks';

type ChatsPanelProps = {
  agentId: string;
  name: string;
  /** The chat that is open now. */
  currentId?: string;
  onClose: () => void;
};

/** Every chat with one teammate, newest first, plus a button to start another. A full screen
 *  on phones, a column beside the chat otherwise. */
export default function ChatsPanel({ agentId, name, currentId, onClose }: ChatsPanelProps) {
  const localize = useLocalize();
  const isWide = useMediaQuery('(min-width: 768px)');
  const panel = useResizablePanel();
  const { chats, query } = useChatsWithAgent(agentId, 20);
  const yesterday = localize('com_ui_date_yesterday');
  return (
    <aside
      aria-label={localize('com_team_chats_with', { name })}
      data-testid="team-chats-panel"
      style={isWide ? { width: panel.width } : undefined}
      className="bg-surface-primary border-border-light z-10 flex flex-col gap-3 overflow-y-auto p-4 max-md:absolute max-md:inset-0 md:relative md:shrink-0 md:border-l"
    >
      {isWide && (
        <ResizeHandle
          edge="left"
          label={localize('com_team_resize_panel')}
          dragging={panel.dragging}
          props={panel.handleProps}
          testId="team-chats-resize"
        />
      )}
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-base font-bold">{localize('com_team_chats_with', { name })}</h2>
        <button
          type="button"
          aria-label={localize('com_ui_close')}
          onClick={onClose}
          className="text-text-secondary hover:bg-surface-hover flex size-9 items-center justify-center rounded-lg"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <Link
        to={`/agents/${agentId}/new`}
        className="team-accent-outline flex h-10 items-center justify-center gap-1.5 rounded-lg font-semibold no-underline"
      >
        + {localize('com_team_new_chat_with', { name })}
      </Link>
      {query.isLoading && (
        <p className="text-text-secondary text-sm">{localize('com_ui_loading')}</p>
      )}
      {!query.isLoading && chats.length === 0 && (
        <p className="text-text-secondary text-sm">{localize('com_team_no_chats')}</p>
      )}
      <ul className="flex flex-col gap-0.5">
        {chats.map((chat) => {
          const open = chat.conversationId === currentId;
          const unseen = !open && isConversationUnseen(chat);
          const when = formatWhen(chat.updatedAt, yesterday);
          return (
            <li key={chat.conversationId}>
              <Link
                to={`/agents/${agentId}/c/${chat.conversationId}`}
                aria-current={open ? 'true' : undefined}
                className={`text-text-primary hover:bg-surface-hover flex items-baseline gap-2 rounded-lg p-2.5 no-underline ${
                  open ? 'bg-surface-secondary' : ''
                }`}
              >
                <span className={`flex-1 truncate ${open || unseen ? 'font-bold' : 'font-medium'}`}>
                  {chat.title || localize('com_ui_new_chat')}
                </span>
                <span className="text-text-secondary shrink-0 text-xs">
                  {open ? `${localize('com_team_open_now')} · ` : ''}
                  {when}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {query.hasNextPage && (
        <button
          type="button"
          className="text-text-secondary self-start text-sm underline"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {localize('com_team_load_more')}
        </button>
      )}
    </aside>
  );
}
