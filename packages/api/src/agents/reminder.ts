/** The authenticated foreground chat message can opt a reminder into a new chat. */
export function confirmsNewReminderChat(
  turn: { text?: unknown; isContinued?: unknown; isRegenerate?: unknown } | undefined,
): boolean {
  if (turn?.isContinued || turn?.isRegenerate || typeof turn?.text !== 'string') {
    return false;
  }
  const prefix = 'new-chat reminder:';
  return (
    turn.text.slice(0, prefix.length).toLowerCase() === prefix &&
    turn.text.slice(prefix.length).trim().length > 0
  );
}
