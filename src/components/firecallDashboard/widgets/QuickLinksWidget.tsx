'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { useDrawerItems } from '../../site/drawerItems';
import FirecallLink from '../../site/FirecallLink';
import { useDashboard, type WidgetProps } from '../dashboardContext';

/** All pages of the firecall, as in the menu and with the same permissions. */
export default function QuickLinksWidget(_props: WidgetProps) {
  const { firecall } = useDashboard();
  const { directItems, groups, isVisible } = useDrawerItems();
  const items = [...directItems, ...groups.flatMap((g) => g.children)].filter(
    (item) => item.einsatzSection != null && item.id !== 'details' && isVisible(item),
  );
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
      {items.map((item) => (
        <Button
          key={item.id}
          size="small"
          variant="outlined"
          startIcon={item.icon}
          component={FirecallLink}
          href={`/einsatz/${firecall.id}${item.einsatzSection ? `/${item.einsatzSection}` : ''}`}
        >
          {item.text}
        </Button>
      ))}
    </Box>
  );
}
