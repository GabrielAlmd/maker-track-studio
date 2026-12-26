import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import DataBackupsSection from './DataBackupsSection';
import i18n from '../i18n';
import { exportDesktopData, importDesktopData } from '../services/appConfigService';
import { DraftContext } from '../drafts/context';
import { deferred } from '../test/apiFixtures';

vi.mock('../services/appConfigService', () => ({ exportDesktopData: vi.fn(), importDesktopData: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

describe('Backup restore UI (D01)', () => {
  beforeEach(() => vi.resetAllMocks());

  it.each(['Cancel', 'Escape'])('dismisses by %s without importing or refreshing drafts', async (action) => {
    const user = userEvent.setup();
    const refresh = vi.fn();
    render(<DraftContext.Provider value={{ refresh }}><DataBackupsSection /></DraftContext.Provider>);
    const file = new File(['synthetic archive'], '<fixture>.zip', { type: 'application/zip' });
    const selector = screen.getByLabelText('Desktop backup file');
    await user.upload(selector, file);
    const button = screen.getByRole('button', { name: 'Import Backup' });
    await user.click(button);
    expect(screen.getByRole('dialog')).toHaveTextContent('<fixture>.zip');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    if (action === 'Escape') await user.keyboard('{Escape}');
    else await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(selector.files[0]).toBe(file);
    expect(importDesktopData).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('requires a file and submits that exact file only once while restoring', async () => {
    const pending = deferred();
    importDesktopData.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    render(<DataBackupsSection />);
    const button = screen.getByRole('button', { name: 'Import Backup' });
    expect(button).toBeDisabled();
    const file = new File(['synthetic archive'], 'fixture.zip', { type: 'application/zip' });
    await user.upload(screen.getByLabelText('Desktop backup file'), file);
    await user.click(button);
    expect(importDesktopData).not.toHaveBeenCalled();
    await user.dblClick(screen.getByRole('button', { name: 'Restore Backup' }));
    expect(importDesktopData).toHaveBeenCalledExactlyOnceWith(file);
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Importing…' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(importDesktopData).toHaveBeenCalledOnce();
    await act(async () => pending.resolve());
    expect(screen.getByRole('button', { name: 'Import Backup' })).toBeDisabled();
    expect(toast.success).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Desktop backup file')).toHaveFocus();
  });

  it('shows a failed restore and allows retry with the same file', async () => {
    importDesktopData.mockRejectedValueOnce({ response: { data: { code: 'BACKUP_SIZE_LIMIT' } } }).mockResolvedValueOnce();
    const user = userEvent.setup();
    render(<DataBackupsSection />);
    const file = new File(['synthetic archive'], 'fixture.zip', { type: 'application/zip' });
    await user.upload(screen.getByLabelText('Desktop backup file'), file);
    await user.click(screen.getByRole('button', { name: 'Import Backup' }));
    await user.click(screen.getByRole('button', { name: 'Restore Backup' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('make an offline copy');
    await user.click(screen.getByRole('button', { name: 'Import Backup' }));
    await user.click(screen.getByRole('button', { name: 'Restore Backup' }));
    await waitFor(() => expect(importDesktopData).toHaveBeenCalledTimes(2));
    expect(importDesktopData.mock.calls).toEqual([[file], [file]]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['native save', 'BACKUP_CREATION_FAILED'],
    ['browser download', { response: { headers: { 'x-backup-error': 'BACKUP_CREATION_FAILED' } } }],
  ])('shows localized offline recovery guidance after failed %s verification', async (_, rejection) => {
    await i18n.changeLanguage('pt-PT');
    exportDesktopData.mockRejectedValueOnce(rejection);
    const user = userEvent.setup();
    render(<DataBackupsSection />);
    await user.click(screen.getByRole('button', { name: i18n.t('backups.export') }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('numa instalação separada'));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('shows localized invalid archive guidance and retains the selection', async () => {
    await i18n.changeLanguage('pt-PT');
    importDesktopData.mockRejectedValue({ response: { status: 400, data: { error: 'Invalid ZIP' } } });
    const user = userEvent.setup();
    render(<DataBackupsSection />);
    const file = new File(['invalid archive'], 'invalid.zip', { type: 'application/zip' });
    const selector = screen.getByLabelText(i18n.t('backups.file'));
    await user.upload(selector, file);
    await user.click(screen.getByRole('button', { name: i18n.t('backups.import') }));
    await user.click(screen.getByRole('button', { name: i18n.t('backups.restoreConfirm') }));
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('backups.invalidArchive'));
    expect(selector.files[0]).toBe(file);
  });

  it('clears the visible file input after a successful restore so the same file can be selected again', async () => {
    importDesktopData.mockResolvedValue();
    const user = userEvent.setup();
    render(<DataBackupsSection />);
    const file = new File(['synthetic archive'], 'fixture.zip', { type: 'application/zip' });
    const selector = screen.getByLabelText('Desktop backup file');
    await user.upload(selector, file);
    await user.click(screen.getByRole('button', { name: 'Import Backup' }));
    await user.click(screen.getByRole('button', { name: 'Restore Backup' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import Backup' })).toBeDisabled());
    expect(selector.files).toHaveLength(0);
    await user.upload(selector, file);
    expect(screen.getByRole('button', { name: 'Import Backup' })).toBeEnabled();
  });
});
