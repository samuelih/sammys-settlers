import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type CustomMap } from '../mapSchema';
import { MapLibrary } from './MapLibrary';

const KEY = 'sammys.map-editor.checkpoints.v1';
const first: CustomMap = {
  name: 'Island', playerCounts: [4], shuffle: false,
  landHexes: [{ type: 'clay', coord: '0x0303', diceNum: 5 }],
};
const second: CustomMap = { ...first, name: 'Edited island' };

function openLibrary(): void {
  fireEvent.click(screen.getByTestId('map-library').querySelector('summary')!);
}

function save(name: string): void {
  fireEvent.change(screen.getByLabelText('Checkpoint name'), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Save checkpoint' }));
}

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('MapLibrary', () => {
  it('saves multiple independent checkpoints with timestamps and restores without losing edits', () => {
    const onLoad = vi.fn();
    const { rerender } = render(<MapLibrary map={first} onLoad={onLoad} />);
    openLibrary();
    save('First');
    rerender(<MapLibrary map={second} onLoad={onLoad} />);
    save('Second');
    expect(screen.getAllByRole('button', { name: 'Restore' })).toHaveLength(2);
    expect(document.querySelectorAll('time[datetime]')).toHaveLength(2);
    const firstEntry = screen.getByText('First').closest('li')!;
    fireEvent.click(within(firstEntry).getByRole('button', { name: 'Restore' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restore' }));
    expect(onLoad).toHaveBeenCalledWith(first);
    expect(screen.getByText('Before restore')).toBeInTheDocument();
    const stored = JSON.parse(window.localStorage.getItem(KEY)!);
    expect(stored.checkpoints).toHaveLength(3);
    expect(stored.checkpoints.find((entry: { name: string }) => entry.name === 'Before restore').map).toEqual(second);
  });

  it('requires confirmation for rename and deletion', () => {
    render(<MapLibrary map={first} onLoad={vi.fn()} />);
    openLibrary();
    save('First');
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Checkpoint name'), { target: { value: 'Renamed' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rename' }));
    expect(screen.getByText('Renamed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Renamed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('No checkpoints saved yet.')).toBeInTheDocument();
  });

  it('preserves corrupt storage until a confirmed reset', () => {
    window.localStorage.setItem(KEY, '{broken');
    render(<MapLibrary map={first} onLoad={vi.fn()} />);
    openLibrary();
    expect(screen.getByRole('alert')).toHaveTextContent('could not be read');
    fireEvent.click(screen.getByRole('button', { name: 'Clear unreadable storage' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(window.localStorage.getItem(KEY)).toBe('{broken');
    fireEvent.click(screen.getByRole('button', { name: 'Clear unreadable storage' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear storage' }));
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps the current map and existing checkpoints when storage is full', () => {
    const onLoad = vi.fn();
    render(<MapLibrary map={first} onLoad={onLoad} />);
    openLibrary();
    save('First');
    const original = window.localStorage.getItem(KEY);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
    save('Second');
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
    expect(window.localStorage.getItem(KEY)).toBe(original);
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restore' }));
    // Identical maps need no backup, but a failed storage write never invokes onLoad.
    expect(onLoad).not.toHaveBeenCalled();
  });

  it('rejects duplicate names without overwriting a checkpoint', () => {
    render(<MapLibrary map={first} onLoad={vi.fn()} />);
    openLibrary();
    save('First');
    save('first');
    expect(screen.getByRole('alert')).toHaveTextContent('already exists');
    expect(JSON.parse(window.localStorage.getItem(KEY)!).checkpoints).toHaveLength(1);
  });
});
