import { useGetStartupConfig } from '~/data-provider';
import { schedulesEnabled } from '~/components/SidePanel/Schedules/enabled';

/** Whether this deployment has scheduled chats; without them there are no check-ins to show. */
export default function useSchedulesEnabled(): boolean {
  const { data } = useGetStartupConfig();
  return schedulesEnabled(data?.interface?.schedules);
}
