const reasonMessages = Object.freeze({
  prepare_rejected: 'com_ui_one_time_reason_prepare_rejected',
  prepare_unconfirmed: 'com_ui_one_time_reason_prepare_unconfirmed',
  submission_rejected: 'com_ui_one_time_reason_submission_rejected',
  submission_unconfirmed: 'com_ui_one_time_reason_submission_unconfirmed',
  waiting: 'com_ui_one_time_reason_waiting',
  needs_action: 'com_ui_one_time_reason_needs_action',
  timed_out: 'com_ui_one_time_reason_timed_out',
  native_failed: 'com_ui_one_time_reason_native_failed',
  native_skipped: 'com_ui_one_time_reason_native_skipped',
  event_rejected: 'com_ui_one_time_reason_event_rejected',
  event_unconfirmed: 'com_ui_one_time_reason_event_unconfirmed',
  unknown: 'com_ui_one_time_reason_unknown',
} as const);

/** Translate only known reason codes. Never render server-provided or legacy detail text. */
export function getOneTimeScheduleDiagnosticKey(reason: unknown) {
  if (reason == null) return null;
  if (typeof reason !== 'string' || !Object.hasOwn(reasonMessages, reason)) {
    return reasonMessages.unknown;
  }
  return reasonMessages[reason as keyof typeof reasonMessages];
}
