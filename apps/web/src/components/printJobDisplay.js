import i18n from '../i18n';

export function modelName(job) {
  switch (job.model?.state) {
    case 'production_runs': return i18n.t('production.runs');
    case 'not_assigned': return i18n.t('printJobCard.modelNotAssigned');
    case 'deleted': return i18n.t('printJobCard.modelDeleted');
  }
  return job.model?.name ?? i18n.t('printJobCard.modelNotAssigned');
}

export function filamentName(row) {
  if (row.filament?.state === 'unavailable') return i18n.t('printJobCard.unavailableFilament');
  return row.filament?.name ?? i18n.t('printJobCard.unavailableFilament');
}
