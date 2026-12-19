import { useState } from 'react';
import { ListTodo } from 'lucide-react';
import { dataService } from 'librechat-data-provider';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
} from '@librechat/client';
import type { ReactNode } from 'react';
import { useLocalize } from '~/hooks';

const queryKey = (agentId: string) => ['agent-user-instructions', agentId];

/** Lists and removes only this viewer’s private instructions for the selected agent. */
export default function PersonalInstructions({
  agentId,
  showHeading = true,
}: {
  agentId?: string;
  showHeading?: boolean;
}) {
  const localize = useLocalize();
  const queryClient = useQueryClient();
  const query = useQuery(
    queryKey(agentId ?? ''),
    () => dataService.listAgentUserInstructions({ agent_id: agentId! }),
    { enabled: Boolean(agentId), retry: false },
  );
  const remove = useMutation(dataService.deleteAgentUserInstruction, {
    onSuccess: () => queryClient.invalidateQueries(queryKey(agentId ?? '')),
  });

  if (!agentId) return null;

  let instructionsContent: ReactNode;
  if (query.isLoading) {
    instructionsContent = (
      <p className="text-text-secondary mt-2 text-xs" role="status">
        {localize('com_ui_loading')}
      </p>
    );
  } else if (query.isError) {
    instructionsContent = (
      <p className="text-text-destructive mt-2 text-xs" role="alert">
        {localize('com_agents_personal_instructions_error')}
      </p>
    );
  } else if (query.data?.instructions.length) {
    instructionsContent = (
      <ul className="mt-2 space-y-2">
        {query.data.instructions.map((entry) => (
          <li
            key={entry.id}
            className="border-border-light flex items-start gap-2 border-t pt-2 text-sm"
          >
            <span className="text-text-primary min-w-0 flex-1 break-words whitespace-pre-wrap">
              {entry.instruction}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={remove.isLoading}
              aria-label={localize('com_agents_personal_instruction_remove')}
              onClick={() => remove.mutate({ agent_id: agentId, instruction_id: entry.id })}
            >
              {localize('com_agents_personal_instruction_remove')}
            </Button>
          </li>
        ))}
      </ul>
    );
  } else {
    instructionsContent = (
      <p className="text-text-secondary mt-2 text-xs">
        {localize('com_agents_personal_instructions_empty')}
      </p>
    );
  }

  return (
    <section className="border-border-light bg-surface-secondary w-full rounded-lg border p-3 text-left">
      {showHeading && (
        <h3 className="text-text-primary text-sm font-semibold">
          {localize('com_agents_personal_instructions')}
        </h3>
      )}
      <p className="text-text-secondary mt-1 text-xs">
        {localize('com_agents_personal_instructions_desc')}
      </p>
      {instructionsContent}
    </section>
  );
}

/** A Viewer can review and remove their private agent instructions directly from chat. */
export function PersonalInstructionsDialog({ agentId }: { agentId?: string }) {
  const localize = useLocalize();
  const [open, setOpen] = useState(false);
  if (!agentId) return null;

  const label = localize('com_agents_personal_instructions');
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-9 shrink-0"
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
      >
        <ListTodo className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">{label}</span>
      </Button>
      <OGDialog open={open} onOpenChange={setOpen}>
        <OGDialogContent className="w-11/12 max-w-lg">
          <OGDialogHeader>
            <OGDialogTitle>{label}</OGDialogTitle>
          </OGDialogHeader>
          <PersonalInstructions agentId={agentId} showHeading={false} />
        </OGDialogContent>
      </OGDialog>
    </>
  );
}
