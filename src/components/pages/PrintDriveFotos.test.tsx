// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';

const getState = vi.hoisted(() => vi.fn());
vi.mock('../drive/driveFileActions', () => ({ getFirecallDriveState: getState }));

import PrintDriveFotos from './PrintDriveFotos';

describe('PrintDriveFotos', () => {
  beforeEach(() => {
    getState.mockReset();
  });

  it('druckt Bilder über den eigenen Endpunkt und nennt andere Dateien', async () => {
    getState.mockResolvedValue({
      configured: true,
      files: [
        { id: 'd1', name: 'front.jpg', mimeType: 'image/jpeg' },
        { id: 'd2', name: 'plan.pdf', mimeType: 'application/pdf' },
      ],
    });
    render(<PrintDriveFotos firecallId="fc1" />);
    const img = await screen.findByRole('img', { name: 'front.jpg' });
    expect(img).toHaveAttribute('src', '/api/einsatz/fc1/drive/d1/thumbnail');
    expect(img).not.toHaveAttribute('loading', 'lazy');
    expect(screen.getByText('plan.pdf')).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it('meldet einen Ladefehler nur am Bildschirm', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getState.mockRejectedValue(new Error('offline'));
    render(<PrintDriveFotos firecallId="fc1" />);
    expect(await screen.findByRole('alert')).toHaveClass('no-print');
  });

  it('ohne Dateien kein Abschnitt', async () => {
    getState.mockResolvedValue({ configured: false, files: [] });
    const { container } = render(<PrintDriveFotos firecallId="fc1" />);
    await waitFor(() => expect(getState).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('fragt ohne geladenen Einsatz nicht an', () => {
    render(<PrintDriveFotos firecallId="unknown" />);
    expect(getState).not.toHaveBeenCalled();
  });
});
