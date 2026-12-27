import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { Portrait } from './Portrait';

it('previews styles, swaps portraits without duplicates and shares the result with the scoreboard', async () => {
  const user = userEvent.setup();
  const { container } = render(<>
    {Array.from({ length: 6 }, (_, seat) => <Portrait key={seat} seat={seat} name={String(seat)} editable />)}
    <Portrait seat={0} name="Winner" />
  </>);
  const sources = () => Array.from(container.querySelectorAll('img'), img => img.getAttribute('src'));
  const open = screen.getByRole('button', { name: 'Choose portrait for 0' });
  expect(sources()[0]).toBe('/portraits/captain.webp');
  await user.click(open);
  await user.selectOptions(screen.getByRole('combobox'), 'Watercolor');
  await user.keyboard('{Escape}');
  expect(sources()[0]).toBe('/portraits/captain.webp');
  await user.click(open);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('combobox')).toHaveValue('0');
  await user.selectOptions(dialog.getByRole('combobox'), 'Oil painting');
  await user.click(dialog.getByRole('button', { name: 'Lighthouse keeper' }));
  expect(sources()[0]).toBe('/portraits/oil-keeper.webp');
  expect(sources()[5]).toBe('/portraits/oil-captain.webp');
  expect(sources()[6]).toBe(sources()[0]);
  expect(new Set(sources().slice(0, 6)).size).toBe(6);
  expect(open).toHaveFocus();
});
