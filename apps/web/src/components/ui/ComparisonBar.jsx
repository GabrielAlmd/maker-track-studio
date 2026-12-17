import { formatPercentage, toFiniteNumber } from '../../utils/formatters';

// The amount and its share remain readable independently of the track.
export default function ComparisonBar({ value, total, children }) {
  const part = toFiniteNumber(value);
  const whole = toFiniteNumber(total);
  const share = part !== null && whole !== null && whole > 0 && part >= 0 && part <= whole
    ? part / whole * 100
    : null;

  return <>
    <div className="comparison-amount">
      <span>{children}</span>
      {share !== null && <small>{formatPercentage(share)}</small>}
    </div>
    {share !== null && <span className="comparison-track" aria-hidden="true">
      <span style={{ width: `${share}%` }} />
    </span>}
  </>;
}
