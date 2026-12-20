import { act, render, screen, within } from '@testing-library/react';
import i18n from '../i18n';
import PrintJobCard from './PrintJobCard';

it('relocalizes existing production and legacy cards in place', async () => {
  await i18n.changeLanguage('en');
  const jobs = [0, 1, 3].map(count => ({
    id: `production-${count}`,
    workflow_version: 2,
    model: { state: 'production_runs', name: 'Production runs' },
    units_printed: count,
    filaments: [{ weight_used: 12.5, measurement_state: 'estimated',
      filament: { state: 'available', name: 'Test PLA' } }],
  }));
  const legacy = [
    { id: 'legacy-real', model: { state: 'assigned', name: 'Production runs' } },
    { id: 'legacy-unassigned', model: { state: 'not_assigned', name: 'Model not assigned' },
      filaments: [{ weight_used: 3, filament: { state: 'unavailable', name: 'Unavailable filament' } }] },
    { id: 'legacy-deleted', model: { state: 'deleted', name: 'Deleted model' } },
  ];
  render([...jobs, ...legacy].map(job => <PrintJobCard key={job.id} job={job} />));

  const cards = screen.getAllByRole('article');
  expect(within(cards[0]).getByRole('heading', { name: 'Production runs' })).toBeVisible();
  expect(within(cards[0]).getByText('Recorded material use').parentElement).toHaveTextContent('Not recorded');

  await act(() => i18n.changeLanguage('pt-PT'));
  for (const [index, label] of ['Unidades aceites: 0', 'Unidade aceite: 1', 'Unidades aceites: 3'].entries()) {
    const card = within(cards[index]);
    expect(card.getByRole('heading', { name: 'Execuções de produção' })).toBeVisible();
    expect(card.getByText(label)).toBeVisible();
    expect(card.getByText(/12,5 g \(estimativa\)/)).toBeVisible();
  }
  expect(within(cards[3]).getByRole('heading', { name: 'Production runs' })).toBeVisible();
  expect(within(cards[3]).queryByText(/Unidades aceites/)).not.toBeInTheDocument();
  expect(within(cards[4]).getByRole('heading', { name: 'Modelo não atribuído' })).toBeVisible();
  expect(within(cards[4]).getByText(/Filamento indisponível/)).toBeVisible();
  expect(within(cards[5]).getByRole('heading', { name: 'Modelo eliminado' })).toBeVisible();

  await act(() => i18n.changeLanguage('en'));
  for (const [index, label] of ['Accepted units: 0', 'Accepted unit: 1', 'Accepted units: 3'].entries()) {
    const card = within(cards[index]);
    expect(card.getByRole('heading', { name: 'Production runs' })).toBeVisible();
    expect(card.getByText(label)).toBeVisible();
    expect(card.getByText(/12\.5 g \(estimate\)/)).toBeVisible();
  }
});
