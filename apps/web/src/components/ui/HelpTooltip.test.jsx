import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import HelpTooltip from './HelpTooltip';
import Modal from './Modal';
import i18n from '../../i18n';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

it('describes the trigger on keyboard focus and dismisses on Escape', async () => {
  const user = userEvent.setup();
  render(<HelpTooltip label="Material">Total grams include waste.</HelpTooltip>);
  await user.tab();
  const button = screen.getByRole('button', { name: 'Help for Material' });
  expect(button).toHaveFocus();
  expect(button).toHaveAccessibleDescription('Total grams include waste.');
  expect(screen.getByRole('tooltip')).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  expect(button).toHaveFocus();
  await user.keyboard(' ');
  expect(screen.getByRole('tooltip')).toBeVisible();
});

it('keeps unsaved input and both enclosing dialogs open when help is dismissed', async () => {
  const user = userEvent.setup();
  const submit = vi.fn(event => event.preventDefault());
  const closeOuter = vi.fn();
  const closeInner = vi.fn();
  function NestedForm() {
    const [open, setOpen] = useState(false);
    return <Modal title="Printer" onClose={closeOuter}>
      <button onClick={() => setOpen(true)}>Edit costs</button>
      {open && <Modal title="Printer costs" onClose={closeInner}>
      <form onSubmit={submit}>
        <label>Hourly rate<input /></label>
        <HelpTooltip label="Pricing method" topic="margin-markup" variant="popover" />
        <button type="submit">Save</button>
      </form>
      </Modal>}
    </Modal>;
  }
  render(<NestedForm />);
  await user.click(screen.getByRole('button', { name: 'Edit costs' }));
  const rate = screen.getByRole('textbox', { name: 'Hourly rate' });
  await user.type(rate, '0.125');
  await user.tab();
  const trigger = screen.getByRole('button', { name: 'Help for Pricing method' });
  expect(trigger).toHaveFocus();
  await user.keyboard('{Enter}');
  const help = screen.getByRole('dialog', { name: 'Margin and markup' });
  expect(within(help).getByRole('button', { name: 'Close' })).toHaveFocus();
  expect(help).not.toHaveAttribute('aria-modal');
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(help).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(rate).toHaveValue('0.125');
  expect(submit).not.toHaveBeenCalled();
  expect(closeInner).not.toHaveBeenCalled();
  expect(closeOuter).not.toHaveBeenCalled();
  await user.keyboard('{Escape}');
  expect(closeInner).toHaveBeenCalledOnce();
  expect(closeOuter).not.toHaveBeenCalled();
});

it('exposes Portuguese guidance through the same topic and respects outside focus', async () => {
  await i18n.changeLanguage('pt-PT');
  const user = userEvent.setup();
  render(<>
    <HelpTooltip topic="update-channels" variant="popover" />
    <button>Outro controlo</button>
  </>);
  const trigger = screen.getByRole('button', { name: /Canais de lançamento/ });
  await user.click(trigger);
  const help = screen.getByRole('dialog', { name: 'Canais de lançamento' });
  expect(help).toHaveTextContent('versões candidatas');
  await user.click(within(help).getByRole('button', { name: 'Fechar' }));
  expect(trigger).toHaveFocus();
  await user.click(trigger);
  const outside = screen.getByRole('button', { name: 'Outro controlo' });
  await user.click(outside);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(outside).toHaveFocus();
});

it('opens an article and related guidance without discarding a draft', async () => {
  const user = userEvent.setup();
  render(<Modal title="Job" onClose={vi.fn()}><label>Weight<input /></label><HelpTooltip topic="material-consumption" /></Modal>);
  const field = screen.getByRole('textbox', { name: 'Weight' });
  await user.type(field, '123');
  const trigger = screen.getByRole('button', { name: 'Help for Material consumption' });
  await user.click(trigger);
  const article = screen.getByRole('dialog', { name: 'Help Center' });
  await user.click(within(article).getByRole('button', { name: 'Prepare models and materials' }));
  expect(within(article).getByRole('heading', { name: 'Prepare models and materials' })).toBeVisible();
  await user.keyboard('{Escape}');
  expect(article).not.toBeInTheDocument();
  expect(field).toHaveValue('123');
  expect(trigger).toHaveFocus();
});
