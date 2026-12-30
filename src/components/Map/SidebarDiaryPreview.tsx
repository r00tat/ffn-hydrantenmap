'use client';

import AddIcon from '@mui/icons-material/Add';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Badge,
  Box,
  Link as MuiLink,
  Tooltip,
  Typography,
} from '@mui/material';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import React, { useState } from 'react';
import { useDiaryEntries } from '../../hooks/useDiaryEntries';
import { useMapEditorCanEdit } from '../../hooks/useMapEditor';
import DiaryEntryRow from '../pages/DiaryEntryRow';
import { useDocumentEntryDialog } from '../pages/useDocumentEntryDialog';

const STORAGE_KEY = 'sidebar-diary-collapsed';
const DISPLAY_LIMIT = 5;

function getInitialAccordionState(): boolean {
  if (typeof window === 'undefined') return true;
  const stored = localStorage.getItem(STORAGE_KEY);
  // stored 'true' means collapsed, so we return the inverse for expanded
  return stored !== 'true';
}

export default function SidebarDiaryPreview() {
  const t = useTranslations('sidebar');
  const { entries, totalCount, diaryCounter } = useDiaryEntries(DISPLAY_LIMIT);
  const canEdit = useMapEditorCanEdit();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [accordionExpanded, setAccordionExpanded] = useState(getInitialAccordionState);
  const entryDialog = useDocumentEntryDialog('diary', diaryCounter, {
    autoFocusField: 'von',
  });

  const handleAccordionChange = (_: React.SyntheticEvent, expanded: boolean) => {
    setAccordionExpanded(expanded);
    localStorage.setItem(STORAGE_KEY, expanded ? 'false' : 'true');
  };

  const handleEntryClick = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  return (
    <Box sx={{ mt: 1.5 }}>
      <Accordion
        expanded={accordionExpanded}
        onChange={handleAccordionChange}
        disableGutters
      >
        <AccordionSummary
          expandIcon={<ExpandMoreIcon />}
          sx={{ minHeight: 44, '& .MuiAccordionSummary-content': { my: 0.75, alignItems: 'center' } }}
        >
          <Badge
            badgeContent={totalCount}
            color="primary"
            max={99}
            sx={{ '& .MuiBadge-badge': { right: -16, top: 10 } }}
          >
            <Typography variant="subtitle2">{t('diary')}</Typography>
          </Badge>
          {canEdit && (
            <Tooltip title={t('addDiaryEntry')}>
              <Box
                component="span"
                role="button"
                tabIndex={0}
                sx={{
                  ml: 'auto',
                  mr: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  borderRadius: '50%',
                  p: 0.25,
                  color: 'primary.main',
                  cursor: 'pointer',
                  '&:hover': { backgroundColor: 'action.hover' },
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  entryDialog.open();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation();
                    e.preventDefault();
                    entryDialog.open();
                  }
                }}
              >
                <AddIcon fontSize="small" />
              </Box>
            </Tooltip>
          )}
        </AccordionSummary>
        <AccordionDetails sx={{ p: 1, pt: 0 }}>

          {entries.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
              Keine Einträge
            </Typography>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
              {entries.map((diary) => (
                <DiaryEntryRow
                  key={diary.id}
                  diary={diary}
                  isExpanded={expandedId === diary.id}
                  onClick={() => handleEntryClick(diary.id!)}
                  canEdit={canEdit}
                />
              ))}
            </Box>
          )}

          <Box sx={{ mt: 1, textAlign: 'center' }}>
            <MuiLink
              component={Link}
              href="/tagebuch"
              variant="body2"
              sx={{ textDecoration: 'none' }}
            >
              Mehr anzeigen →
            </MuiLink>
          </Box>
        </AccordionDetails>
      </Accordion>

      {entryDialog.dialog}
    </Box>
  );
}
