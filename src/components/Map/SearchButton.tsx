import SearchIcon from '@mui/icons-material/Search';
import Box from '@mui/material/Box';
import Fab from '@mui/material/Fab';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { useMap } from 'react-leaflet';
import { formatDecimal, type CoordinatePair } from '../../common/coordinates';
import { formatUtm } from '../../common/coordinates-grid';
import { parseSearchPosition } from '../../common/coordinateSearch';
import { defaultGeoPosition } from '../../common/geo';
import { OSMPlace, PlacesResponse } from '../../common/osm';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecall from '../../hooks/useFirecall';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import InputDialog from '../dialogs/InputDialog';
import { FirecallItemMarker } from '../FirecallItems/elements/FirecallItemMarker';

function useSearchPlace() {
  const { isSignedIn, user, idToken: token } = useFirebaseLogin();
  return useCallback(
    async (query: string) => {
      if (!isSignedIn || !user) {
        return undefined;
      }
      const response = await fetch(`/api/places`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query,
        }),
      });
      const searchResult = await response.json();
      return searchResult;
    },
    [isSignedIn, token, user]
  );
}

function useAddPlace() {
  const addFirecallItem = useFirecallItemAdd(undefined, { undoable: true });
  const map = useMap();
  return useCallback(
    async (query: string, place: OSMPlace) => {
      const m = new FirecallItemMarker({
        name: place.name || place.display_name || query,
        type: 'marker',
        lat: Number.parseFloat(place.lat) || defaultGeoPosition.lat,
        lng: Number.parseFloat(place.lon) || defaultGeoPosition.lng,
        beschreibung: `${place.name}\n${place.display_name}\n${place.licence}`,
      });

      const item = await addFirecallItem(m.data());
      console.info(`added ${item.id}`);

      map.panTo([m.lat, m.lng]);
    },
    [addFirecallItem, map]
  );
}

/** Nah genug, um eine einzelne Anlage oder ein Haus zu erkennen. */
const POSITION_ZOOM = 16;

/** Wie bei einer Adresse: Marker setzen und hinspringen — aber ohne Netz. */
function useAddPosition() {
  const addFirecallItem = useFirecallItemAdd(undefined, { undoable: true });
  const map = useMap();
  return useCallback(
    async (query: string, { lat, lng }: CoordinatePair) => {
      map.setView([lat, lng], Math.max(map.getZoom(), POSITION_ZOOM));
      const m = new FirecallItemMarker({
        name: formatDecimal(lat, lng),
        type: 'marker',
        lat,
        lng,
        // Die volle Angabe zum Gegenprüfen: Gekürzte Werte hat die Suche ergänzt.
        beschreibung: `${query.trim()}\nUTM: ${formatUtm(lat, lng)}`,
      });
      await addFirecallItem(m.data());
    },
    [addFirecallItem, map]
  );
}

export default function SearchButton() {
  const t = useTranslations('mapUi');
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const searchPlace = useSearchPlace();
  const addPlace = useAddPlace();
  const addPosition = useAddPosition();
  const map = useMap();
  const firecall = useFirecall();

  const handleClose = useCallback(
    async (value?: string) => {
      console.info('Close dialog', value);
      setIsDialogOpen(false);
      if (value) {
        const position = parseSearchPosition(
          value,
          firecall?.lat && firecall?.lng
            ? { lat: firecall.lat, lng: firecall.lng }
            : map.getCenter()
        );
        if (position) {
          await addPosition(value, position);
          return;
        }
        const result: PlacesResponse = await searchPlace(value);
        console.info('Result', result);
        if (result.places?.[0]) {
          addPlace(value, result.places?.[0]);
        }
      }
    },
    [addPlace, addPosition, firecall, map, searchPlace]
  );

  return (
    <>
      {isDialogOpen && (
        <InputDialog
          title={t('searchTitle')}
          onClose={handleClose}
          text={t('searchText')}
          label={t('searchLabel')}
        ></InputDialog>
      )}
      <Box
        sx={{
          // '& > :not(style)': { m: 1 },
          position: 'absolute',
          bottom: 120,
          right: 16,
        }}
      >
        <Tooltip title={t('searchTooltip')}>
          <Fab
            color="default"
            aria-label="search"
            size="small"
            onClick={(event) => {
              event.preventDefault();
              setIsDialogOpen(true);
            }}
          >
            <SearchIcon />
          </Fab>
        </Tooltip>
      </Box>
    </>
  );
}
