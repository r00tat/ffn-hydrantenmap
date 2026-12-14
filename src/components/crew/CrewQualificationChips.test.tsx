// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CrewQualificationChips from './CrewQualificationChips';

const qual = (shortForm: string, backgroundColor: string, color: string) => ({
  id: `f-${shortForm}`,
  shortForm,
  name: `Qualifikation ${shortForm}`,
  order: 1,
  backgroundColor,
  color,
});

describe('CrewQualificationChips', () => {
  it('zeigt jede Qualifikation mit ihren Farben aus BlaulichtSMS', () => {
    render(
      <CrewQualificationChips
        qualifications={[qual('BOT', '#0000ff', '#ffffff'), qual('TLF', '#ff0000', '#000000')]}
      />,
    );
    const bot = screen.getByText('BOT').closest('.MuiChip-root')!;
    expect(bot).toHaveStyle({ backgroundColor: '#0000ff', color: '#ffffff' });
    expect(screen.getByText('TLF')).toBeInTheDocument();
    // Der volle Name steht als Titel für Maus und Screenreader bereit.
    expect(bot).toHaveAttribute('title', 'Qualifikation BOT');
  });

  it('rendert ohne Qualifikationen nichts', () => {
    const { container } = render(<CrewQualificationChips qualifications={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
});
