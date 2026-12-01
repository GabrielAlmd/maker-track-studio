import i18n from '../i18n';

export function modelName(job) {
  if (job.model?.state === 'production_runs') return i18n.t('production.runs');
  return job.model?.name ?? i18n.t('printJobCard.modelNotAssigned');
}

export function filamentName(row) {
  return row.filament?.name ?? i18n.t('printJobCard.unavailableFilament');
}
