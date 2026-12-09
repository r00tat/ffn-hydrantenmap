'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import {
  applyVisibleOrder,
  moveFavorite,
  normalizeFavorites,
  toggleFavorite,
} from '../common/menuFavorites';
import { firestore } from '../components/firebase/firebase';
import { USER_SETTINGS_COLLECTION_ID } from '../components/firebase/firestore';
import { setDocLocal } from '../lib/firestoreClient';
import useFirebaseLogin from './useFirebaseLogin';

export interface MenuFavorites {
  /** Gespeicherte Favoriten-IDs in Anzeigereihenfolge. */
  favorites: string[];
  /** Ohne Anmeldung `false`: dann gibt es weder Sterne noch Favoriten. */
  enabled: boolean;
  isFavorite: (id: string) => boolean;
  toggle: (id: string) => void;
  move: (id: string, delta: number, shown?: ReadonlySet<string>) => void;
  /** Neue Reihenfolge der angezeigten Favoriten, etwa nach dem Ziehen. */
  reorder: (visibleOrder: string[]) => void;
}

const EMPTY: string[] = [];

/**
 * Menü-Favoriten des angemeldeten Benutzers aus `userSettings/{uid}`.
 *
 * Gelesen per Snapshot und geschrieben mit `setDocLocal`: Das Markieren geht
 * damit auch offline, und andere Geräte desselben Benutzers sehen die Änderung
 * sofort. Geschrieben wird immer die ganze Liste — bei gleichzeitigen
 * Änderungen auf zwei Geräten gewinnt die letzte, für eine UI-Einstellung
 * vertretbar.
 */
export default function useMenuFavorites(): MenuFavorites {
  const { uid, isSignedIn } = useFirebaseLogin();
  const enabled = !!(isSignedIn && uid);
  const [state, setState] = useState<{ uid?: string; favorites: string[] }>({
    favorites: EMPTY,
  });

  useEffect(() => {
    if (!enabled || !uid) return;
    const unsubscribe = onSnapshot(
      doc(firestore, USER_SETTINGS_COLLECTION_ID, uid),
      (snapshot) =>
        setState({
          uid,
          favorites: normalizeFavorites(snapshot.data()?.menuFavorites),
        }),
      (err) => console.error('useMenuFavorites failed', err),
    );
    return () => unsubscribe();
  }, [enabled, uid]);

  // Nach einem Benutzerwechsel nie die Liste des vorigen Benutzers zeigen.
  const favorites = enabled && state.uid === uid ? state.favorites : EMPTY;

  const write = useCallback(
    (next: string[]) => {
      if (!enabled || !uid || next === favorites) return;
      // Sofort anzeigen; der Snapshot bestätigt denselben Stand.
      setState({ uid, favorites: next });
      setDocLocal(
        doc(firestore, USER_SETTINGS_COLLECTION_ID, uid),
        { menuFavorites: next, updatedAt: new Date().toISOString() },
        { merge: true },
      );
    },
    [enabled, uid, favorites],
  );

  return {
    favorites,
    enabled,
    isFavorite: (id) => favorites.includes(id),
    toggle: (id) => write(toggleFavorite(favorites, id)),
    move: (id, delta, shown) =>
      write(moveFavorite(favorites, id, delta, shown)),
    reorder: (visibleOrder) =>
      write(applyVisibleOrder(favorites, visibleOrder)),
  };
}
