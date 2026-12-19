import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { QueryKeys } from 'librechat-data-provider';
import { useReinitializeMCPServerMutation } from 'librechat-data-provider/react-query';
import { Button } from '@librechat/client';
import { useLocalize } from '~/hooks';

/**
 * A message with a button: a teammate cannot work until one of its connections is signed in
 * again. A server with OAuth opens its sign-in page; any other is reconnected in place.
 */
export default function AskCard({ name, servers }: { name: string; servers: string[] }) {
  const localize = useLocalize();
  const queryClient = useQueryClient();
  const { mutateAsync: reinitialize } = useReinitializeMCPServerMutation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const signIn = async () => {
    setBusy(true);
    setFailed(false);
    try {
      for (const server of servers) {
        const result = await reinitialize(server);
        if (result.oauthRequired && result.oauthUrl) {
          window.open(result.oauthUrl, '_blank', 'noopener,noreferrer');
        }
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries([QueryKeys.mcpConnectionStatus]);
    }
  };

  return (
    <div
      role="alert"
      data-testid="team-ask-card"
      className="bg-surface-secondary border-status-warning mx-4 mt-3 flex items-center gap-3 rounded-xl border px-4 py-3"
    >
      <p className="flex-1 text-sm">
        {localize('com_team_sign_in_again', { name, servers: servers.join(', ') })}
        {failed && (
          <span className="text-status-error-strong ml-2">
            {localize('com_team_sign_in_failed')}
          </span>
        )}
      </p>
      <Button disabled={busy} onClick={() => void signIn()}>
        {localize('com_team_sign_in_button', { name })}
      </Button>
    </div>
  );
}
