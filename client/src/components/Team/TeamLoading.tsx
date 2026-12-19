import { useLocalize } from '~/hooks';

/** What shows while the team's first requests are in flight, so the page is never blank. */
export default function TeamLoading() {
  const localize = useLocalize();
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="team-loading"
      className="text-text-secondary flex h-full items-center justify-center gap-2 text-sm"
    >
      <span className="border-border-medium border-t-text-primary size-4 animate-spin rounded-full border-2" />
      {localize('com_ui_loading')}
    </div>
  );
}
