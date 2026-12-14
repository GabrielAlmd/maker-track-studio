import { useEffect, useMemo, useState } from 'react';
import { getMaterials } from '../services/inventoryService';

export function useEstimateStock(enabled = true) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    getMaterials().then(result => { if (active) setRows(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [enabled]);
  const stock = useMemo(() => new Map(rows?.map(row => [row.id, row])), [rows]);
  return { rows, failed, stock };
}
