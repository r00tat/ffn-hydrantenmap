'use client';

import { useEffect, useState } from 'react';
import { parseDriveFolderId } from '../../common/drive';
import { openArchiveDriveFolder } from './archiveActions';

export type DriveFolderNameState =
  | { status: 'empty' }
  | { status: 'loading' }
  | { status: 'found'; id: string; name: string }
  | { status: 'error'; code: string };

/** Wartezeit nach dem letzten Tastendruck, bevor das Drive gefragt wird. */
const RESOLVE_DELAY_MS = 400;

/**
 * Name des Ordners zu einer eingegebenen ID oder einem Drive-Link — eine ID
 * allein sagt niemandem, wohin archiviert wird. Gefragt wird über das
 * Dienstkonto (`openArchiveDriveFolder`), verzögert, damit nicht jeder
 * Tastendruck eine Anfrage auslöst. `known` ist ein Ordner, dessen Name schon
 * feststeht (etwa aus dem Picker); dafür entfällt die Anfrage.
 */
export default function useDriveFolderName(
  groupId: string | undefined,
  input: string,
  known?: { id: string; name: string } | null,
): DriveFolderNameState {
  const id = parseDriveFolderId(input);
  const [resolved, setResolved] = useState<{ id: string; state: DriveFolderNameState } | null>(
    null,
  );
  const isKnown = !!known && known.id === id;

  useEffect(() => {
    if (!groupId || !id || isKnown) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      openArchiveDriveFolder(groupId, id)
        .then(
          (result): DriveFolderNameState =>
            result.ok
              ? { status: 'found', id: result.value.id, name: result.value.name }
              : { status: 'error', code: result.code },
        )
        .catch((): DriveFolderNameState => ({ status: 'error', code: 'notFound' }))
        .then((state) => {
          if (!cancelled) setResolved({ id, state });
        });
    }, RESOLVE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [groupId, id, isKnown]);

  if (!id) return { status: 'empty' };
  if (isKnown) return { status: 'found', id, name: known.name };
  if (resolved?.id === id) return resolved.state;
  return { status: 'loading' };
}

const FOLDER_ERROR_CODES = ['notFound', 'notAFolder', 'notInSharedDrive'] as const;

/** Fehlertext zu einem Code aus `openArchiveDriveFolder`; Unbekanntes gilt als nicht gefunden. */
export function folderErrorText(
  t: (key: `picker.openError.${(typeof FOLDER_ERROR_CODES)[number]}`) => string,
  code: string,
): string {
  const known = (FOLDER_ERROR_CODES as readonly string[]).includes(code)
    ? (code as (typeof FOLDER_ERROR_CODES)[number])
    : 'notFound';
  return t(`picker.openError.${known}`);
}
