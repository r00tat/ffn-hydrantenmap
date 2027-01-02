import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import Box from '@mui/material/Box';
import { Diary } from '../firebase/firestore';
import { diaryDoneTime } from './diaryRow';

/** "✓ 17:53" in green: when the entry was done. */
export default function DiaryDoneTime({ diary, label }: { diary: Diary; label?: string }) {
  return (
    <Box
      component="span"
      role={label ? 'img' : undefined}
      aria-label={label}
      title={label}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        color: 'success.main',
        typography: 'body2',
        fontWeight: 600,
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
      }}
    >
      <CheckCircleIcon fontSize="small" />
      {diaryDoneTime(diary)}
    </Box>
  );
}
