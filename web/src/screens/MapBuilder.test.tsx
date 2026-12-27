import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MapEditorScreen } from './MapEditorScreen';

const byId = screen.getByTestId;
const click = (id: string) => fireEvent.click(byId(id));
const tile = (coord: string) => byId(`editor-hex-0x${coord}`);
const paint = (coord: string) => fireEvent.click(within(tile(coord)).getByRole('button'));

describe('Map builder workflows', () => {
  beforeEach(() => { render(<MapEditorScreen />); });

  it('paints, erases, undoes, completes and previews without modification', () => {
    expect(screen.queryByTestId('editor-landarea')).toBeNull();
    click('editor-hextype-wood');
    paint('0309');
    click('editor-tool-erase');
    paint('0309');
    expect(tile('0309')).toHaveAttribute('data-hextype', '');
    click('editor-undo');
    expect(tile('0309')).toHaveAttribute('data-hextype', 'wood');
    click('editor-finish');
    expect(byId('editor-name')).toHaveValue('My Island');
    const preview = byId('board-svg');
    expect(within(preview).queryByRole('button')).toBeNull();
    expect(within(preview).getByTestId('robber')).toBeInTheDocument();
    fireEvent.click(within(preview).getByTestId('hex-777'));
    click('editor-preview-mode');
    expect(tile('0309')).toHaveAttribute('data-hextype', 'wood');
    expect(tile('0309')).not.toHaveAttribute('data-dicenum', '0');
    click('editor-undo');
    expect(tile('0309')).toHaveAttribute('data-dicenum', '0');
  });

  it('applies a whole pointer stroke in one undo, ignores cancelled strokes and keeps keyboard editing', () => {
    const first = within(tile('0309')).getByRole('button');
    const second = within(tile('030B')).getByRole('button');
    const canvas = byId('editor-canvas');
    const pointer = (target: Element, event: string) =>
      fireEvent(target, new MouseEvent(event, { bubbles: true, button: 0 }));
    const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => second) });
    try {
      pointer(first, 'pointerdown');
      pointer(canvas, 'pointermove');
      pointer(canvas, 'pointercancel');
      expect(byId('editor-undo')).toBeDisabled();
      pointer(first, 'pointerdown');
      pointer(canvas, 'pointermove');
      pointer(canvas, 'pointerup');
      fireEvent.click(first, { detail: 1 });
      expect(tile('0309')).toHaveAttribute('data-hextype', 'clay');
      expect(tile('030B')).toHaveAttribute('data-hextype', 'clay');
      click('editor-undo');
      expect(tile('0309')).toHaveAttribute('data-hextype', '');
      expect(tile('030B')).toHaveAttribute('data-hextype', '');
      fireEvent.keyDown(first, { key: 'Enter' });
      expect(tile('0309')).toHaveAttribute('data-hextype', 'clay');
      fireEvent.keyDown(first, { key: 'Delete' });
      expect(tile('0309')).toHaveAttribute('data-hextype', '');
    } finally {
      if (original) Object.defineProperty(document, 'elementFromPoint', original);
      else Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });

  it('keeps the same design while switching modes and makes a repeatable island', () => {
    click('editor-surprise');
    expect(byId('editor-valid')).toBeInTheDocument();
    const name = (byId('editor-name') as HTMLInputElement).value;
    click('editor-advanced');
    expect(byId('editor-name')).toHaveValue(name);
    fireEvent.change(screen.getByLabelText('Seed'), { target: { value: '42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(byId('editor-name')).toHaveValue('Medium Island 42');
    expect(byId('editor-valid')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Simple' }));
    expect(byId('editor-name')).toHaveValue('Medium Island 42');
  });
});
