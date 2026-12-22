import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { UpdateContext } from '../platform/updateState';
import Settings from './Settings';
import SoftwareUpdates from './SoftwareUpdates';

const current = {
  installed: '1.1.0', latest: 'v1.2.0', phase: 'available', distribution: 'nsis',
  size: 1024, notes: '<b>Release notes</b>', preferences: { channel: 'stable', mode: 'notify', frequency: 'daily' },
};

function native(status = current) {
  const app = { SetUpdatePreferences: vi.fn(), DownloadUpdate: vi.fn(), CloseForManualUpgrade: vi.fn(), ExportUpdateInstaller: vi.fn() };
  render(<UpdateContext.Provider value={{ app, status, refresh: vi.fn() }}><SoftwareUpdates /></UpdateContext.Provider>);
  return app;
}
it('requires explicit preview and unattended consent and renders release notes as text', async () => {
  const app = native();
  const user = userEvent.setup();
  expect(screen.getByText('<b>Release notes</b>')).toBeVisible();
  for (const [label, value, key] of [['Release channel', 'rc', 'channel'], ['Update preference', 'exit', 'mode']]) {
    const field = screen.getByRole('combobox', { name: label });
    await user.selectOptions(field, value);
    await user.keyboard('{Escape}');
    expect(app.SetUpdatePreferences).not.toHaveBeenCalled();
    await user.selectOptions(field, value);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue' }));
    expect(app.SetUpdatePreferences).toHaveBeenCalledWith({ ...current.preferences, [key]: value }, true);
    app.SetUpdatePreferences.mockClear();
  }
  await user.click(screen.getByRole('button', { name: 'Download package' }));
  expect(app.DownloadUpdate).toHaveBeenCalledOnce();
  expect(app.CloseForManualUpgrade).not.toHaveBeenCalled();
});
it('keeps desktop controls out of the web settings deep link', () => {
  render(<MemoryRouter initialEntries={['/settings?section=updates']}><Settings /></MemoryRouter>);
  expect(screen.queryByRole('tab', { name: 'Software Updates' })).toBeNull();
  expect(screen.getByRole('tab', { name: 'Appearance' })).toHaveAttribute('aria-selected', 'true');
});

it('exports only a verified NSIS installer and does not close the app', async () => {
  const app = native({ ...current, phase: 'verified', path: 'C:/Synthetic/Updates/setup.exe' });
  const user = userEvent.setup();
  const button = screen.getByRole('button', { name: 'Save installer copy…' });
  app.ExportUpdateInstaller.mockResolvedValueOnce('');
  await user.click(button);
  expect(screen.queryByText(/Installer copy saved/)).toBeNull();
  app.ExportUpdateInstaller.mockResolvedValueOnce('C:/Synthetic/Downloads/setup.exe');
  await user.click(button);
  expect(await screen.findByText(/Installer copy saved.*Downloads\/setup.exe/)).toBeVisible();
  expect(app.ExportUpdateInstaller).toHaveBeenCalledTimes(2);
  expect(app.CloseForManualUpgrade).not.toHaveBeenCalled();
});
it.each([
  { phase: 'available', distribution: 'nsis' },
  { phase: 'verified', distribution: 'portable' },
  { phase: 'verified', distribution: 'linux' },
])('does not expose NSIS export in %j', (state) => {
  native({ ...current, ...state });
  expect(screen.queryByRole('button', { name: 'Save installer copy…' })).toBeNull();
});
