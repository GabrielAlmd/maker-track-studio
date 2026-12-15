import { toFiniteNumber } from '../../utils/formatters';

// Callers render the exact recorded quantities and supply the localized scope.
export default function RecordedProgress({ value, total, label }) {
  const recorded = toFiniteNumber(value);
  const required = toFiniteNumber(total);
  if (!label || recorded === null || required === null || required <= 0 || recorded < 0 || recorded >= required) {
    return null;
  }

  return <progress className="recorded-progress" value={recorded} max={required} aria-label={label} />;
}
