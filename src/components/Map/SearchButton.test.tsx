// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';

const { map, addItem, firecall } = vi.hoisted(() => ({
  map: {
    setView: vi.fn(),
    panTo: vi.fn(),
    getZoom: vi.fn(() => 12),
    getCenter: vi.fn(() => ({ lat: 47.1, lng: 16.3 })),
  },
  firecall: { current: {} as { lat?: number; lng?: number } },
  addItem: vi.fn(async (_item: unknown) => ({ id: 'neu' })),
}));
vi.mock('react-leaflet', () => ({ useMap: () => map }));
vi.mock('../../hooks/useFirecall', () => ({ default: () => firecall.current }));
vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => addItem }));
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ isSignedIn: true, user: {}, idToken: 'token' }),
}));
vi.mock('../FirecallItems/elements/FirecallItemMarker', () => ({
  FirecallItemMarker: class {
    lat: number;
    lng: number;
    constructor(private item: { lat: number; lng: number }) {
      this.lat = item.lat;
      this.lng = item.lng;
    }
    data() {
      return this.item;
    }
  },
}));

import SearchButton from './SearchButton';

async function search(text: string) {
  const user = userEvent.setup();
  renderWithIntl(<SearchButton />);
  await user.click(screen.getByRole('button', { name: 'search' }));
  await user.type(screen.getByRole('textbox'), `${text}{Enter}`);
}

describe('SearchButton', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    firecall.current = {};
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('springt zu Koordinaten, ohne die Adresssuche zu fragen', async () => {
    await search('16.91062° 47.95622°');
    await waitFor(() => expect(addItem).toHaveBeenCalled());
    expect(map.setView).toHaveBeenCalledWith([47.95622, 16.91062], 16);
    expect(addItem.mock.calls[0][0]).toMatchObject({
      name: '47.95622, 16.91062',
      lat: 47.95622,
      lng: 16.91062,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ergänzt gekürzte UTM-Werte beim Einsatzort und zeigt sie voll an', async () => {
    firecall.current = { lat: 47.9485, lng: 16.8482 };
    await search('38002 12229');
    await waitFor(() => expect(addItem).toHaveBeenCalled());
    expect(addItem.mock.calls[0][0]).toMatchObject({
      beschreibung: '38002 12229\nUTM: 33T 638002 5312229',
    });
  });

  it('nimmt ohne Einsatzort die Kartenmitte', async () => {
    await search('00546 12571');
    await waitFor(() => expect(addItem).toHaveBeenCalled());
    expect(addItem.mock.calls[0][0]).toMatchObject({
      beschreibung: '00546 12571\nUTM: 33T 600546 5212571',
    });
  });

  it('sucht eine Adresse weiterhin über den Server', async () => {
    fetchMock.mockResolvedValue({
      json: async () => ({ places: [{ name: 'Rathaus', lat: '47.9', lon: '16.8' }] }),
    });
    await search('Hauptplatz 1');
    await waitFor(() => expect(map.panTo).toHaveBeenCalledWith([47.9, 16.8]));
    expect(fetchMock).toHaveBeenCalledWith('/api/places', expect.anything());
    expect(map.setView).not.toHaveBeenCalled();
  });
});
