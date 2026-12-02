import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CLASSIFICATIONS, countClassifications } from '@/domain';
import { SummaryTable } from './SummaryTable';

describe('<SummaryTable>', () => {
  it('shows both accuracies and all 9 categories', () => {
    render(
      <SummaryTable
        white={{ name: 'Alice', rating: 1500, title: null }}
        black={{ name: 'Bob', rating: 1480, title: null }}
        summary={{
          w: { accuracy: 84.63, counts: countClassifications(['best', 'best', 'blunder']) },
          b: { accuracy: 71.2, counts: countClassifications(['theory']) },
        }}
      />,
    );
    expect(screen.getByText('84.6')).toBeTruthy();
    expect(screen.getByText('71.2')).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(1 + 1 + CLASSIFICATIONS.length);
  });
});
