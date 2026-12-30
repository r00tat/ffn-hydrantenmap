'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useFirecallItems } from '../../firebase/firestoreHooks';
import AiAssistantButton from '../../Map/AiAssistantButton';
import AssistantQuery from '../../Map/AssistantQuery';
import { useOnlineOnly } from '../../site/OnlineOnly';
import type { WidgetProps } from '../dashboardContext';

/** The assistant of the map with all its tools: by voice, larger also typed. */
export default function AiAssistantWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.aiAssistant');
  const firecallItems = useFirecallItems();
  const { offline, hint } = useOnlineOnly();
  return (
    <>
      {/* Same place in both sizes: a conversation survives the expanding. */}
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
        <AiAssistantButton
          firecallItems={firecallItems}
          containerSx={{ position: 'static', flexWrap: 'wrap', zIndex: 'auto' }}
        />
        <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 100px' }}>
          {offline ? hint : t('hint')}
        </Typography>
      </Box>
      {size !== 'S' && (
        <Box sx={{ mt: 2 }}>
          <AssistantQuery firecallItems={firecallItems} disabled={offline} />
        </Box>
      )}
    </>
  );
}
