import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PLAYER_COLORS } from '../../store/types';
import { coordOf } from '../coords';
import { PIECE_CITY, PIECE_SETTLEMENT, PIECE_SHIP } from '../types';
import { Piece } from './Pieces';
import { Pirate, Robber } from './RobberPirate';

describe('painted board pieces', () => {
  const paints = ['blue', 'red', 'green', 'orange', 'purple', 'brown'];
  it.each(paints)('uses %s art for matching colors', (paint) => {
    const color = PLAYER_COLORS[paints.indexOf(paint)];
    const { container } = render(
      <svg>
        <Piece piece={{ ptype: PIECE_SHIP, coord: coordOf(3, 3), playerNumber: 0 }} color={color} />
        <Piece piece={{ ptype: PIECE_CITY, coord: coordOf(2, 3), playerNumber: 0 }} color={color} />
        <Piece piece={{ ptype: PIECE_SETTLEMENT, coord: coordOf(2, 5), playerNumber: 0 }} color={color} />
      </svg>,
    );
    expect(Array.from(container.querySelectorAll('image'), image => image.getAttribute('href')))
      .toEqual(['ship', 'city', 'settlement'].map(kind => `/board-pieces/${kind}-${paint}.webp`));
    expect(container.querySelector('line')).toHaveAttribute('stroke', color);
  });

  it('uses a vector glyph in the requested custom color', () => {
    const { container } = render(
      <svg>
        <Piece piece={{ ptype: PIECE_SETTLEMENT, coord: coordOf(2, 3), playerNumber: 0 }} color="#459993" />
      </svg>,
    );
    expect(container.querySelector('image')).toBeNull();
    expect(container.querySelector('path')).toHaveAttribute('fill', '#459993');
  });

  it('preserves vector pieces when artwork fails to load', () => {
    const { container } = render(
      <svg>
        <Piece piece={{ ptype: PIECE_CITY, coord: coordOf(2, 3), playerNumber: 0 }} color={PLAYER_COLORS[0]} />
        <Robber hexCoord={coordOf(3, 3)} avoidToken />
        <Pirate hexCoord={coordOf(1, 4)} />
      </svg>,
    );
    const images = container.querySelectorAll('image');
    expect(images).toHaveLength(3);
    images.forEach(image => fireEvent.error(image));
    expect(container.querySelectorAll('image')).toHaveLength(0);
    expect(container.querySelectorAll('[data-testid] > ellipse')).toHaveLength(3);
  });
});
