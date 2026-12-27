// Component test for the map editor screen (Phase 5).
//
// Three concerns the task calls out:
//   1. Loading the sample map yields a VALID state (editor-valid present).
//   2. Mutating to an invalid state surfaces an error in the validation panel.
//   3. Export round-trips: export-json parses back to the sample plus explicit board size.
//
// The test drives the UI exactly as a user would (palette tools + canvas clicks +
// import/export buttons), so it also exercises the wiring between the screen, the
// editorActions mutators, validation, and (de)serialization.

import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';

import { MapEditorScreen } from './MapEditorScreen';
import { parseMapJson, serializeMapJson } from '../map-editor';
import { sampleMapText } from '../map-editor/testFixtures';
import { disconnectStore } from '../store/gameStore';

/** Paste text into the import textarea and click "Import pasted JSON". */
function importJson(text: string): void {
  const ta = screen.getByTestId('editor-import') as HTMLTextAreaElement;
  fireEvent.change(ta, { target: { value: text } });
  fireEvent.click(screen.getByTestId('editor-import-apply'));
}

describe('MapEditorScreen', () => {
  beforeEach(() => {
    disconnectStore();
    render(<MapEditorScreen />);
    fireEvent.click(screen.getByTestId('editor-advanced'));
  });

  it('mounts with the core editor regions', () => {
    expect(screen.getByTestId('map-editor-screen')).toBeInTheDocument();
    expect(screen.getByTestId('editor-canvas-viewport')).toContainElement(screen.getByTestId('editor-canvas'));
    expect(screen.getByTestId('editor-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('editor-palette')).toBeInTheDocument();
    expect(screen.getByTestId('editor-validation')).toBeInTheDocument();
    expect(screen.getByTestId('editor-name')).toBeInTheDocument();
  });

  it('loads the bundled sample map and reports a valid state', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));

    // Metadata flowed into the editable name field.
    expect((screen.getByTestId('editor-name') as HTMLInputElement).value).toBe('Sample Two Islands');

    // The validation panel shows the clean "valid" state (no errors).
    expect(screen.getByTestId('editor-valid')).toBeInTheDocument();
    // And there are no error-severity issues listed.
    expect(screen.queryByTestId('editor-issue-error')).not.toBeInTheDocument();

    // The sample's hexes rendered on the canvas (e.g. the clay hex at 0x0309).
    const hex = screen.getByTestId('editor-hex-0x0309');
    expect(hex).toHaveAttribute('data-hextype', 'clay');
  });

  it('loads a template and can undo back to the prior draft', () => {
    fireEvent.click(screen.getByTestId('editor-template-classic'));

    expect((screen.getByTestId('editor-name') as HTMLInputElement).value).toBe('Classic Island');
    expect(screen.getByTestId('editor-valid')).toBeInTheDocument();
    expect(screen.getByTestId('editor-undo')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('editor-undo'));
    expect((screen.getByTestId('editor-name') as HTMLInputElement).value).toBe('');
  });

  it('edits the selected hex through the inspector', () => {
    fireEvent.click(screen.getByTestId('editor-hex-0x0309').querySelector('polygon') as SVGPolygonElement);

    expect(screen.getByTestId('editor-inspector')).toHaveTextContent('0x0309');
    fireEvent.change(screen.getByTestId('editor-inspector-hex-type'), { target: { value: 'wood' } });
    fireEvent.change(screen.getByTestId('editor-inspector-dice'), { target: { value: '6' } });

    expect(screen.getByTestId('editor-hex-0x0309')).toHaveAttribute('data-hextype', 'wood');
    expect(screen.getByTestId('editor-hex-0x0309')).toHaveAttribute('data-dicenum', '6');
  });

  it('clicks a validation issue to focus the offending field', () => {
    fireEvent.click(screen.getByTestId('editor-template-classic'));
    fireEvent.change(screen.getByTestId('editor-name'), { target: { value: '' } });

    const errorIssue = screen.getByTestId('editor-issue-error');
    fireEvent.click(errorIssue.querySelector('button') as HTMLButtonElement);

    expect(document.activeElement).toBe(screen.getByTestId('editor-name'));
  });

  it('zooms the editor canvas from the workflow bar', () => {
    expect(screen.getByTestId('editor-zoom-readout')).toHaveTextContent('100%');
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('editor-zoom-in'));
    expect(screen.getByTestId('editor-zoom-readout')).toHaveTextContent('112%');
  });

  it('labels repeated stepper controls for assistive tech', () => {
    expect(screen.getByRole('button', { name: 'Decrease board height' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase board height' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decrease board width' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase board width' })).toBeInTheDocument();
  });

  it('surfaces an error when mutated to an invalid state', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));
    expect(screen.getByTestId('editor-valid')).toBeInTheDocument();

    // Mutate via the UI: select the Dice tool with the (illegal) value 7 is not
    // offered by the picker, so instead clear a required field — blank the name,
    // which the validator (mirroring CustomMapValidator) rejects.
    fireEvent.change(screen.getByTestId('editor-name'), { target: { value: '' } });

    // The valid badge is gone and an error issue is listed.
    expect(screen.queryByTestId('editor-valid')).not.toBeInTheDocument();
    const errorIssue = screen.getByTestId('editor-issue-error');
    expect(errorIssue).toBeInTheDocument();
    expect(errorIssue).toHaveTextContent(/missing required field "name"/i);
  });

  it('surfaces a dice-range error when a bad dice number is imported', () => {
    // The dice picker only offers legal values, so exercise the same validator
    // path the Java server enforces by importing a map with diceNum 7.
    const bad = parseMapJson(sampleMapText);
    bad.landHexes[0].diceNum = 7;
    importJson(serializeMapJson(bad));

    expect(screen.queryByTestId('editor-valid')).not.toBeInTheDocument();
    const list = screen.getByTestId('editor-validation-list');
    expect(within(list).getByText(/out of range; must be 2\.\.12 except 7/i)).toBeInTheDocument();
  });

  it('exports JSON that round-trips back to the sample map', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));
    fireEvent.click(screen.getByTestId('editor-export'));

    const exported = (screen.getByTestId('export-json') as HTMLTextAreaElement).value;
    expect(exported.length).toBeGreaterThan(0);

    // The editor adds explicit fitted board size to legacy maps which omitted it,
    // so what users export matches the canvas frame they edited.
    const original = { ...parseMapJson(sampleMapText), boardHeight: 16, boardWidth: 17 };
    const roundTripped = parseMapJson(exported);
    expect(roundTripped).toEqual(original);
    expect(serializeMapJson(roundTripped)).toBe(serializeMapJson(original));
  });

  it('offers server upload and explains when no server is connected', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));
    fireEvent.click(screen.getByTestId('editor-upload-server'));

    expect((screen.getByTestId('export-json') as HTMLTextAreaElement).value).toContain(
      '"name": "Sample Two Islands"',
    );
    expect(screen.getByTestId('editor-io-error')).toHaveTextContent(/connect to a server/i);
  });

  it('expands the board frame and exports the custom size', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));

    expect(screen.getByTestId('editor-canvas')).toHaveAttribute('data-board-height', '16');
    expect(screen.getByTestId('editor-canvas')).toHaveAttribute('data-board-width', '17');

    fireEvent.click(screen.getByTestId('editor-board-height-inc'));
    fireEvent.click(screen.getByTestId('editor-board-width-inc'));

    expect(screen.getByTestId('editor-canvas')).toHaveAttribute('data-board-height', '18');
    expect(screen.getByTestId('editor-canvas')).toHaveAttribute('data-board-width', '19');
    expect(screen.getByTestId('editor-board-height')).toHaveValue(18);
    expect(screen.getByTestId('editor-board-width')).toHaveValue(19);

    fireEvent.click(screen.getByTestId('editor-export'));
    const exported = parseMapJson((screen.getByTestId('export-json') as HTMLTextAreaElement).value);
    expect(exported.boardHeight).toBe(18);
    expect(exported.boardWidth).toBe(19);
  });

  it('clears a hex from the canvas with the hex tool (alt-click)', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));
    // Hex tool is the default; alt-click the clay hex's polygon to clear it.
    const hexGroup = screen.getByTestId('editor-hex-0x0309');
    const polygon = hexGroup.querySelector('polygon') as SVGPolygonElement;
    fireEvent.click(polygon, { altKey: true });

    // Area ranges are rebuilt instead of leaving a stale count behind.
    expect(screen.getByTestId('editor-valid')).toBeInTheDocument();
    expect(screen.getByTestId('editor-hex-0x0309')).toHaveAttribute('data-hextype', '');

    fireEvent.click(screen.getByTestId('editor-export'));
    const exported = parseMapJson((screen.getByTestId('export-json') as HTMLTextAreaElement).value);
    expect(exported.landAreas).toEqual([
      { area: 1, count: 7 },
      { area: 2, count: 4 },
    ]);
  });

  it('clears a hex from the canvas with the hex tool (right-click/context menu)', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));

    const hexGroup = screen.getByTestId('editor-hex-0x0309');
    const polygon = hexGroup.querySelector('polygon') as SVGPolygonElement;
    fireEvent.contextMenu(polygon);

    expect(screen.getByTestId('editor-valid')).toBeInTheDocument();
    expect(screen.getByTestId('editor-hex-0x0309')).toHaveAttribute('data-hextype', '');
  });

  it('shows one canonical 3:1 port choice in editor selects', () => {
    const palettePortSelect = screen.getByTestId('editor-port-type');
    expect(within(palettePortSelect).getAllByRole('option', { name: '3:1 (misc)' })).toHaveLength(1);

    fireEvent.click(screen.getByTestId('editor-template-classic'));
    expect(document.querySelector('[data-testid^="editor-port-"] [data-testid^="port-"]')).not.toBeNull();
    const portCircle = document.querySelector('[data-testid^="editor-port-"] circle') as SVGCircleElement | null;
    expect(portCircle).not.toBeNull();
    fireEvent.click(portCircle as SVGCircleElement);

    const inspectorPortSelect = screen.getByTestId('editor-inspector-port-type');
    expect(within(inspectorPortSelect).getAllByRole('option', { name: '3:1 (misc)' })).toHaveLength(1);
  });

  it('places the pirate on an explicit water hex', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));
    fireEvent.click(screen.getByTestId('editor-tool-pirate'));

    const waterHex = screen.getByTestId('editor-hex-0x0102');
    fireEvent.click(waterHex.querySelector('polygon') as SVGPolygonElement);

    expect(waterHex).toHaveAttribute('data-hextype', 'water');
    expect(screen.getByTestId('editor-pirate')).toBeInTheDocument();
    expect(screen.getByTestId('editor-valid')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('editor-export'));
    const exported = parseMapJson((screen.getByTestId('export-json') as HTMLTextAreaElement).value);
    expect(exported.pirateHex).toBe('0x0102');
    expect(exported.landHexes.find((hex) => hex.coord === '0x0102')).toMatchObject({
      type: 'water',
      diceNum: 0,
    });
  });

  it('assigns a placed hex to a land area and exports authoritative area ranges', () => {
    fireEvent.change(screen.getByTestId('editor-name'), { target: { value: 'Two Areas' } });
    fireEvent.click(screen.getByTestId('editor-hextype-clay'));
    fireEvent.click(screen.getByTestId('editor-hex-0x0309').querySelector('polygon') as SVGPolygonElement);
    fireEvent.change(screen.getByTestId('editor-landarea'), { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('editor-hextype-ore'));
    fireEvent.click(screen.getByTestId('editor-hex-0x030B').querySelector('polygon') as SVGPolygonElement);

    expect(screen.getByTestId('editor-area-0x0309')).toHaveTextContent('A1');
    expect(screen.getByTestId('editor-area-0x030B')).toHaveTextContent('A2');

    fireEvent.click(screen.getByTestId('editor-export'));
    const exported = parseMapJson((screen.getByTestId('export-json') as HTMLTextAreaElement).value);
    expect(exported.landAreas).toEqual([
      { area: 1, count: 1 },
      { area: 2, count: 1 },
    ]);
  });

  it('smart-fills an evenly distributed valid port set', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));
    fireEvent.click(screen.getByTestId('editor-clear-ports'));

    expect(screen.getByTestId('editor-map-stats')).toHaveTextContent('0 ports');
    fireEvent.click(screen.getByTestId('editor-smart-ports'));

    expect(screen.getByTestId('editor-map-stats')).toHaveTextContent('6 ports');
    expect(screen.getByTestId('editor-valid')).toBeInTheDocument();
    expect(screen.queryByTestId('editor-issue-error')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('editor-export'));
    const exported = parseMapJson((screen.getByTestId('export-json') as HTMLTextAreaElement).value);
    expect(exported.ports).toHaveLength(6);
  });

  it('places a smart port by clicking a land hex in Port mode and removes it when land is cleared', () => {
    fireEvent.click(screen.getByTestId('editor-load-sample'));
    fireEvent.click(screen.getByTestId('editor-clear-ports'));
    fireEvent.click(screen.getByTestId('editor-tool-port'));

    fireEvent.click(screen.getByTestId('editor-dice-0x0309'));
    expect(screen.getByTestId('editor-map-stats')).toHaveTextContent('1 ports');
    expect(screen.getByTestId('editor-valid')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('editor-export'));
    const placedEdge = parseMapJson((screen.getByTestId('export-json') as HTMLTextAreaElement).value).ports?.[0].edge;
    if (placedEdge === undefined) {
      throw new Error('Expected smart placement to export a port edge');
    }
    expect(placedEdge).toMatch(/^0x/i);

    fireEvent.change(screen.getByTestId('editor-port-type'), { target: { value: 'ore' } });
    fireEvent.click(screen.getByTestId(`editor-port-${placedEdge}`).querySelector('circle') as SVGCircleElement);
    expect(screen.getByTestId('editor-map-stats')).toHaveTextContent('1 ports');
    fireEvent.click(screen.getByTestId('editor-export'));
    expect(parseMapJson((screen.getByTestId('export-json') as HTMLTextAreaElement).value).ports?.[0].type).toBe(
      'ore',
    );

    fireEvent.click(screen.getByTestId('editor-tool-hex'));
    fireEvent.click(screen.getByTestId('editor-hex-0x0309').querySelector('polygon') as SVGPolygonElement, {
      altKey: true,
    });
    expect(screen.getByTestId('editor-map-stats')).toHaveTextContent('0 ports');
  });
});
