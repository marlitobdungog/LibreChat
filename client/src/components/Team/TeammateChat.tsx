import { useEffect, useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMediaQuery } from '@librechat/client';
import { TeamMessageLayoutContext } from '@librechat/chat/react';
import type { TeamMessageLayout } from '@librechat/chat/react';
import { useChatsWithAgent, useTeammate } from './useTeammates';
import { rememberChat } from './TeamHome';
import { useTeammateStatuses } from './useTeammateStatus';
import useTeamMessages, { buildDayLabels } from './useTeamMessages';
import { useStatusText } from './StatusDot';
import ProfilePanel from './ProfilePanel';
import ChatsPanel from './ChatsPanel';
import ChatRoute from '~/routes/ChatRoute';
import Avatar from './Avatar';
import { useAuthContext, useLocalize } from '~/hooks';

type Panel = 'profile' | 'chats' | 'none';

const iconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

/** One chat with one teammate: the native chat view under a team header, drawn as messages. */
export default function TeammateChat() {
  const { agentId = '', conversationId } = useParams();
  const [params, setParams] = useSearchParams();
  const localize = useLocalize();
  const { user } = useAuthContext();
  const userName = user?.name || user?.username || localize('com_team_you');
  const isWide = useMediaQuery('(min-width: 768px)');
  const { teammate } = useTeammate(agentId);
  const status = useTeammateStatuses(teammate ? [teammate] : [])[agentId];
  const statusText = useStatusText(status);
  const { chats, query } = useChatsWithAgent(agentId, 20);
  const messages = useTeamMessages(conversationId);

  useEffect(() => {
    if (conversationId && conversationId !== 'new') {
      rememberChat(agentId, conversationId);
    }
  }, [agentId, conversationId]);

  const requested = params.get('panel');
  /* Wide screens open on the profile; a phone opens on the chat. */
  const fallbackPanel: Panel = isWide ? 'profile' : 'none';
  const panel: Panel =
    requested === 'profile' || requested === 'chats' || requested === 'none'
      ? requested
      : fallbackPanel;
  const setPanel = (next: Panel) => {
    const copy = new URLSearchParams(params);
    copy.set('panel', next);
    setParams(copy, { replace: true });
  };
  const toggle = (target: Exclude<Panel, 'none'>) => setPanel(panel === target ? 'none' : target);

  const name = teammate?.name ?? localize('com_team_teammate_fallback');
  const dayLabels = useMemo(
    () =>
      buildDayLabels(messages, (value) => {
        const date = new Date(value);
        const days = Math.round(
          (new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000,
        );
        if (days <= 0) {
          return localize('com_ui_date_today');
        }
        if (days === 1) {
          return localize('com_ui_date_yesterday');
        }
        return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      }),
    [messages, localize],
  );
  const layout = useMemo<TeamMessageLayout>(
    () => ({
      userLabel: localize('com_team_you'),
      renderAvatar: (_label, isUser) =>
        isUser ? (
          <Avatar name={userName} isUser size={38} />
        ) : (
          <Avatar name={name} colorKey={agentId} src={teammate?.avatar?.filepath} size={38} />
        ),
      dayLabel: (message) => dayLabels.get(message.messageId) ?? null,
    }),
    [localize, userName, name, agentId, teammate?.avatar?.filepath, dayLabels],
  );

  const count = `${chats.length}${query.hasNextPage ? '+' : ''}`;
  const pill =
    'border-border-light text-text-primary hover:bg-surface-hover flex h-10 items-center gap-1.5 rounded-lg border px-3 font-medium';
  const iconButton =
    'team-accent-text hover:bg-surface-hover flex size-11 items-center justify-center rounded-full';
  return (
    <div className="team-chat flex h-full flex-col">
      <header className="border-border-light flex min-h-16 items-center gap-2.5 border-b px-3 py-2 md:px-5">
        <Link
          to="/agents/team"
          aria-label={localize('com_team_back')}
          className="team-accent-text flex size-11 items-center justify-center md:hidden"
        >
          <svg {...iconProps} width={22} height={22} strokeWidth={2.2}>
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </Link>
        <Avatar
          name={name}
          colorKey={agentId}
          src={teammate?.avatar?.filepath}
          size={38}
          presence={status}
          showPresence
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate text-base font-bold">{name}</h1>
          <span className="text-text-secondary text-1xs">{statusText}</span>
        </div>
        <button
          type="button"
          aria-pressed={panel === 'chats'}
          onClick={() => toggle('chats')}
          className={`${pill} hidden md:flex ${panel === 'chats' ? 'team-accent-outline' : ''}`}
        >
          <svg {...iconProps} width={16} height={16}>
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
            <path d="M12 7v5l3 2" />
          </svg>
          {localize('com_team_chats_with', { name })} ({count})
        </button>
        <button
          type="button"
          onClick={() => toggle('profile')}
          className={`${pill} hidden md:flex`}
        >
          {localize(panel === 'profile' ? 'com_team_hide_profile' : 'com_team_view_profile')}
        </button>
        <button
          type="button"
          aria-label={localize('com_team_chats_with', { name })}
          aria-pressed={panel === 'chats'}
          onClick={() => toggle('chats')}
          className={`${iconButton} md:hidden`}
        >
          <svg {...iconProps} width={22} height={22}>
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
            <path d="M12 7v5l3 2" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={localize('com_team_profile')}
          onClick={() => toggle('profile')}
          className={`${iconButton} md:hidden`}
        >
          <svg {...iconProps} width={22} height={22}>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 8h.01" />
          </svg>
        </button>
      </header>
      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <TeamMessageLayoutContext.Provider value={layout}>
            <ChatRoute />
          </TeamMessageLayoutContext.Provider>
        </div>
        {panel === 'profile' && teammate && (
          <ProfilePanel agent={teammate} status={status} onClose={() => setPanel('none')} />
        )}
        {panel === 'chats' && (
          <ChatsPanel
            agentId={agentId}
            name={name}
            currentId={conversationId}
            onClose={() => setPanel('none')}
          />
        )}
      </div>
    </div>
  );
}
