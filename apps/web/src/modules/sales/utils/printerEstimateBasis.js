import * as yup from 'yup';
import { numberField } from './businessValidation';

const limit = 1_000_000;

export const printerEstimateFields = {
  printer_basis: yup.string().oneOf(['machine', 'global', 'planned_mix', 'retained']).required(),
  printer_id: yup.string().when('printer_basis', {
    is: 'machine', then: field => field.required(), otherwise: field => field.strip(),
  }),
  printer_mix: yup.array().when('printer_basis', {
    is: 'planned_mix',
    then: field => field.required().min(1).max(20).of(yup.object({
      printer_id: yup.string().required(),
      compatible: yup.boolean().oneOf([true]).required(),
      mix_units: numberField(1, limit),
      minutes_per_attempt: numberField(1, limit),
      attempted: numberField(1, limit),
      accepted: numberField(1, limit).max(yup.ref('attempted')),
      plate_share_weight: yup.number().transform((value, raw) => raw === '' ? undefined : value).integer().min(1).max(1e9),
      plate_total_weight: yup.number().transform((value, raw) => raw === '' ? undefined : value).integer().min(1).max(1e9),
    })).test('distinct', 'Choose distinct printers', rows => new Set(rows?.map(row => row.printer_id)).size === rows?.length),
    otherwise: field => field.strip(),
  }),
};

export function printerEstimatePayload({ printer_basis, printer_id, printer_mix }) {
  if (printer_basis === 'machine') return { printer_id };
  if (printer_basis === 'planned_mix') return { printer_basis, printer_mix };
  return printer_basis === 'global' ? { printer_basis } : {};
}
