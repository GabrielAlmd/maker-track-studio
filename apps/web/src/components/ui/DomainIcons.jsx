import { createLucideIcon } from 'lucide-react';

export const FdmPrinter = createLucideIcon('FdmPrinter', [
  ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2, key: 'frame' }],
  ['path', { d: 'M3 8h18M10 8v3l2 2 2-2V8M7 17h10', key: 'gantry' }],
]);

export const FilamentSpool = createLucideIcon('FilamentSpool', [
  ['ellipse', { cx: 8, cy: 12, rx: 5, ry: 8, key: 'flange' }],
  ['path', { d: 'M8 4h8a5 8 0 0 1 0 16H8', key: 'body' }],
  ['circle', { cx: 8, cy: 12, r: 1.5, key: 'hub' }],
]);
