import { hundredthsField } from './businessValidation';

it('retains the units of legacy draft values and parses tagged edited decimals exactly', () => {
  const field = hundredthsField(0, Number.MAX_SAFE_INTEGER);
  for (const [value, expected] of [
    [1200, 1200], ['1200', 1200], ['0', 0],
    [{ decimal: '12.00' }, 1200], [{ decimal: '12,5' }, 1250],
    [{ decimal: '90071992547409,91' }, Number.MAX_SAFE_INTEGER],
  ]) {
    expect(field.validateSync(JSON.parse(JSON.stringify(value)))).toBe(expected);
  }
});

it('rejects invalid precision and bounds without rounding or coercing input to zero', () => {
  const field = hundredthsField(0, 9999);
  expect(field.validateSync({ decimal: '99,99' })).toBe(9999);
  for (const decimal of ['', '100', '12,505', '-1', '1e1']) {
    expect(() => field.validateSync({ decimal })).toThrow();
  }
});
