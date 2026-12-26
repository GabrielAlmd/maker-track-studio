import { render, screen } from '@testing-library/react';
import ComparisonBar from './ComparisonBar';

describe('ComparisonBar', () => {
  it.each([
    [0, 100, '0.0%'],
    [1, 8, '12.5%'],
    [9_000_000_000_000_001, 9_000_000_000_000_001, '100.0%'],
  ])('shows the share of %s against %s', (value, total, share) => {
    const { container } = render(<ComparisonBar value={value} total={total}>Source amount</ComparisonBar>);
    expect(screen.getByText('Source amount')).toBeVisible();
    expect(screen.getByText(share)).toBeVisible();
    expect(container.querySelector('.comparison-track')).toHaveAttribute('aria-hidden', 'true');
  });

  it.each([[null, 100], [10, null], [0, 0], [101, 100], [-1, 100]])(
    'retains the amount when %s and %s cannot be compared',
    (value, total) => {
      const { container } = render(<ComparisonBar value={value} total={total}>Source amount</ComparisonBar>);
      expect(screen.getByText('Source amount')).toBeVisible();
      expect(container.querySelector('.comparison-track')).toBeNull();
    },
  );
});
