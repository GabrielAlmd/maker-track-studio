import * as yup from 'yup';

export function nullableNumber() {
  return yup.number().nullable().transform((value, input) => input === '' ? null : value);
}
