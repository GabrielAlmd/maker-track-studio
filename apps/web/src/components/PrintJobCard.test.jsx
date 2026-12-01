import { render, screen } from '@testing-library/react';
import i18n from '../i18n';
import PrintJobCard from './PrintJobCard';

const productionJob = {
  id: 'job', workflow_version: 2, units_printed: 0,
  model: { state: 'production_runs', name: 'Production runs' },
};
const estimate = { id: 'estimate', weight_used: 20, measurement_state: 'estimated' };

it('shows missing consumption and estimated material in Portuguese for a planned job', async () => {
  await i18n.changeLanguage('pt-PT');
  render(<PrintJobCard job={{ ...productionJob, filaments: [estimate] }} />);
  expect(screen.getByText('Material utilizado').nextElementSibling).toHaveTextContent('Não registado');
  expect(screen.getByRole('heading', { name: 'Execuções de produção' })).toBeVisible();
  expect(screen.getByText('Unidades aceites: 0')).toBeVisible();
  expect(screen.getByText(/20 g \(Estimativa\)/)).toBeVisible();
});

it.each([0, 7.5])('reports %s measured grams without counting estimates', async weight => {
  await i18n.changeLanguage('en');
  const measured = { id: 'measured', weight_used: weight, measurement_state: 'verified' };
  render(<PrintJobCard job={{ ...productionJob, filaments: [estimate, measured] }} />);
  expect(screen.getByText('Material used').nextElementSibling).toHaveTextContent(`${weight} g`);
});
