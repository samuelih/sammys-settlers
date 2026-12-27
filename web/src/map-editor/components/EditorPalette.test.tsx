import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { emptyMap } from '../mapSchema';
import { EditorPalette, type EditorPaletteProps } from './EditorPalette';

function makeProps(): EditorPaletteProps {
  return {
    map: emptyMap(),
    tool: 'dice',
    onToolChange: vi.fn(),
    hexType: 'clay',
    onHexTypeChange: vi.fn(),
    diceNum: 6,
    onDiceNumChange: vi.fn(),
    landArea: 1,
    onLandAreaChange: vi.fn(),
    portType: 'misc',
    onPortTypeChange: vi.fn(),
    portFacing: 'NE',
    onPortFacingChange: vi.fn(),
    onSmartPorts: vi.fn(),
    onClearPorts: vi.fn(),
    onNameChange: vi.fn(),
    onDescriptionChange: vi.fn(),
    onTogglePlayerCount: vi.fn(),
    onPlayerCountsChange: vi.fn(),
    onShuffleChange: vi.fn(),
  };
}

describe('EditorPalette', () => {
  it('selects terrain and switches to painting when a tile is chosen', () => {
    const props = makeProps();
    render(<EditorPalette {...props} />);
    fireEvent.click(screen.getByTestId('editor-hextype-wood'));
    expect(props.onHexTypeChange).toHaveBeenCalledWith('wood');
    expect(props.onToolChange).toHaveBeenCalledWith('hex');
  });

  it('offers an eraser and hides advanced settings in basic mode', () => {
    const props = makeProps();
    render(<EditorPalette {...props} advanced={false} />);
    fireEvent.click(screen.getByTestId('editor-tool-erase'));
    expect(props.onToolChange).toHaveBeenCalledWith('erase');
    expect(screen.queryByTestId('editor-tool-area')).not.toBeInTheDocument();
    expect(screen.queryByTestId('editor-landarea')).not.toBeInTheDocument();
    expect(screen.queryByTestId('editor-port-facing')).not.toBeInTheDocument();
    expect(screen.queryByTestId('editor-shuffle')).not.toBeInTheDocument();
    expect(screen.getByTestId('editor-port-type')).toBeInTheDocument();
  });

  it('shows scenario controls by default', () => {
    render(<EditorPalette {...makeProps()} />);
    expect(screen.getByTestId('editor-tool-area')).toBeInTheDocument();
    expect(screen.getByTestId('editor-landarea')).toBeInTheDocument();
    expect(screen.getByTestId('editor-port-facing')).toBeInTheDocument();
    expect(screen.getByTestId('editor-shuffle')).toBeInTheDocument();
  });
});
