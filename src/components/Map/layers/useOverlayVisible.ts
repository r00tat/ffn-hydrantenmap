import { useMemo, useState } from 'react';

/**
 * Ob die eigene Ebene gerade auf der Karte liegt — für Ebenen, die ihre
 * Daten erst laden, wenn jemand sie einschaltet.
 *
 * Die Handler gehören an die `LayerGroup` der Ebene (`eventHandlers`).
 * Leaflet feuert `add`/`remove` an der Ebene selbst bei jedem Ein- und
 * Ausschalten. Das `overlayadd` der Karte reicht nicht: react-leaflet legt
 * eine von Anfang an eingeschaltete Ebene (`checked`) auf die Karte, bevor
 * es sie im Layer-Control einträgt — das Control bemerkt das Hinzufügen nie
 * und feuert nichts. Auf dem Monitor, wo die Ebenen fest eingeschaltet
 * sind, blieben sie sonst leer.
 */
export default function useOverlayVisible() {
  const [visible, setVisible] = useState(false);
  const eventHandlers = useMemo(
    () => ({
      add: () => setVisible(true),
      remove: () => setVisible(false),
    }),
    [],
  );
  return { visible, eventHandlers };
}
