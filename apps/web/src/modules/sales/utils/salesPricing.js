function roundedMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function unitCostFromPrintJobs(jobs = []) {
  const job = jobs.find((candidate) => {
    const totalCost = candidate?.cost?.total_cost;
    const unitsPrinted = Number(candidate?.units_printed);
    return candidate?.cost?.state === 'calculated' && Number.isFinite(totalCost) && totalCost >= 0 && Number.isSafeInteger(unitsPrinted) && unitsPrinted > 0;
  });
  return job ? roundedMoney(Number(job.cost.total_cost) / Number(job.units_printed)) : null;
}

export function suggestedUnitPrice(unitCost, targetProfitPercent) {
  const cost = Number(unitCost);
  const percentage = Number(targetProfitPercent);
  if (unitCost === null || unitCost === '' || targetProfitPercent === '' || targetProfitPercent === null ||
      !Number.isFinite(cost) || cost < 0 || !Number.isFinite(percentage) || percentage < 0) return null;
  const suggestion = cost * (1 + percentage / 100);
  return Number.isFinite(suggestion) ? roundedMoney(suggestion) : null;
}

// The estimate and selling price come from the API. Derive only the live
// display margin from the edited final price, using the server's tie rule.
export function percentFromCents(profit, revenue) {
  if (!Number.isSafeInteger(profit) || !Number.isSafeInteger(revenue) || revenue <= 0) return null;
  const denominator = BigInt(revenue);
  const numerator = BigInt(Math.abs(profit)) * 10_000n;
  const basisPoints = (numerator + denominator / 2n) / denominator;
  if (basisPoints > (profit < 0 ? 1n << 63n : (1n << 63n) - 1n)) return null;
  return Math.sign(profit) * Number(basisPoints) / 100;
}
