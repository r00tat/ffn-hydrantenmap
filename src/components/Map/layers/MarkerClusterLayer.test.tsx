// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import L from 'leaflet';
import { MapContainer, Marker } from 'react-leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MarkerClusterLayer, { type SummaryPosition } from './MarkerClusterLayer';

const icon = L.icon({ iconUrl: '/icons/hydrant.png', iconSize: [20, 20] });

function renderClusters(summaryPosition: SummaryPosition) {
  return render(
    <MapContainer
      center={[47.95, 16.84]}
      zoom={13}
      maxZoom={18}
      zoomAnimation={false}
    >
      <MarkerClusterLayer summaryPosition={summaryPosition}>
        <Marker position={[47.95, 16.84]} icon={icon} />
        <Marker position={[47.9501, 16.8401]} icon={icon} />
      </MarkerClusterLayer>
    </MapContainer>
  );
}

describe('MarkerClusterLayer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    // jsdom has no layout; without a size no cluster is inside the map.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('groups close markers into one cluster named by its count', () => {
    const { container } = renderClusters('off');
    const clusters = container.querySelectorAll('.marker-cluster');
    expect(clusters).toHaveLength(1);
    expect(clusters[0]).toHaveTextContent('2');
    expect(clusters[0]).toHaveAttribute('aria-label', '2');
  });

  it('shows the permanent summary next to the cluster', () => {
    const { container } = renderClusters('right');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(container.querySelector('.leaflet-tooltip')).toHaveTextContent(
      '2 Hydranten'
    );
  });

  it('shows the summary on hover', () => {
    const { container } = renderClusters('hover');
    expect(container.querySelector('.leaflet-tooltip')).toBeNull();
    act(() => {
      container
        .querySelector('.marker-cluster')!
        .dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(container.querySelector('.leaflet-tooltip')).toHaveTextContent(
      '2 Hydranten'
    );
  });

  it('removes its clusters on unmount', () => {
    const { container, unmount } = renderClusters('right');
    unmount();
    expect(container.querySelector('.marker-cluster')).toBeNull();
  });
});
