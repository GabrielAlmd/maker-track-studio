// Fixed presentation inputs for all directions. Counts represent recorded
// production and ledger stock. They carry no machine telemetry or live data.
export const jobs = [
  { id: 'PJ-1048', model: 0, printer: 'Workshop A1', material: 0, date: [12, 9, 20], status: 'complete', accepted: 24, required: 24, minutes: 248, cost: 1968 },
  { id: 'PJ-1047', model: 1, printer: 'Workshop MK4S', material: 1, date: [12, 8, 45], status: 'partial', accepted: 36, required: 40, minutes: 282, cost: 6840 },
  { id: 'PJ-1046', model: 1, printer: 'Workshop A1', material: 1, date: [11, 14, 10], status: 'planned', accepted: 0, required: 24, minutes: null, cost: null },
  { id: 'PJ-1045', model: 2, printer: 'Workshop MK4S', material: 2, date: [11, 10, 30], status: 'complete', accepted: 18, required: 18, minutes: 156, cost: 2412 },
  { id: 'PJ-1044', model: 3, printer: 'Workshop A1', material: 0, date: [10, 16, 5], status: 'complete', accepted: 32, required: 32, minutes: 195, cost: 2944 },
];

export const stock = [
  { material: 1, balance: 180, minimum: 250 },
  { material: 0, balance: 1260, minimum: 400 },
  { material: 2, balance: null, minimum: null },
];

export const costParts = { materialCost: 7514, machineCost: 4500, energyCost: 2150 };

export const order = {
  id: 'SO-0216', customer: 'Atelier Vale', model: 1,
  linkedJobs: ['PJ-1047', 'PJ-1046'],
  required: 60, accepted: 36, reserved: 24, shipped: 0,
  total: 24000, received: 9600, outstanding: 14400,
};
