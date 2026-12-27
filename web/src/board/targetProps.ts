import type { KeyboardEvent } from 'react';

/**
 * Give legal SVG targets the same click and keyboard behavior.
 * @since 2.7.00
 */
export function targetProps(label: string, coord: number, select?: (coord: number) => void) {
  if (!select) return {}; // <--- Early return: decoration only ---
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    onClick: () => select(coord),
    onKeyDown: (event: KeyboardEvent<SVGElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) select(coord);
      }
    },
  };
}
