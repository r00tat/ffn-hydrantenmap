// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FirecallItemTypeIcon from './FirecallItemTypeIcon';

vi.mock('./elements', () => ({
  getItemClass: () => ({
    factory: () => ({
      icon: () => ({
        options: {
          // Wie die Taktische Einheit: quadratische iconSize, das PNG selbst
          // ist aber 387×320 Pixel groß.
          iconUrl: '/icons/taktische_zeichen/Formation_von_Kraeften/Zug.png',
          iconSize: [24, 24],
        },
      }),
    }),
  }),
}));

describe('FirecallItemTypeIcon', () => {
  it('hält das Seitenverhältnis in der quadratischen Box (object-fit: contain)', () => {
    // Ohne `contain` wird das Zeichen verzerrt und Next.js warnt im Browser
    // „rendered with a different aspect ratio than its intrinsic dimensions".
    const { container } = render(<FirecallItemTypeIcon type="tacticalUnit" />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.style.objectFit).toBe('contain');
  });
});
