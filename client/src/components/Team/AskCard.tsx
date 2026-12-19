import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { QueryKeys } from 'librechat-data-provider';
import { useReinitializeMCPServerMutation } from 'librechat-data-provider/react-query';
import { Button } from '@librechat/client';
import { useLocalize } from '~/hooks';
import Avatar from './Avatar';

type AskCardProps = {
  agentId: string;
  name: string;
  src?: string;
  servers: string[];
};

/**
 * A message with a button, in the teammate's own voice: it cannot work until one of its
 * connections is signed in again. A server with OAuth opens its sign-in page; any other is
 * reconnected in place.
 */
export default function AskCard({ agentId, name, src, servers }: AskCardProps) {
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
      className="mx-auto flex w-full items-start gap-3 px-2 py-1.5 md:max-w-3xl xl:max-w-4xl"
    >
      <Avatar name={name} colorKey={agentId} src={src} size={38} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-sm font-bold">{name}</span>
        <p>
          {localize('com_team_sign_in_again', { name, servers: servers.join(', ') })}
          {failed && (
            <span className="text-status-error-strong ml-2">
              {localize('com_team_sign_in_failed')}
            </span>
          )}
        </p>
        <Button
          variant="submit"
          disabled={busy}
          onClick={() => void signIn()}
          className="self-start"
        >
          {localize('com_team_sign_in_button', { name })}
        </Button>
      </div>
    </div>
  );
}
