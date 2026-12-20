import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../../../i18n';
import EstimateExplanation from './EstimateExplanation';

const item = {
  quantity: 100,
  assumptions: {
    printer_basis: 'planned_mix',
    printer_mix: [
      { printer_id: 'p1', mix_units: 60, attempted: 2, accepted: 1, minutes_per_attempt: 20 },
      { printer_id: 'p2', mix_units: 40, attempted: 1, accepted: 1, minutes_per_attempt: 10 },
    ],
    materials: [{ weight_g: 10, waste_g: null }],
  },
  estimate: {
    unit_cents: 142, total_cents: 14200,
    line_components: { material_cents: 3200, energy_cents: 200, wear_cents: 10800, labor_cents: 0,
      post_process_cents: 0, other_cents: 0, total_cents: 14200 },
  },
  sources: {
    calculator_version: 3, materials: [{ name: 'PLA', price_eur_per_kg: 20 }],
    printers: [{ printer_id: 'p1', printer_name: 'Printer A', config: { machine_cost_mode: 0 } },
      { printer_id: 'p2', printer_name: 'Printer B', config: { machine_cost_mode: 1 } }],
  },
};

it.each(['en', 'pt-PT'])('displays captured weighted costs and preserves an unsaved form in %s', async language => {
  await i18n.changeLanguage(language);
  const user = userEvent.setup();
  render(<form><input aria-label="Draft" defaultValue="unsaved" /><EstimateExplanation item={item} saved /></form>);
  const disclosure = screen.getByText(i18n.t('costExplanation.inspect'));
  await user.tab();
  expect(screen.getByRole('textbox')).toHaveFocus();
  await user.click(disclosure);
  expect(disclosure.closest('details')).toHaveAttribute('open');
  expect(screen.getByText('Printer A')).toBeVisible();
  expect(screen.getByText('60')).toBeVisible();
  expect(screen.getByText('40')).toBeVisible();
  expect(screen.getAllByText(language === 'en' ? '€142.00' : /^142,00/)).toHaveLength(1);
  expect(screen.getAllByText(language === 'en' ? '€0.00' : /^0,00/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(i18n.t('common.dataUnavailable')).length).toBeGreaterThan(0);
  expect(screen.getByRole('textbox')).toHaveValue('unsaved');
  await i18n.changeLanguage('en');
});
