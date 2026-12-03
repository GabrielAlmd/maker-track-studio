import { useFieldArray, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { EntityField, Field } from './BusinessFields';

const limit = 1_000_000;
export default function PrinterEstimateBasis({ prefix = '', control, register, options, errors = {}, model, minutes, retained, changed, allowPlate, defaultPrinter, setValue }) {
  const { t } = useTranslation();
  const field = key => `${prefix}${key}`;
  const basis = useWatch({ control, name: field('printer_basis') });
  const mixName = field('printer_mix');
  const { fields, append, remove } = useFieldArray({ control, name: mixName, keyName: 'formKey' });
  return <>
    <Field label="printerCostBasis" error={errors.printer_basis} options={[
      ['', t('business.choosePrinterBasis')],
      ['machine', t('business.machineEstimate')],
      ...(model || basis === 'planned_mix' ? [['planned_mix', t('business.plannedPrinterMix')]] : []),
      ['global', t('business.quickAppCosts')],
      ...(retained ? [['retained', t('business.retainedPrinterCost')]] : []),
    ]} {...register(field('printer_basis'), { onChange: changed })} />
    {basis === 'machine' && <>
      <EntityField control={control} label="printer" required options={options}
        name={field('printer_id')} error={errors.printer_id} onSelect={changed} />
      {defaultPrinter && <button className="page-action page-action-secondary self-end justify-self-start" type="button" onClick={() => {
        setValue(field('printer_id'), defaultPrinter.id, { shouldValidate: true, shouldDirty: true });
        changed?.();
      }}>{t('business.useDefaultPrinter', { name: defaultPrinter.name })}</button>}
    </>}
    {basis === 'planned_mix' && <fieldset className="space-y-3 rounded-md border ui-border-default p-3 sm:col-span-2">
      <legend className="px-2 font-semibold">{t('business.plannedPrinterMix')}</legend>
      <p className="text-sm ui-text-secondary">{t('business.printerMixHelp')}</p>
      {fields.map((row, index) => {
        const rowError = errors.printer_mix?.[index];
        const name = `${mixName}.${index}`;
        return <div key={row.formKey} className="grid gap-3 sm:grid-cols-2">
          <EntityField control={control} label="printer" required options={options}
            name={`${name}.printer_id`} error={rowError?.printer_id} onSelect={changed} />
          {['mix_units', 'minutes_per_attempt', 'attempted', 'accepted'].map(key => <Field key={key} label={`mix_${key}`}
            type="number" min={1} max={limit} step={1} error={rowError?.[key]} {...register(`${name}.${key}`, { onChange: changed })} />)}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" aria-invalid={Boolean(rowError?.compatible)} {...register(`${name}.compatible`, { onChange: changed })} />
            {t('business.printerCompatible')}
          </label>
          {allowPlate && <details className="sm:col-span-2">
            <summary className="cursor-pointer">{t('business.mixedPlateCost')}</summary>
            <p className="text-sm ui-text-secondary">{t('business.mixedPlateHelp')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {['plate_share_weight', 'plate_total_weight'].map(key => <Field key={key} label={key} type="number"
                min={1} max={1e9} step={1} error={rowError?.[key]} {...register(`${name}.${key}`)} />)}
            </div>
          </details>}
          {rowError?.compatible && <p role="alert" className="ui-text-danger">{t('business.invalidField')}</p>}
          <button type="button" className="page-action page-action-secondary justify-self-start"
            onClick={() => { remove(index); changed?.(); }}>{t('common.remove')}</button>
        </div>;
      })}
      {errors.printer_mix?.message && <p role="alert" className="ui-text-danger">{t('business.invalidField')}</p>}
      <button type="button" className="page-action page-action-secondary" disabled={fields.length >= 20}
        onClick={() => { append({ printer_id: '', compatible: false, mix_units: 1, minutes_per_attempt: minutes || '', attempted: 1, accepted: 1 }); changed?.(); }}>
        {t('business.addMixPrinter')}
      </button>
    </fieldset>}
  </>;
}
