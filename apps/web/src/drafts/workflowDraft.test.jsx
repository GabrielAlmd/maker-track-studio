import { afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useState } from 'react';
import PurchaseBatchModal from '../components/PurchaseBatchModal';
import Modal from '../components/ui/Modal';
import api from '../services/api';
import DraftProvider from './DraftProvider';
import DraftControls from './DraftControls';
import { useFormDraft } from './useWorkflowDraft';
import { draftKey, mergeDraft, pruneDrafts, readDraft, writeDraft } from './storage';

vi.mock('../services/api', () => ({ default: { get: vi.fn() } }));

const scope = 'a16e8539-bbc1-43d0-a5c1-cbcc92132ea3';
const otherScope = 'be2cf5c7-6daf-4435-82cf-03fe35a1f612';
const key = draftKey(scope, 'test-editor');
const base = { name: '', count: '0' };

function openEditor({ initial = base, revision = 1, commit = vi.fn().mockResolvedValue({}), trackCommit = false, mayStore } = {}) {
  function Editor() {
    const [open, setOpen] = useState(true);
    const [error, setError] = useState(false);
    const form = useForm({ defaultValues: initial });
    const draft = useFormDraft(form, { editor: 'test-editor', revision, busy: form.formState.isSubmitting, mayStore });
    const close = () => { if (draft.confirmLeave()) setOpen(false); };
    return <>
      <Link to="/other">Other page</Link>
      {open && <Modal title="Editor" onClose={close}>
        <DraftControls draft={draft} />
        <form onSubmit={form.handleSubmit(async values => {
          try {
            if (trackCommit) await commit(values, draft.operationID(JSON.stringify([values])));
            else await commit(values);
            draft.saved();
            setOpen(false);
          } catch { setError(true); }
        })}>
          <fieldset disabled={draft.pending || draft.waiting}>
            <label>Name<input {...form.register('name')} /></label>
            <label>Count<input {...form.register('count')} /></label>
            <button type="submit">Commit</button>
          </fieldset>
        </form>
        {error && <p role="alert">Commit failed</p>}
      </Modal>}
    </>;
  }
  const router = createMemoryRouter([{
    element: <DraftProvider><Outlet /></DraftProvider>,
    children: [{ path: '/', element: <Editor /> }, { path: '/other', element: <h1>Other page</h1> }],
  }]);
  return render(<RouterProvider router={router} />);
}

