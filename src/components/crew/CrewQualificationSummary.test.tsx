// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { countQualifications } from '../../common/crewQualificationCounts';
import type { CrewQualification } from '../firebase/firestore';
import CrewQualificationSummary from './CrewQualificationSummary';

const q = (id: string, shortForm: string, order: number): CrewQualification => ({
  id,
  shortForm,
  name: `${shortForm} lang`,
  order,
  backgroundColor: '#ff0000',
  color: '#ffffff',
});

describe('CrewQualificationSummary', () => {
  it('zeigt je Qualifikation Kürzel und Anzahl in den Farben aus BlaulichtSMS', () => {
    render(
      <CrewQualificationSummary
        label="Funktionen"
        counts={countQualifications([
          { qualifications: [q('q1', 'ATS', 1)] },
          { qualifications: [q('q1', 'ATS', 1), q('q2', 'MA', 2)] },
        ])}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['ATS 2', 'MA 1']);
    expect(items[0]).toHaveAttribute('title', 'ATS lang: 2');
    expect(items[0]).toHaveStyle({ backgroundColor: '#ff0000', color: '#ffffff' });
    expect(screen.getByRole('list', { name: 'Funktionen' })).toBeInTheDocument();
  });

  it('zeigt nichts ohne Qualifikationen', () => {
    const { container } = render(<CrewQualificationSummary label="Funktionen" counts={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
