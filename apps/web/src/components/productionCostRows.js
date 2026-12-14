// Dashboard and Print Jobs use the same component order and prefer canonical
// cents when available. Each caller supplies its own legacy euro projection.
export function productionCostRows(t, cents, legacy) {
  return [
    [t('dashboard.filament'), cents?.material_cents, legacy.filament_cost],
    [t('dashboard.electricity'), cents?.energy_cents, legacy.electricity_cost],
    [t('dashboard.machineWear'), cents?.wear_cents, legacy.wear_cost],
    [t('dashboard.labor'), cents?.labor_cents, legacy.labor_cost],
  ];
}
