import { Link, useParams } from 'react-router-dom';
import { useChatsWithAgent, useTeammate } from './useTeammates';
import { useLocalize } from '~/hooks';

/** `/agents/:agentId/chats`: every chat with this teammate, newest first. */
export default function ChatHistoryPanel() {
  const { agentId = '' } = useParams();
  const { teammate } = useTeammate(agentId);
  const { chats, query } = useChatsWithAgent(agentId, 20);
  const localize = useLocalize();
  return (
    <section className="mx-auto flex h-full max-w-2xl flex-col gap-3 overflow-y-auto p-4">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-lg font-semibold">
          {localize('com_team_chats_with', {
            name: teammate?.name ?? localize('com_team_teammate_fallback'),
          })}
        </h1>
        <Link className="text-sm underline" to={`/agents/${agentId}/new`}>
          {localize('com_ui_new_chat')}
        </Link>
      </div>
      {query.isLoading && <p className="text-text-secondary">{localize('com_ui_loading')}</p>}
      {!query.isLoading && chats.length === 0 && (
        <p className="text-text-secondary">{localize('com_team_no_chats')}</p>
      )}
      <ul className="flex flex-col gap-1">
        {chats.map((chat) => (
          <li key={chat.conversationId}>
            <Link
              to={`/agents/${agentId}/c/${chat.conversationId}`}
              className="hover:bg-surface-hover flex justify-between gap-2 rounded-lg px-3 py-2"
            >
              <span className="truncate">{chat.title || localize('com_ui_new_chat')}</span>
              <time className="text-text-secondary shrink-0 text-xs" dateTime={chat.updatedAt}>
                {chat.updatedAt ? new Date(chat.updatedAt).toLocaleString() : ''}
              </time>
            </Link>
          </li>
        ))}
      </ul>
      {query.hasNextPage && (
        <button
          type="button"
          className="self-start text-sm underline"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {localize('com_team_load_more')}
        </button>
      )}
    </section>
  );
}
