import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsScreen } from '../screens/SettingsScreen';
import { useAppearanceStore } from '../store/appearanceStore';
import { useUiStore } from '../store/uiStore';
import { useLocalArt } from '../theme/art';

const open = () => fireEvent.click(screen.getByTestId('settings-appearance'));
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back to settings' }));
const serverTheme = { tiles: 'clay', portraits: 'oil' } as const;

beforeEach(() => {
  useUiStore.getState().setSettingsOpen(true);
  useLocalArt.getState().setArt('nouveau', 'nouveau');
});

afterEach(() => {
  act(() => useAppearanceStore.setState(useAppearanceStore.getInitialState()));
});

describe('Appearance settings', () => {
  it('applies a local preset, mixes portraits and resets both from settings', () => {
    render(<SettingsScreen />);
    open();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByLabelText('Admin key')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Watercolor' }));
    expect(useLocalArt.getState()).toMatchObject({ tiles: 'watercolor', portraits: 'watercolor' });
    fireEvent.change(screen.getByLabelText('Portraits'), { target: { value: 'comic' } });
    expect(useLocalArt.getState()).toMatchObject({ tiles: 'watercolor', portraits: 'comic' });
    back();
    fireEvent.click(screen.getByTestId('settings-reset'));
    expect(useLocalArt.getState()).toMatchObject({ tiles: 'nouveau', portraits: 'nouveau' });
  });

  it('previews without changing local art and clears the key on submission or exit', () => {
    const applyServerTheme = vi.fn();
    useAppearanceStore.setState({ serverTheme, canSendKey: true, applyServerTheme });
    render(<SettingsScreen />);
    open();
    const input = screen.getByLabelText('Admin key');
    const apply = screen.getByRole('button', { name: 'Apply to server' });
    expect(screen.getByLabelText('Board tiles')).toHaveValue('clay');
    fireEvent.change(screen.getByLabelText('Board tiles'), { target: { value: 'comic' } });
    expect(useLocalArt.getState().tiles).toEqual('nouveau');
    for (const value of ['short', '123456789012345|', '123456789012345 ']) {
      fireEvent.change(input, { target: { value } });
      expect(apply).toBeDisabled();
    }
    const value = '1234567890123456';
    fireEvent.change(input, { target: { value } });
    expect(applyServerTheme).not.toHaveBeenCalled();
    fireEvent.click(apply);
    expect(applyServerTheme).toHaveBeenCalledWith('comic', 'oil', value);
    expect(input).toHaveValue('');
    act(() => useAppearanceStore.setState({ status: 'denied' }));
    expect(screen.getByRole('status')).toHaveTextContent('rejected');
    fireEvent.change(input, { target: { value } });
    back();
    open();
    expect(screen.getByLabelText('Admin key')).toHaveValue('');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('allows an authenticated connection to apply another style without resending a key', () => {
    const applyServerTheme = vi.fn();
    useAppearanceStore.setState({ serverTheme, unlocked: true, canSendKey: true, applyServerTheme });
    render(<SettingsScreen />);
    open();
    expect(screen.queryByLabelText('Admin key')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clay' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply to server' }));
    expect(applyServerTheme).toHaveBeenCalledWith('clay', 'clay', '');
    act(() => useAppearanceStore.setState({ unlocked: false }));
    expect(screen.getByLabelText('Admin key')).toHaveValue('');
  });

  it('withholds the key field on insecure connections', () => {
    useAppearanceStore.setState({ serverTheme, canSendKey: false });
    render(<SettingsScreen />);
    open();
    expect(screen.getByRole('status')).toHaveTextContent('secure WebSocket');
    expect(screen.queryByLabelText('Admin key')).toBeNull();
  });
});
