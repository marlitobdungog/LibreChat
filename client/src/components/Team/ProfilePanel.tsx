import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMediaQuery } from '@librechat/client';
import type { Agent } from 'librechat-data-provider';
import type { TeammateStatus } from './useTeammateStatus';
import { ResizeHandle, useResizablePanel } from './useResizableWidth';
import { ScheduleDetail, ScheduleList } from './ScheduleList';
import { setMuted, useMuted } from './useTeammateActivity';
import useSchedulesEnabled from './useSchedulesEnabled';
import { useSchedulesQuery } from '~/data-provider';
import useAdvancedSetup from './useAdvancedSetup';
import { useTeamView } from './TeamViewContext';
import { useStatusText } from './StatusDot';
import { useLocalize } from '~/hooks';
import Avatar from './Avatar';
import { orderTeamSchedules } from './scheduleOrder';

const buttonClass =
  'border-border-light bg-surface-primary text-text-primary hover:bg-surface-hover h-[38px] rounded-lg border px-3.5 text-sm font-medium';

type ProfilePanelProps = {
  agent: Agent;
  status?: TeammateStatus;
  onClose: () => void;
};

/** A teammate's profile: who they are, what they help with, when they check in, and the way
 *  to their advanced setup. A full screen on phones, a column beside the chat otherwise. */
export default function ProfilePanel({ agent, status, onClose }: ProfilePanelProps) {
  const localize = useLocalize();
  const isWide = useMediaQuery('(min-width: 768px)');
  const panel = useResizablePanel();
  const advanced = useAdvancedSetup(agent.id);
  const enabled = useSchedulesEnabled();
  const schedules = useSchedulesQuery({ enabled, refetchInterval: 5_000 });
  const statusText = useStatusText(status);
  const muted = useMuted(agent.id);
  const { showDetails, setShowDetails } = useTeamView();
  const [openId, setOpenId] = useState<string | null>(null);
  const checkIns = orderTeamSchedules(
    (schedules.data?.schedules ?? []).filter((schedule) => schedule.agent_id === agent.id),
  );
  const open = checkIns.find((schedule) => schedule.id === openId);
  /* An agent's category stands in for its job title when it has a specific one. */
  const categoryKey = `com_agents_category_${agent.category}` as Parameters<typeof localize>[0];
  const categoryLabel = agent.category ? localize(categoryKey) : undefined;
  /* A category without a translation would print its key, so it is left out. */
  const title =
    agent.category !== 'general' && categoryLabel !== categoryKey ? categoryLabel : undefined;
  const heading = 'text-text-secondary text-xs font-semibold';
  const panelClass =
    'bg-surface-primary border-border-light z-10 flex flex-col gap-4.5 overflow-y-auto p-5 max-md:absolute max-md:inset-0 md:relative md:shrink-0 md:border-l';
  const width = isWide ? { width: panel.width } : undefined;
  if (open) {
    return (
      <aside
        aria-label={localize('com_team_profile')}
        data-testid="team-profile"
        style={width}
        className={panelClass}
      >
        <ScheduleDetail schedule={open} onBack={() => setOpenId(null)} />
      </aside>
    );
  }
  return (
    <aside
      aria-label={localize('com_team_profile')}
      data-testid="team-profile"
      style={width}
      className={panelClass}
    >
      {isWide && (
        <ResizeHandle
          edge="left"
          label={localize('com_team_resize_panel')}
          dragging={panel.dragging}
          props={panel.handleProps}
          testId="team-profile-resize"
        />
      )}
      <button
        type="button"
        onClick={onClose}
        className="text-text-secondary self-end text-sm md:hidden"
      >
        {localize('com_ui_close')}
      </button>
      <div className="flex flex-col items-center gap-2 text-center">
        <Avatar name={agent.name} colorKey={agent.id} src={agent.avatar?.filepath} size={96} />
        <h2 className="text-xl font-bold">{agent.name}</h2>
        {title && <span className="text-text-secondary">{title}</span>}
        <span className="text-text-secondary text-1xs flex items-center gap-1.5">
          <span
            className={`size-[9px] rounded-full ${
              status?.state === 'needs_help' ? 'team-dot-attention' : 'team-dot-online'
            }`}
          />
          {statusText}
        </span>
      </div>
      <div className="flex justify-center gap-2">
        <button
          type="button"
          aria-pressed={muted}
          className={buttonClass}
          onClick={() => setMuted(agent.id, !muted)}
        >
          {localize(muted ? 'com_team_unmute' : 'com_team_mute')}
        </button>
      </div>
      <div className="flex flex-col gap-2.5 text-sm">
        <div className="flex flex-col">
          <span className={heading}>{localize('com_team_helps_with')}</span>
          <span>{agent.description || localize('com_team_no_description')}</span>
        </div>
        <div className="flex flex-col">
          <span className={`${heading} mb-1`}>{localize('com_team_scheduled')}</span>
          {checkIns.length === 0 ? (
            <span>{localize('com_team_no_check_ins')}</span>
          ) : (
            <ScheduleList schedules={checkIns} onOpen={setOpenId} />
          )}
        </div>
      </div>
      <label className="text-text-secondary flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={showDetails}
          onChange={(event) => setShowDetails(event.target.checked)}
        />
        {localize('com_team_show_details')}
      </label>
      <Link
        className="text-text-secondary text-1xs mt-auto flex h-8 items-center gap-1.5 self-start no-underline"
        to={advanced.to}
        onClick={advanced.onClick}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
        </svg>
        {localize('com_team_advanced_setup')}
      </Link>
    </aside>
  );
}
