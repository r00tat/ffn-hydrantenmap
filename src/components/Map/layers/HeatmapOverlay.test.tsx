// @vitest-environment jsdom
import { render } from '@testing-library/react';
import L from 'leaflet';
import { MapContainer } from 'react-leaflet';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import HeatmapOverlay from './HeatmapOverlay';

const drawImage = vi.fn();

// jsdom has no canvas; the real simpleheat must run, because an update of the
// package broke the heatmap without any test or type error.
beforeAll(() => {
  const context = {
    canvas: document.createElement('canvas'),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    putImageData: vi.fn(),
    drawImage,
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
    }),
  };
  HTMLCanvasElement.prototype.getContext = vi.fn(() => context) as never;
  vi.spyOn(L.Map.prototype, 'getSize').mockReturnValue(L.point(200, 200));
});

describe('HeatmapOverlay', () => {
  it('draws every point with the real simpleheat package', () => {
    const { container } = render(
      <MapContainer center={[47.95, 16.85]} zoom={15}>
        <HeatmapOverlay
          points={[
            { lat: 47.95, lng: 16.85, value: 1 },
            { lat: 47.951, lng: 16.851, value: 5 },
          ]}
          config={{ enabled: true, activeKey: 'co', colorMode: 'auto' }}
          allValues={[1, 5]}
        />
      </MapContainer>,
    );
    expect(container.querySelector('.leaflet-heatmap-layer')).not.toBeNull();
    expect(drawImage).toHaveBeenCalledTimes(2);
  });
});
