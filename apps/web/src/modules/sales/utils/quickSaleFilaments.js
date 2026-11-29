import { estimateRunMaterials, matchingFilaments, materialStockStatus } from '../../../utils/productionEstimates';

export function quickSaleFilamentChoices({ product, filaments, stock }, quantity, selections) {
  const priced = filaments.filter(filament => !filament.archived && !stock.get(filament.id)?.archived
    && Number.isFinite(filament.avg_price) && filament.avg_price > 0);
  const requirements = product.material_requirements ?? [];
  if (!requirements.length) {
    if (product.is_multicolor || !(product.material_weight > 0)) return [];
    return [{
      key: 'legacy', options: priced, value: priced.find(filament => filament.id === selections.legacy)?.id,
      legacyWeight: product.material_weight + (product.waste_material ?? 0),
    }];
  }

  const estimates = estimateRunMaterials([{ model_id: product.id, planned: quantity }], [product], priced, stock);
  const suggestions = new Map(estimates.flatMap(row => row._sources.map(source => [source.requirementID, row.filament_id])));
  return requirements.filter(requirement => suggestions.has(requirement.id)).map(requirement => {
    const options = matchingFilaments(requirement, priced, stock, true);
    const suggested = suggestions.get(requirement.id);
    const selected = selections[requirement.id];
    const value = selected ? options.find(filament => filament.id === selected)?.id : suggested;
    const substitutesColor = Boolean(value && !matchingFilaments(requirement, options, stock).some(filament => filament.id === value));
    return { key: requirement.id, requirement, options, suggested, value, substitutesColor };
  });
}

export function quickSaleFilamentInputs(choices) {
  const legacy = choices.find(choice => choice.legacyWeight);
  if (legacy) return { legacy_filament_id: legacy.value };
  return {
    filament_mapping: Object.fromEntries(choices.map(choice => [choice.key, choice.value])),
    allow_color_substitution: choices.some(choice => choice.substitutesColor) || undefined,
  };
}

export function quickSaleStockWarnings(choices, stock, quantity) {
  const selected = new Map();
  for (const choice of choices) {
    const filament = choice.options.find(option => option.id === choice.value);
    if (!filament) continue;
    const weight = choice.legacyWeight ?? (choice.requirement.part_weight_g + (choice.requirement.waste_weight_g ?? 0));
    const prior = selected.get(filament.id)?.weight ?? 0;
    selected.set(filament.id, { filament, weight: prior + weight * quantity });
  }
  return [...selected.values()].flatMap(({ filament, weight }) => {
    const balance = stock.get(filament.id);
    const status = materialStockStatus(filament, balance, weight);
    return status === 'available' ? [] : [{ filament, status, grams: balance?.balance?.available / 1000 }];
  });
}
