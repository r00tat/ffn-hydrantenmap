import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RadioButtonCheckedIcon from '@mui/icons-material/RadioButtonChecked';
import Box from '@mui/material/Box';
import Fab from '@mui/material/Fab';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import GasLiveWidget from './GasLiveWidget';
import RadiacodeLiveWidget from './RadiacodeLiveWidget';
import useRecordingControl from './useRecordingControl';

export default function RecordButton() {
  const tRecording = useTranslations('recording');
  const {
    isRecording,
    isPaused,
    canPause,
    tracks,
    isPositionSet,
    isPositionPending,
    toggle,
    togglePause,
    dialog,
  } = useRecordingControl();

  const handleClick = (event: React.MouseEvent) => {
    event.preventDefault();
    toggle();
  };

  return (
    <>
      <Box
        sx={{
          position: 'absolute',
          bottom: 160,
          left: 16,
          display: 'flex',
          gap: 1,
        }}
      >
        <Tooltip
          title={
            isPositionPending
              ? 'Position wird ermittelt …'
              : !isPositionSet
                ? 'Position aktivieren, um Aufzeichnung zu starten'
                : 'Aufzeichnung'
          }
        >
          <Fab
            color={isRecording ? 'warning' : 'default'}
            aria-label="add"
            size="small"
            onClick={handleClick}
          >
            <RadioButtonCheckedIcon />
          </Fab>
        </Tooltip>
        {isRecording && canPause && (
          <Tooltip title={tRecording(isPaused ? 'resume' : 'pause')}>
            <Fab
              color={isPaused ? 'primary' : 'default'}
              aria-label={tRecording(isPaused ? 'resume' : 'pause')}
              size="small"
              onClick={() => void togglePause()}
            >
              {isPaused ? <PlayArrowIcon /> : <PauseIcon />}
            </Fab>
          </Tooltip>
        )}
      </Box>
      <Stack
        spacing={1}
        sx={{ position: 'absolute', bottom: 120, left: canPause ? 112 : 80 }}
      >
        <RadiacodeLiveWidget visible={!!tracks.radiacode} />
        <GasLiveWidget visible={!!tracks.gas} />
      </Stack>
      {dialog}
    </>
  );
}
