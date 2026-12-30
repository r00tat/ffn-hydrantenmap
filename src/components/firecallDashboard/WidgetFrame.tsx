'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CloseIcon from '@mui/icons-material/Close';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Link from '@mui/material/Link';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState, type ComponentType } from 'react';
import {
  largestSize,
  widgetSizes,
  type WidgetId,
  type WidgetSize,
} from '../../common/firecallDashboard';
import FirecallLink from '../site/FirecallLink';
import { WidgetSlotProvider, type WidgetProps } from './dashboardContext';
import WidgetErrorBoundary from './WidgetErrorBoundary';
import { ActionIcon } from './widgetUi';

export interface WidgetEditing {
  first: boolean;
  last: boolean;
  onMove: (delta: number) => void;
  onResize: (size: WidgetSize) => void;
  onRemove: () => void;
}

export interface WidgetFrameProps {
  id: WidgetId;
  title: string;
  /** Page with everything about it. */
  href?: string;
  size: WidgetSize;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  Content: ComponentType<WidgetProps>;
  editing?: WidgetEditing;
}

const SPAN = {
  S: { gridColumn: 'span 1', gridRow: 'span 1' },
  M: { gridColumn: { xs: '1 / -1', md: 'span 2' }, gridRow: { xs: 'auto', md: 'span 2' } },
  L: { gridColumn: '1 / -1', gridRow: 'auto' },
} as const;

/** Card around a widget: title, actions, arrow and, in edit mode, the tools. */
export default function WidgetFrame({
  id,
  title,
  href,
  size,
  expanded,
  onExpandedChange,
  Content,
  editing,
}: WidgetFrameProps) {
  const t = useTranslations('firecallDashboard');
  const [actionsElement, setActionsElement] = useState<HTMLElement | null>(null);
  const slot = useMemo(
    () => ({ actionsElement, expand: () => onExpandedChange(true) }),
    [actionsElement, onExpandedChange],
  );
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging, isOver } =
    useSortable({ id, disabled: !editing });

  const largest = largestSize(id);
  const canExpand = !editing && size !== largest;
  const isExpanded = canExpand && expanded;
  const sizes = widgetSizes(id);

  return (
    <Card
      ref={setNodeRef}
      id={id}
      component="section"
      aria-label={title}
      variant="outlined"
      style={{ transform: CSS.Translate.toString(transform) }}
      sx={{
        ...(isExpanded ? SPAN.L : SPAN[size]),
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        p: 1.5,
        // Below the app bar when the page scrolls to the anchor.
        scrollMarginTop: 80,
        ...(editing && { borderStyle: 'dashed', borderColor: 'primary.main' }),
        ...(isOver && !isDragging && { outline: 3, outlineColor: 'primary.main' }),
        ...(isDragging && { zIndex: 2, boxShadow: 6, position: 'relative' }),
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 32, mb: 0.5 }}>
        {editing && (
          <Box
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={t('edit.drag', { widget: title })}
            sx={{
              display: 'flex',
              mr: 0.5,
              color: 'text.secondary',
              cursor: 'grab',
              // Otherwise the browser scrolls on touch devices.
              touchAction: 'none',
            }}
          >
            <DragIndicatorIcon />
          </Box>
        )}
        <Typography variant="subtitle2" component="h2" noWrap sx={{ flexGrow: 1, minWidth: 0 }}>
          {href && !editing ? (
            <Link component={FirecallLink} href={href} color="inherit" underline="hover">
              {title}
            </Link>
          ) : (
            title
          )}
        </Typography>
        {/* Kept while arranging, otherwise the actions would move into the content. */}
        <Box
          ref={setActionsElement}
          sx={{ display: editing ? 'none' : 'flex', alignItems: 'center' }}
        />
        {canExpand && (
          <ActionIcon
            color="default"
            label={t(isExpanded ? 'collapse' : 'expand', { widget: title })}
            onClick={() => onExpandedChange(!isExpanded)}
          >
            {isExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </ActionIcon>
        )}
        {editing && (
          <ActionIcon
            color="error"
            label={t('edit.remove', { widget: title })}
            onClick={editing.onRemove}
          >
            <CloseIcon />
          </ActionIcon>
        )}
      </Box>
      {editing && (
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
          {!editing.first && (
            <ActionIcon
              label={t('edit.back', { widget: title })}
              onClick={() => editing.onMove(-1)}
            >
              <ArrowBackIcon fontSize="small" />
            </ActionIcon>
          )}
          {!editing.last && (
            <ActionIcon
              label={t('edit.forward', { widget: title })}
              onClick={() => editing.onMove(1)}
            >
              <ArrowForwardIcon fontSize="small" />
            </ActionIcon>
          )}
          {sizes.length > 1 && (
            <ToggleButtonGroup
              exclusive
              size="small"
              value={size}
              aria-label={t('edit.size', { widget: title })}
              onChange={(_, next: WidgetSize | null) => next && editing.onResize(next)}
              sx={{ ml: 'auto', '& .MuiToggleButton-root': { py: 0, px: 1 } }}
            >
              {sizes.map((s) => (
                <ToggleButton key={s} value={s} aria-label={t(`sizes.${s}`)}>
                  {s}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          )}
        </Box>
      )}
      <Box inert={!!editing} sx={{ flexGrow: 1, minWidth: 0, opacity: editing ? 0.6 : 1 }}>
        <WidgetSlotProvider value={slot}>
          <WidgetErrorBoundary widget={id}>
            {/* A whole section is too much while arranging the widgets. */}
            <Content size={isExpanded ? largest : editing && size === 'L' ? sizes[0] : size} />
          </WidgetErrorBoundary>
        </WidgetSlotProvider>
      </Box>
    </Card>
  );
}
