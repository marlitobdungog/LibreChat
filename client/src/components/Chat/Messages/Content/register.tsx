import { useMemo } from 'react';
import { contentPartsRenderer } from '@librechat/chat/components';
import type { ContentPartsSlotProps } from '@librechat/chat/react';

import { useHideDetails } from '~/components/Team/TeamViewContext';
import { hideTechnicalParts } from '~/components/Team/hideDetails';
import { setAppContentParts } from './Parts/slots';
import { contentSlots } from './ContentParts';

const renderContentParts = contentPartsRenderer(contentSlots);

/** The team view (`/agents`) leaves a message's tool steps and thinking out of it. */
function TeamAwareContent(props: ContentPartsSlotProps) {
  const hideDetails = useHideDetails();
  const content = useMemo(
    () => (hideDetails && props.content ? hideTechnicalParts(props.content) : props.content),
    [hideDetails, props.content],
  );
  return <>{renderContentParts({ ...props, content })}</>;
}

/** Fills the parts host's content slot with the chat package's renderer and this app's slots. */
setAppContentParts((props) => <TeamAwareContent {...props} />);
