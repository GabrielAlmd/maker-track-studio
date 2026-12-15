import * as yup from 'yup';
import { parseHundredths } from './moneyInput';

export const textField = (max, required = false) => {
  const field = yup.string().trim().max(max);
  return required ? field.required() : field.default('');
};

export const numberField = (min, max, whole = true) => {
  const field = yup.number().min(min).max(max).required();
  return whole ? field.integer() : field;
};

// Older drafts stored the canonical integer, sometimes as input text. Tag new
// edits so bare strings from those drafts still represent the original units.
export const hundredthsField = (min, max) => numberField(min, max)
  .transform((value, raw) => typeof raw?.decimal === 'string' ? parseHundredths(raw.decimal) : value);
