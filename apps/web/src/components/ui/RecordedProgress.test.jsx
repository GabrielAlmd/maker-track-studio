import { render, screen } from '@testing-library/react';
import RecordedProgress from './RecordedProgress';

describe('RecordedProgress', () => {
  it('exposes the scoped quantity and retains a recorded zero', () => {
    render(<RecordedProgress value={0} total={12} label="Enclosure, 0 of 12 required units accepted" />);
    const progress = screen.getByRole('progressbar', { name: 'Enclosure, 0 of 12 required units accepted' });
    expect(progress).toHaveAttribute('value', '0');
    expect(progress).toHaveAttribute('max', '12');
  });

  it.each([[null, 12], ['', 12], [2, null], [2, 0], [-1, 12], [Infinity, 12], [12, 12], [13, 12]])(
    'leaves missing, invalid or complete quantities to the visible text (%s of %s)',
    (value, total) => {
      render(<RecordedProgress value={value} total={total} label="Enclosure accepted units" />);
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    },
  );
});
