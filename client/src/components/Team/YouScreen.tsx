import { Link, Navigate } from 'react-router-dom';
import { useMediaQuery } from '@librechat/client';
import useAdvancedSetup from './useAdvancedSetup';
import { useAuthContext, useLocalize } from '~/hooks';
import Avatar from './Avatar';

/** `/agents/you`: the phone's You tab: who you are and the way to the rest of the app. */
export default function YouScreen() {
  const isWide = useMediaQuery('(min-width: 768px)');
  const localize = useLocalize();
  const advanced = useAdvancedSetup();
  const { user, logout } = useAuthContext();
  if (isWide) {
    return <Navigate to="/agents" replace />;
  }
  const name = user?.name || user?.username || localize('com_team_you');
  const row =
    'text-text-primary flex min-h-[52px] w-full items-center px-4 text-left no-underline border-b border-border-light last:border-b-0';
  const chevron = (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className="text-text-secondary"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
  return (
    <section className="flex h-full flex-col gap-5 overflow-y-auto px-4 pt-4">
      <h1 className="text-2xl font-bold">{localize('com_team_tab_you')}</h1>
      <div className="flex flex-col items-center gap-1.5">
        <Avatar name={name} isUser size={84} />
        <span className="text-lg font-bold">{name}</span>
        <span className="text-text-secondary text-sm">{localize('com_team_status_active')}</span>
      </div>
      <div className="bg-surface-secondary flex flex-col rounded-2xl">
        <Link to="/c/new" className={row}>
          <span className="flex-1">{localize('com_team_open_full_app')}</span>
          {chevron}
        </Link>
        <Link to={advanced.to} onClick={advanced.onClick} className={row}>
          <span className="flex-1">{localize('com_team_advanced_setup')}</span>
          {chevron}
        </Link>
        <button type="button" className={row} onClick={() => logout()}>
          <span className="flex-1">{localize('com_nav_log_out')}</span>
          {chevron}
        </button>
      </div>
    </section>
  );
}
