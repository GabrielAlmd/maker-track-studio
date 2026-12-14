import { yupResolver } from '@hookform/resolvers/yup';
import { useForm } from 'react-hook-form';
import * as yup from 'yup';
import { parseHundredths } from '../utils/moneyInput';
import { numberField } from '../utils/businessValidation';
import { printerEstimateFields } from '../utils/printerEstimateBasis';

export const maxMinutes = 1_000_000;


const schema = yup.object({
  source: yup.string().oneOf(['manual', 'model']).required(),
  target: yup.string().oneOf(['', 'margin', 'markup']).defined(),
  rate: yup.number().when('target', {
    is: target => Boolean(target),
    then: field => field.transform((_, text) => parseHundredths(text)).integer().min(0).required()
      .test('rate-limit', (value, { parent }) => parent.target !== 'margin' || value < 10000),
    otherwise: field => field.strip(),
  }),
  manual: yup.number().when(['source', '$fromStock'], {
    is: (source, fromStock) => fromStock || source === 'manual', then: () => numberField(1, Number.MAX_SAFE_INTEGER).transform((_, text) => parseHundredths(text)),
    otherwise: field => field.strip(),
  }),
  minutes: yup.number().when(['source', '$fromStock'], {
    is: (source, fromStock) => !fromStock && source === 'model', then: field => field.transform((value, original) => original === '' ? undefined : value)
      .integer().min(1).max(maxMinutes),
    otherwise: field => field.strip(),
  }),
  labor: yup.number().when(['source', '$fromStock'], {
    is: (source, fromStock) => !fromStock && source === 'model', then: () => numberField(0, 1_000_000, false), otherwise: field => field.strip(),
  }),
  printerSettings: yup.object().when(['source', '$fromStock'], {
    is: (source, fromStock) => !fromStock && source === 'model', then: field => field.shape(printerEstimateFields), otherwise: field => field.strip(),
  }),
});

export default function useQuickSaleEstimateForm(fromStock) {
  return useForm({
    resolver: yupResolver(schema),
    context: { fromStock },
    defaultValues: { source: 'model', manual: '', target: 'margin', rate: '', minutes: '', labor: 0, printerSettings: { printer_basis: '', printer_id: '', printer_mix: [] } },
  });
}
