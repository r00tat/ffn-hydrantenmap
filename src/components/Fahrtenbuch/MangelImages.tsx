'use client';

import { useEffect, useState } from 'react';
import ImagePicker from './ImagePicker';
import { mangelImageUrls } from './mangelActions';

export interface MangelImagesProps {
  groupId: string;
  /** Gesetzt beim Bearbeiten — nur dann gibt es bereits gespeicherte Bilder. */
  mangelId?: string;
  /** Storage-Pfade der gespeicherten Bilder, die bleiben sollen. */
  images: string[];
  /** Neu gewählte Bilder; hochgeladen wird erst beim Speichern. */
  pending: File[];
  onAdd: (files: File[]) => void;
  onRemove: (path: string) => void;
  onRemovePending: (index: number) => void;
  disabled?: boolean;
}

/**
 * Bilder eines Mangels: Vorschau, Aufnehmen, Auswählen, Entfernen.
 *
 * Gespeicherte Bilder kommen über kurzlebige Signed URLs aus einer Server
 * Action — die `storage.rules` verweigern jedem Client das Lesen, weil die
 * Berechtigung an der Gruppenmitgliedschaft hängt und die in Firestore steht.
 * Neu gewählte Bilder werden hier nur angezeigt; hochgeladen werden sie erst
 * beim Speichern, sonst hinterließe jedes Abbrechen verwaiste Dateien.
 */
export default function MangelImages({
  groupId,
  mangelId,
  images,
  pending,
  onAdd,
  onRemove,
  onRemovePending,
  disabled,
}: MangelImagesProps) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  // Der Anfangswert statt eines `setLoading(true)` im Effekt: Ein synchrones
  // setState im Effektkörper löst eine zweite Renderrunde aus, bevor der
  // Benutzer etwas gesehen hat.
  const [loading, setLoading] = useState(!!mangelId);
  const [loadError, setLoadError] = useState(false);

  // Einmal je Mangel: Die Signaturen gelten eine Stunde, so lange steht kein
  // Dialog offen. Entfernte Bilder verschwinden über `images`, nicht über
  // einen neuen Serveraufruf.
  useEffect(() => {
    if (!mangelId) return;
    let active = true;
    mangelImageUrls(groupId, mangelId)
      .then((result) => {
        if (!active) return;
        if (!result.success || !result.images) {
          setLoadError(true);
          return;
        }
        setUrls(
          Object.fromEntries(result.images.map(({ path, url }) => [path, url])),
        );
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [groupId, mangelId]);

  return (
    <ImagePicker
      images={images}
      urls={urls}
      loading={loading}
      loadError={loadError}
      pending={pending}
      onAdd={onAdd}
      onRemove={onRemove}
      onRemovePending={onRemovePending}
      disabled={disabled}
    />
  );
}
