import { useLocalize } from '~/hooks';
import type { TeammateStatus } from './useTeammateStatus';

/** The line under a teammate's name: "Active", or what they need from you. */
export function useStatusText(status?: TeammateStatus): string {
  const localize = useLocalize();
  return localize(
    status?.state === 'needs_help' ? 'com_team_status_needs_help' : 'com_team_status_active',
  );
}

/** A small coloured dot: green when the teammate is ready, orange when it needs you. */
export default function StatusDot({ status }: { status?: TeammateStatus }) {
  const label = useStatusText(status);
  const needsHelp = status?.state === 'needs_help';
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-status={needsHelp ? 'needs_help' : 'active'}
      className={`inline-block size-2.5 shrink-0 rounded-full ${
        needsHelp ? 'team-dot-attention' : 'team-dot-online'
      }`}
    />
  );
}
