import { ClipboardList, Package, Printer, createLucideIcon } from 'lucide-react';

export const FdmPrinter = createLucideIcon('FdmPrinter', [
  ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2, key: 'frame' }],
  ['path', { d: 'M3 8h18M10 8v3l2 2 2-2V8M7 17h10', key: 'gantry' }],
]);

export const FilamentSpool = createLucideIcon('FilamentSpool', [
  ['ellipse', { cx: 8, cy: 12, rx: 5, ry: 8, key: 'flange' }],
  ['path', { d: 'M8 4h8a5 8 0 0 1 0 16H8', key: 'body' }],
  ['circle', { cx: 8, cy: 12, r: 1.5, key: 'hub' }],
]);

const specimens = [
  { title: 'Physical FDM printer', location: 'Printers and Print Jobs equipment cell', before: Printer, after: FdmPrinter, reason: 'The gantry, nozzle and bed identify equipment used for fabrication.' },
  { title: 'Filament spool / material', location: 'Filament catalogue and Dashboard material balances', before: Package, after: FilamentSpool, reason: 'The flanges and hub distinguish filament from general inventory.' },
  { title: 'Print job record', location: 'Print Jobs navigation and heading', before: Printer, after: ClipboardList, reason: 'A labelled record icon separates jobs from physical equipment.' },
];

function Samples({ icon }) {
  const Icon = icon;
  return <div className="preview-icon-sizes">
    {[16, 20, 24].map(size => <span key={size}><Icon size={size} aria-hidden="true" />{size} px</span>)}
  </div>;
}

export function IconSheet() {
  return <div className="preview-icon-sheet">
    <h1>3D-printing icon candidates</h1>
    <table className="preview-table">
      <thead><tr><th scope="col">Meaning and usage</th><th scope="col">Current</th><th scope="col">Proposed</th></tr></thead>
      <tbody>{specimens.map(({ title, location, before, after, reason }) => <tr key={title}>
        <th scope="row">{title}<small>{location}</small><small>{reason}</small></th>
        <td><Samples icon={before} /></td>
        <td><Samples icon={after} /></td>
      </tr>)}</tbody>
    </table>
    <p className="preview-icon-states">
      <span className="status-badge status-badge-primary"><FdmPrinter size={16} aria-hidden="true" />Selected equipment</span>
      <button className="page-action page-action-secondary" disabled><FilamentSpool size={16} aria-hidden="true" />Unavailable material</button>
    </p>
  </div>;
}
