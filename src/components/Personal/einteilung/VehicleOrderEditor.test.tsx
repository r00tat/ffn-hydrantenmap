// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test-utils/intlRender';
import VehicleOrderEditor from './VehicleOrderEditor';

const vehicles = ['KDTFA', 'RLFA', 'TLFA'];

describe('VehicleOrderEditor', () => {
  it('zeigt die gewählten Fahrzeuge nummeriert, die übrigen darunter', () => {
    renderWithIntl(
      <VehicleOrderEditor vehicleNames={vehicles} value={['RLFA', 'KDTFA']} onChange={vi.fn()} />,
    );
    const names = screen.getAllByText(/^(KDTFA|RLFA|TLFA)$/).map((el) => el.textContent);
    expect(names).toEqual(['RLFA', 'KDTFA', 'TLFA']);
    expect(screen.getByText('1.')).toBeInTheDocument();
    expect(screen.queryByText('3.')).not.toBeInTheDocument();
  });

  it('hängt ein angehaktes Fahrzeug hinten an und nimmt ein abgehaktes heraus', () => {
    const onChange = vi.fn();
    renderWithIntl(
      <VehicleOrderEditor vehicleNames={vehicles} value={['RLFA', 'KDTFA']} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'TLFA rückt aus' }));
    expect(onChange).toHaveBeenLastCalledWith(['RLFA', 'KDTFA', 'TLFA']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'RLFA rückt aus' }));
    expect(onChange).toHaveBeenLastCalledWith(['KDTFA']);
  });
});
