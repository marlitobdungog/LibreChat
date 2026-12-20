import { Controller } from 'react-hook-form';
import { Input, Radio } from '@librechat/client';
import type { ScheduleForm } from './form';
import { useLocalize } from '~/hooks';

export default function Frequency({ f, labelId }: { f: ScheduleForm; labelId: string }) {
  const localize = useLocalize();
  const {
    control,
    frequencyOptions,
    form: { register },
  } = f;
  return (
    <Controller
      name="frequency"
      control={control}
      render={({ field }) => (
        <>
          <Radio
            options={[
              { value: 'once', label: localize('com_ui_schedule_once') },
              { value: 'recurring', label: localize('com_ui_schedule_recurring') },
            ]}
            value={field.value === 'once' ? 'once' : 'recurring'}
            onChange={(value) => field.onChange(value === 'once' ? 'once' : 'daily')}
            fullWidth
            aria-label={localize('com_ui_schedule_frequency')}
          />
          {field.value === 'once' ? (
            <label className="flex flex-col gap-1">
              {localize('com_ui_schedule_date')}
              <Input type="date" {...register('date')} />
            </label>
          ) : (
            <Radio
              options={frequencyOptions}
              value={field.value}
              onChange={(value) => field.onChange(value)}
              fullWidth
              // Five segments no longer fit one row in a phone-width page, and a translated
              // label can push even a desktop one over.
              wrap
              aria-labelledby={labelId}
            />
          )}
        </>
      )}
    />
  );
}
