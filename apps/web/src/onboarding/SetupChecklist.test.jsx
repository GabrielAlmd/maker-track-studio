import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DraftContext } from '../drafts/context';
import { FeatureContext } from '../contexts/featureState';
import { getPrinters } from '../services/printerService';
import SetupChecklist from './SetupChecklist';
import i18n from '../i18n';

vi.mock('../services/printerService', () => ({ getPrinters: vi.fn() }));
const empty = { total_models: 0, total_filaments: 0, total_purchases: 0, cost_stats: { calculated_jobs: 0 } };
const scope = 'a16e8539-bbc1-43d0-a5c1-cbcc92132ea3';
const refresh = vi.fn();
function view(summary = empty, sales = false, workspace = scope) {
  return <DraftContext.Provider value={{ scope: workspace }}><FeatureContext.Provider value={{ features: { sales_orders: sales } }}><MemoryRouter><SetupChecklist summary={summary} onRefresh={refresh} /></MemoryRouter></FeatureContext.Provider></DraftContext.Provider>;
}
beforeEach(() => {
  localStorage.clear();
  getPrinters.mockReset().mockResolvedValue([]);
});

it('guides an empty workspace and supplies existing workflow and help links', async () => {
  render(view());
  const region = screen.getByRole('region', { name: 'Set up your first print' });
  await within(region).findAllByText('Remaining');
  expect(within(region).getByRole('progressbar')).toHaveValue(0);
  expect(within(region).getAllByRole('link', { name: 'Configure a printer' })[0]).toHaveAttribute('href', '/printers');
  expect(within(region).getByRole('link', { name: 'Help: Calculate a print job' })).toHaveAttribute('href', '/help/first-print/overview');
  expect(within(region).queryByText('Optional')).not.toBeInTheDocument();
  expect(getPrinters).toHaveBeenCalled();
  await userEvent.click(within(region).getByRole('button', { name: 'Show all step details' }));
  expect(within(region).getByText('Check electricity, labour and machine cost inputs.')).toBeVisible();
});

it('derives partial progress and respects dismiss, resume and reset', async () => {
  const user = userEvent.setup();
  getPrinters.mockResolvedValue([{ id: 'printer' }]);
  const partial = { ...empty, total_models: 1, total_purchases: 1 };
  const { unmount } = render(view(partial, true));
  expect(await screen.findByText('3 of 5 setup steps complete')).toBeVisible();
  expect(screen.getByText('Optional')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Skip for now' }));
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  unmount();
  render(view(partial, true));
  await user.click(screen.getByRole('button', { name: 'Open setup guidance' }));
  expect(await screen.findByText('3 of 5 setup steps complete')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Reset setup preference' }));
  expect(localStorage.getItem('maker-track-studio-onboarding')).toBeNull();
});

it('keeps established workspaces compact and reopens actual progress', async () => {
  getPrinters.mockResolvedValue([{ id: 'printer' }]);
  render(view({ total_models: 1, total_filaments: 1, total_purchases: 0, cost_stats: { calculated_jobs: 1 } }));
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  expect(getPrinters).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Open setup guidance' }));
  expect(await screen.findByText('5 of 5 setup steps complete')).toBeVisible();
});

it('does not count missing or failed data as empty and ignores a replaced workspace preference', async () => {
  getPrinters.mockRejectedValue(new Error('Unavailable'));
  const { rerender } = render(view(null));
  await userEvent.click(screen.getByRole('button', { name: 'Open setup guidance' }));
  await within(screen.getByRole('region')).findByRole('button', { name: 'Try again' });
  await within(screen.getByRole('region')).findAllByText('Unavailable');
  await waitFor(() => expect(screen.getAllByText('Unavailable')).toHaveLength(5));
  await userEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
  rerender(view(empty, false, 'b16e8539-bbc1-43d0-a5c1-cbcc92132ea3'));
  expect(screen.getByRole('region')).toBeVisible();
  expect(screen.getByText('0 of 5 setup steps complete')).toBeVisible();
});

it('renders Portuguese setup guidance and usable navigation', async () => {
  await i18n.changeLanguage('pt-PT');
  try {
    render(view());
    expect(await screen.findByRole('heading', { name: 'Prepare a primeira impressão' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Adicionar ou importar um modelo' })).toHaveAttribute('href', '/models');
  } finally { await i18n.changeLanguage('en'); }
});
