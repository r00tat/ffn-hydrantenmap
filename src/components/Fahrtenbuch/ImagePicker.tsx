'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { MANGEL_MAX_IMAGES } from '../../common/mangel';

const NO_FILES: File[] = [];

export interface ImagePickerProps {
  /** Storage paths of the stored images. */
  images: string[];
  /** Signed URL per storage path. */
  urls: Record<string, string>;
  loading?: boolean;
  loadError?: boolean;
  /** Newly chosen files; the caller uploads them when saving. */
  pending?: File[];
  onAdd?: (files: File[]) => void;
  onRemove?: (path: string) => void;
  onRemovePending?: (index: number) => void;
  disabled?: boolean;
  /** Thumbnails only. */
  readOnly?: boolean;
}

const THUMB = 96;

/**
 * Thumbnails with camera and gallery buttons, used by defects and inspections.
 * Knows nothing about where the images are stored or who may read them.
 */
export default function ImagePicker({
  images,
  urls,
  loading,
  loadError,
  pending = NO_FILES,
  onAdd,
  onRemove,
  onRemovePending,
  disabled,
  readOnly,
}: ImagePickerProps) {
  const t = useTranslations('fahrtenbuch.maengel');
  const [lightbox, setLightbox] = useState<string>();

  const previews = useMemo(
    () => pending.map((file) => URL.createObjectURL(file)),
    [pending],
  );
  useEffect(
    () => () => previews.forEach((url) => URL.revokeObjectURL(url)),
    [previews],
  );

  const total = images.length + pending.length;
  const full = total >= MANGEL_MAX_IMAGES;

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    // Auf das verbleibende Kontingent kürzen — die Server Action verwirft den
    // Rest ohnehin, und ein Bild, das man sieht, aber nicht bekommt, ist
    // schlimmer als eines, das gar nicht erst angenommen wird.
    if (files.length > 0) onAdd?.(files.slice(0, MANGEL_MAX_IMAGES - total));
    // Zurücksetzen, damit dieselbe Datei ein zweites Mal `change` auslöst.
    event.target.value = '';
  };

  const thumb = {
    position: 'relative' as const,
    width: THUMB,
    height: THUMB,
    borderRadius: 1,
    overflow: 'hidden',
    border: 1,
    borderColor: 'divider',
  };

  return (
    <Box>
      <Typography variant="subtitle2" gutterBottom>
        {t('images')}
      </Typography>

      {!readOnly && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {/* Zwei Knöpfe statt einem: `capture` öffnet direkt die Kamera und
              nimmt damit die Wahl aus der Galerie weg — beides wird gebraucht,
              das Foto vor Ort und das schon geschossene Bild. */}
          <Button
            startIcon={<PhotoCameraIcon />}
            variant="outlined"
            size="small"
            component="label"
            disabled={disabled || full}
          >
            {t('takePhoto')}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={handleFiles}
            />
          </Button>
          <Button
            startIcon={<PhotoLibraryIcon />}
            variant="outlined"
            size="small"
            component="label"
            disabled={disabled || full}
          >
            {t('addImages')}
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={handleFiles}
            />
          </Button>
        </Stack>
      )}
      {loading && <CircularProgress size={20} />}

      {full && !readOnly && (
        <Typography variant="caption" color="text.secondary">
          {t('imagesFull', { count: MANGEL_MAX_IMAGES })}
        </Typography>
      )}

      {loadError && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {t('imagesLoadFailed')}
        </Alert>
      )}

      {total > 0 && (
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{ mt: 1, flexWrap: 'wrap' }}
        >
          {images.map((path, index) => (
            <Box key={path} sx={thumb}>
              <ButtonBase
                onClick={() => urls[path] && setLightbox(urls[path])}
                disabled={!urls[path]}
                sx={{ width: '100%', height: '100%' }}
                aria-label={t('showImage', { index: index + 1 })}
              >
                {urls[path] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={urls[path]}
                    alt={t('showImage', { index: index + 1 })}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <Box sx={{ width: '100%', height: '100%', bgcolor: 'action.hover' }} />
                )}
              </ButtonBase>
              {!readOnly && (
                <IconButton
                  size="small"
                  aria-label={t('removeImage', { index: index + 1 })}
                  onClick={() => onRemove?.(path)}
                  disabled={disabled}
                  sx={{
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    bgcolor: 'background.paper',
                  }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              )}
            </Box>
          ))}

          {pending.map((file, index) => (
            <Box key={`pending-${index}-${file.name}`} sx={thumb}>
              <ButtonBase
                onClick={() => setLightbox(previews[index])}
                sx={{ width: '100%', height: '100%' }}
                aria-label={file.name}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previews[index]}
                  alt={file.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </ButtonBase>
              <IconButton
                size="small"
                aria-label={t('removeImage', {
                  index: images.length + index + 1,
                })}
                onClick={() => onRemovePending?.(index)}
                disabled={disabled}
                sx={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  bgcolor: 'background.paper',
                }}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
        </Stack>
      )}

      {/* Ein Foto vom Schaden wird auf einem Telefon aufgenommen und auf einem
          Telefon angesehen — 96 Pixel genügen dafür nicht. */}
      <Dialog
        open={!!lightbox}
        onClose={() => setLightbox(undefined)}
        maxWidth="lg"
      >
        {lightbox && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={lightbox}
            alt={t('images')}
            style={{ maxWidth: '100%', maxHeight: '90vh', display: 'block' }}
          />
        )}
      </Dialog>
    </Box>
  );
}
