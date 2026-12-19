import { useLocalize } from '~/hooks';
import type { TeammateStatus } from './useTeammateStatus';

/** A small coloured dot: green when the teammate is ready, amber when it needs you. */
export default function StatusDot({ status }: { status?: TeammateStatus }) {
  const localize = useLocalize();
  const needsHelp = status?.state === 'needs_help';
  const label = localize(needsHelp ? 'com_team_status_needs_help' : 'com_team_status_active');
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-status={needsHelp ? 'needs_help' : 'active'}
      className={`inline-block size-2.5 shrink-0 rounded-full ${
        needsHelp ? 'bg-status-warning' : 'bg-status-success'
      }`}
    />
  );
}