beforeEach(() => {
  localStorage.clear();
  api.get.mockResolvedValue({ data: { scope } });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

it('guards Escape, backdrop, close, unload and route navigation for a dirty editor', async () => {
  const user = userEvent.setup();
  window.confirm.mockReturnValue(false);
  openEditor();
  await waitFor(() => expect(screen.getByLabelText('Name')).toBeEnabled());
  await user.type(screen.getByLabelText('Name'), 'draft');
  await user.keyboard('{Escape}');
  fireEvent.click(document.querySelector('.ui-modal-backdrop'));
  await user.click(screen.getByRole('button', { name: 'Close' }));
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  await user.click(screen.getByRole('link', { name: 'Other page' }));
  await waitFor(() => expect(window.confirm).toHaveBeenCalledTimes(4));
  expect(screen.getByLabelText('Name')).toHaveValue('draft');
  window.confirm.mockReturnValue(true);
  await user.click(screen.getByRole('link', { name: 'Other page' }));
  expect(await screen.findByRole('heading', { name: 'Other page' })).toBeVisible();
});

it('restores only by choice after restart and clears only after a successful explicit commit', async () => {
  const user = userEvent.setup();
  const commit = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({});
  openEditor({ commit });
  await waitFor(() => expect(screen.getByLabelText('Name')).toBeEnabled());
  await user.type(screen.getByLabelText('Name'), 'first');
  expect(readDraft(key)).toBeNull();
  await user.click(await screen.findByRole('button', { name: 'Keep a local draft' }));
  expect(readDraft(key)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Keep on this device' }));
  await screen.findByText('Local draft kept on this device.');
  expect(JSON.parse(localStorage.getItem(key))).toMatchObject({ base, values: { ...base, name: 'first' } });
  await user.type(screen.getByLabelText('Name'), ' pass');
  await waitFor(() => expect(readDraft(key).values.name).toBe('first pass'));
  expect(commit).not.toHaveBeenCalled();
  cleanup();

  openEditor({ commit });
  const restore = await screen.findByRole('button', { name: 'Restore draft' });
  expect(screen.getByLabelText('Name')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled();
  await user.click(restore);
  await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('first pass'));
  expect(screen.getByLabelText('Count')).toHaveValue('0');
  await user.click(screen.getByRole('button', { name: 'Commit' }));
  expect(await screen.findByText('Commit failed')).toBeVisible();
  expect(readDraft(key).values.name).toBe('first pass');
  await user.click(screen.getByRole('button', { name: 'Commit' }));
  await waitFor(() => expect(readDraft(key)).toBeNull());
  expect(commit).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('offers a compatible merge and retains a draft when edits overlap', async () => {
  const user = userEvent.setup();
  writeDraft(key, { base, values: { ...base, name: 'draft' }, revision: 1, stamp: 'stamp' });
  openEditor({ initial: { ...base, count: '2' }, revision: 2 });
  await user.click(await screen.findByRole('button', { name: 'Merge draft with latest' }));
  await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('draft'));
  expect(screen.getByLabelText('Count')).toHaveValue('2');
  cleanup();

  openEditor({ initial: { ...base, name: 'server', count: '2' }, revision: 3 });
  await user.click(await screen.findByRole('button', { name: 'Merge draft with latest' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('changed the same fields');
  expect(screen.getByLabelText('Name')).toHaveValue('server');
  expect(readDraft(key)).not.toBeNull();
  await user.click(screen.getByRole('button', { name: 'Discard draft' }));
  expect(readDraft(key)).toBeNull();
});

it('prunes expired and incompatible drafts while isolating other stores', () => {
  writeDraft(key, { base, values: base, revision: 1 });
  const old = draftKey(scope, 'expired');
  localStorage.setItem(old, JSON.stringify({ ...readDraft(key), expires: Date.now() - 1 }));
  const incompatible = draftKey(scope, 'incompatible');
  localStorage.setItem(incompatible, JSON.stringify({ ...readDraft(key), version: 999 }));
  const isolated = draftKey(otherScope, 'test-editor');
  writeDraft(isolated, { base, values: base, revision: 1 });
  expect([...pruneDrafts(scope)].sort()).toEqual(['expired', 'incompatible']);
  expect(readDraft(key)).not.toBeNull();
  expect(localStorage.getItem(old)).toBeNull();
  expect(localStorage.getItem(incompatible)).toBeNull();
  expect(localStorage.getItem(isolated)).not.toBeNull();
  pruneDrafts(scope, otherScope);
  expect(localStorage.getItem(isolated)).toBeNull();
});

it('declines to overlay changed form collections by position', () => {
  expect(mergeDraft(
    { rows: [{ id: 'old', quantity: 1 }] },
    { rows: [{ id: 'old', quantity: 2 }] },
    { rows: [{ id: 'another', quantity: 1 }] },
  )).toEqual({ conflict: true });
});

it('refuses a changed command after a lost response and retains the original operation', async () => {
  const user = userEvent.setup();
  const commit = vi.fn().mockRejectedValueOnce(new Error('lost response')).mockResolvedValueOnce({});
  openEditor({ commit, trackCommit: true });
  const input = screen.getByLabelText('Name');
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, 'first');
  await user.click(screen.getByRole('button', { name: 'Commit' }));
  await screen.findByText('Commit failed');
  await user.type(input, ' again');
  await user.click(screen.getByRole('button', { name: 'Commit' }));
  expect(await screen.findByText(/Confirm the previous save before sending changed values/)).toBeVisible();
  expect(commit).toHaveBeenCalledTimes(1);
  await user.clear(input);
  await user.type(input, 'first');
  await user.click(screen.getByRole('button', { name: 'Commit' }));
  await waitFor(() => expect(commit).toHaveBeenCalledTimes(2));
  expect(commit.mock.calls[0][1]).toBe(commit.mock.calls[1][1]);
});

it('checks the old commit payload before storing a newly edited draft', async () => {
  const user = userEvent.setup();
  const commit = vi.fn().mockRejectedValue(new Error('lost response'));
  openEditor({ commit, trackCommit: true, mayStore: (_, attempt) => !attempt?.signature.includes('private-value') });
  const input = screen.getByLabelText('Name');
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, 'private-value');
  await user.click(screen.getByRole('button', { name: 'Commit' }));
  await screen.findByText('Commit failed');
  await user.clear(input);
  await user.type(input, 'public-value');
  await user.click(await screen.findByRole('button', { name: 'Keep a local draft' }));
  expect(readDraft(key)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Keep on this device' }));
  expect(await screen.findByText(/Links must be complete/)).toBeVisible();
  expect(localStorage.getItem(key)).toBeNull();
  expect(input).toHaveValue('public-value');
});

it('recovers a contextual batch draft from Purchases when its initial filament is archived', async () => {
  const user = userEvent.setup();
  const filament = { id: 'f1', brand: 'Workshop', type: 'PLA', color: 'Black' };
  const openPurchase = (filaments, initialFilamentId) => {
    const router = createMemoryRouter([{
      path: '/',
      element: <DraftProvider><PurchaseBatchModal filaments={filaments} initialFilamentId={initialFilamentId}
        onClose={vi.fn()} onSaved={vi.fn()} /></DraftProvider>,
    }]);
    return render(<RouterProvider router={router} />);
  };
  const context = openPurchase([filament], filament.id);
  const price = screen.getByLabelText('Price (€)');
  await waitFor(() => expect(price).toBeEnabled());
  await user.type(price, '24.5');
  await user.click(screen.getByRole('button', { name: 'Keep a local draft' }));
  await user.click(screen.getByRole('button', { name: 'Keep on this device' }));
  await waitFor(() => expect(readDraft(draftKey(scope, 'purchase-batch'))?.values.items[0]).toMatchObject({
    filament_id: filament.id, price: '24.5',
  }));
  context.unmount();

  openPurchase([{ ...filament, archived: true }]);
  await user.click(await screen.findByRole('button', { name: 'Restore draft' }));
  await waitFor(() => expect(screen.getByLabelText('Price (€)')).toHaveValue(24.5));
  expect(screen.getByRole('combobox', { name: 'Filament', exact: true })).toHaveValue('Workshop PLA — Black');
});
