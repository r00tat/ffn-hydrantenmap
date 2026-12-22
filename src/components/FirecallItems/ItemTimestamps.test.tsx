// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatTimestamp } from '../../common/time-format';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import ItemTimestamps from './ItemTimestamps';

const CREATED = '2026-12-22T10:00:05.000Z';
const UPDATED = '2026-12-22T11:30:00.000Z';

describe('ItemTimestamps', () => {
  it('shows creation and last change', () => {
    render(<ItemTimestamps item={{ created: CREATED, updatedAt: UPDATED }} />);
    expect(
      screen.getByText(`Angelegt: ${formatTimestamp(CREATED)}`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Zuletzt geändert: ${formatTimestamp(UPDATED)}`),
    ).toBeInTheDocument();
  });

  it('falls back to datum and hides a missing change', () => {
    render(<ItemTimestamps item={{ datum: CREATED }} />);
    expect(screen.getByText(/^Angelegt/)).toBeInTheDocument();
    expect(screen.queryByText(/^Zuletzt/)).toBeNull();
  });

  it('shows nothing instead of the current time without any timestamp', () => {
    const { container } = render(<ItemTimestamps item={{}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
