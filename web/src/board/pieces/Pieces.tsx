import { useState, type JSX } from 'react';
import { PLAYER_COLORS } from '../../store/types';
import {
  type BoardPiece,
  PIECE_ROAD,
  PIECE_SETTLEMENT,
  PIECE_CITY,
  PIECE_SHIP,
} from '../types';
import { edgeToPixel, nodeToPixel, HALFDELTA_X } from '../coords';
import styles from '../BoardSVG.module.css';

export interface PieceProps {
  piece: BoardPiece;
  /** Owning player's color (hex/rgb string from the playerColors prop). */
  color: string;
}

// Match the shared palette by color so remapped seats keep their ownership colors.
const paintColors = ['blue', 'red', 'green', 'orange', 'purple', 'brown'];

/** Use the painted set for matching palette colors, retaining SVGs for custom colors and missing assets. */
export function Piece({ piece, color }: PieceProps): JSX.Element | null {
  const paint = paintColors[PLAYER_COLORS.indexOf(color.toLowerCase())];
  const kind = piece.ptype === PIECE_SETTLEMENT ? 'settlement'
    : piece.ptype === PIECE_CITY ? 'city'
    : piece.ptype === PIECE_SHIP ? 'ship' : null;
  const src = kind && paint ? `/board-pieces/${kind}-${paint}.webp` : null;
  const [failed, setFailed] = useState<string | null>(null);
  if (src && src !== failed) {
    const edge = kind === 'ship' ? edgeToPixel(piece.coord) : null;
    const { x, y } = edge
      ? { x: (edge.x1 + edge.x2) / 2, y: (edge.y1 + edge.y2) / 2 }
      : nodeToPixel(piece.coord);
    const size = kind === 'city' ? 27 : edge ? 23 : 21;
    const radius = size * 0.41;
    return (
      <g data-testid={`${kind}-${piece.coord}`} data-player={piece.playerNumber}
        className={styles.piecePop} pointerEvents="none">
        <g transform={`translate(${x} ${y})`}>
          {edge ? (
            // Keep the sails upright and align the route marker with the actual edge.
            <line transform={`rotate(${edge.angle})`} x1={-13} x2={13} stroke={color}
              strokeWidth={3.5} strokeLinecap="round" />
          ) : (
            <path transform={`translate(0 ${size * 0.23}) scale(${radius} ${radius * 0.36})`}
              d="M -1 0 a 1 1 0 1 0 2 0 a 1 1 0 1 0 -2 0 Z"
              fill={color} stroke={darken(color)} strokeWidth={0.16} />
          )}
          <image href={src} x={-size / 2} y={-size * (edge ? 0.6 : 0.66)}
            width={size} height={size} onError={() => setFailed(src)} />
        </g>
      </g>
    );
  }
  switch (piece.ptype) {
    case PIECE_ROAD:
      return <RoadOrShip piece={piece} color={color} ship={false} />;
    case PIECE_SHIP:
      return <RoadOrShip piece={piece} color={color} ship />;
    case PIECE_SETTLEMENT:
      return <Settlement piece={piece} color={color} />;
    case PIECE_CITY:
      return <City piece={piece} color={color} />;
    default:
      return null; // <--- Early return: unknown piece type ---
  }
}

/** Slightly darken a player color for outlines/keylines. */
function darken(color: string): string {
  // The piece outline comes from a CSS variable; we only fall back to a color
  // mix when the browser supports it. Keep it simple and theme-driven.
  return `color-mix(in srgb, ${color} 62%, #000)`;
}

/** Slightly lift a player color for painted highlights. */
function lighten(color: string): string {
  return `color-mix(in srgb, ${color} 46%, #fff)`;
}

/** Trim a road/ship away from its endpoint nodes so structures own the corners. */
function trimSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  trim: number,
): { x1: number; y1: number; x2: number; y2: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len <= trim * 2) {
    return { x1, y1, x2, y2 }; // <--- Early return: too short to trim safely ---
  }
  const ux = dx / len;
  const uy = dy / len;
  return {
    x1: x1 + ux * trim,
    y1: y1 + uy * trim,
    x2: x2 - ux * trim,
    y2: y2 - uy * trim,
  };
}

/**
 * A road (solid rounded bar) or a ship (segmented hull motif) drawn along its
 * edge. A dark outline underneath gives the player-colored bar contrast on any
 * hex fill; ships additionally get a little hull silhouette so they read as
 * boats, not just dashed roads. Pieces fade/pop in via the `.piecePop` class.
 */
function RoadOrShip({
  piece,
  color,
  ship,
}: PieceProps & { ship: boolean }): JSX.Element {
  const e = edgeToPixel(piece.coord);
  const w = HALFDELTA_X * 0.18;
  const testid = ship ? `ship-${piece.coord}` : `road-${piece.coord}`;
  const mx = (e.x1 + e.x2) / 2;
  const my = (e.y1 + e.y2) / 2;
  if (ship) {
    const hullW = HALFDELTA_X * 0.72;
    const hullH = HALFDELTA_X * 0.22;
    return (
      <g data-testid={testid} data-player={piece.playerNumber} className={styles.piecePop} pointerEvents="none">
        <g transform={`translate(${mx} ${my}) rotate(${e.angle})`}>
          <ellipse className={styles.shipShadow} cx={0} cy={hullH * 0.55} rx={hullW * 0.55} ry={hullH * 0.55} />
          <path
            className={styles.shipHull}
            d={`M ${-hullW} ${-hullH * 0.05} q ${hullW} ${hullH * 1.4} ${hullW * 2} 0
                q ${-hullW * 0.22} ${hullH * 0.85} ${-hullW * 1.78} ${hullH * 0.85} Z`}
            fill={color}
          />
          <line className={styles.shipMast} x1={0} y1={hullH * 0.1} x2={0} y2={-hullH * 2.4} />
          <path
            className={styles.shipSail}
            d={`M ${hullW * 0.08} ${-hullH * 2.25} L ${hullW * 0.82} ${-hullH * 0.55} L ${hullW * 0.08} ${-hullH * 0.55} Z`}
          />
          <path
            d={`M ${-hullW * 0.09} ${-hullH * 1.95} Q ${-hullW * 0.4} ${-hullH}
                ${-hullW * 0.76} ${-hullH * 0.35} L ${-hullW * 0.09} ${-hullH * 0.35} Z`}
            fill="#f6ecd3" stroke="#453928" strokeWidth={0.55} strokeLinejoin="round"
          />
          <path d={`M ${-hullW * 0.78} ${hullH * 0.32} q ${hullW * 0.78} ${hullH * 0.54}
            ${hullW * 1.56} 0`} fill="none" stroke="#fff" strokeOpacity={0.52} strokeWidth={0.8} />
          <path d={`M 0 ${-hullH * 2.4} l ${hullW * 0.36} ${hullH * 0.12}
            l ${-hullW * 0.36} ${hullH * 0.25} Z`} fill={color} stroke={darken(color)} strokeWidth={0.5} />
        </g>
      </g>
    );
  }
  const road = trimSegment(e.x1, e.y1, e.x2, e.y2, HALFDELTA_X * 0.13);
  const roadLen = Math.hypot(road.x2 - road.x1, road.y2 - road.y1);
  const roadMx = (road.x1 + road.x2) / 2;
  const roadMy = (road.y1 + road.y2) / 2;
  const roadH = w;
  return (
    <g data-testid={testid} data-player={piece.playerNumber} className={styles.piecePop} pointerEvents="none">
      <g transform={`translate(${roadMx} ${roadMy}) rotate(${e.angle})`}>
        {/* dark player-tinted keyline for contrast */}
        <rect
          className={styles.roadOutline}
          x={-roadLen / 2}
          y={-(roadH + 2.2) / 2}
          width={roadLen}
          height={roadH + 2.2}
          rx={(roadH + 2.2) / 2}
          fill={darken(color)}
        />
        {/* player-colored plank */}
        <rect
          className={styles.road}
          x={-roadLen / 2}
          y={-roadH / 2}
          width={roadLen}
          height={roadH}
          rx={roadH / 2}
          fill={color}
        />
        <rect
          className={styles.roadHighlight}
          x={-roadLen / 2 + roadH * 0.5}
          y={-roadH * 0.34}
          width={Math.max(0, roadLen - roadH)}
          height={roadH * 0.24}
          rx={roadH * 0.15}
          fill={lighten(color)}
        />
        <rect
          className={styles.roadBevel}
          x={-roadLen / 2 + roadH * 0.42}
          y={roadH * 0.2}
          width={Math.max(0, roadLen - roadH * 0.84)}
          height={roadH * 0.18}
          rx={roadH * 0.09}
        />
        <path
          d={`M ${-roadLen * 0.32} ${-roadH * 0.13} h ${roadLen * 0.64}`}
          stroke={darken(color)} strokeOpacity={0.52} strokeWidth={0.55} strokeLinecap="round"
        />
        <path
          d={`M ${-roadLen * 0.32} ${-roadH * 0.35} v ${roadH * 0.7}
            M ${roadLen * 0.32} ${-roadH * 0.35} v ${roadH * 0.7}`}
          stroke={darken(color)} strokeOpacity={0.6} strokeWidth={0.75}
        />
      </g>
    </g>
  );
}

/** A settlement: a small house glyph (square base + roof) at its node. */
function Settlement({ piece, color }: PieceProps): JSX.Element {
  const { x, y } = nodeToPixel(piece.coord);
  const s = HALFDELTA_X * 0.3;
  return (
    <g
      data-testid={`settlement-${piece.coord}`}
      data-player={piece.playerNumber}
      className={styles.piecePop}
      pointerEvents="none"
    >
      <ellipse className={styles.pieceBaseShadow} cx={x} cy={y + s * 0.79} rx={s * 1.06} ry={s * 0.2} />
      <path className={styles.settlement} d={housePath(x, y, s)} fill={color} stroke={darken(color)} />
      <path
        d={`M ${x - s * 0.92} ${y - s * 0.34} L ${x} ${y - s * 1.14}
          L ${x + s * 0.92} ${y - s * 0.34} L ${x} ${y - s * 0.12} Z`}
        fill={darken(color)} stroke={darken(color)} strokeWidth={0.7} strokeLinejoin="round"
      />
      <path d={`M ${x + s * 0.48} ${y - s * 0.1} v ${s * 0.83}
        L ${x + s * 0.92} ${y + s * 0.78} v ${-s * 1.12} Z`} fill="#000" opacity={0.16} />
      <path
        className={styles.pieceRoof}
        d={`M ${x - s * 1.02} ${y - s * 0.28} L ${x} ${y - s * 1.08} L ${x + s * 1.02} ${y - s * 0.28}`}
      />
      <rect className={styles.pieceDoor} x={x - s * 0.18} y={y + s * 0.08} width={s * 0.36} height={s * 0.62} rx={0.8} />
      <rect className={styles.pieceWindow} x={x - s * 0.68} y={y + s * 0.03}
        width={s * 0.29} height={s * 0.31} rx={0.6} />
    </g>
  );
}

/** A city: a manor-and-tower glyph, at its node. */
function City({ piece, color }: PieceProps): JSX.Element {
  const { x, y } = nodeToPixel(piece.coord);
  const s = HALFDELTA_X * 0.34;
  return (
    <g
      data-testid={`city-${piece.coord}`}
      data-player={piece.playerNumber}
      className={styles.piecePop}
      pointerEvents="none"
    >
      <ellipse className={styles.pieceBaseShadow} cx={x} cy={y + s * 0.72} rx={s * 1.08} ry={s * 0.22} />
      <path className={styles.city} d={cityPath(x, y, s)} fill={color} stroke={darken(color)} />
      <path
        d={`M ${x - s * 1.08} ${y - s * 0.1} L ${x - s * 0.48} ${y - s * 0.82}
          L ${x + s * 0.14} ${y - s * 0.1} L ${x - s * 0.36} ${y + s * 0.04} Z`}
        fill={darken(color)} stroke={darken(color)} strokeWidth={0.6} strokeLinejoin="round"
      />
      <path
        d={`M ${x + s * 0.8} ${y - s * 0.45} H ${x + s * 0.98} V ${y + s * 0.74}
          H ${x + s * 0.8} Z`} fill="#000" opacity={0.17}
      />
      <path d={`M ${x + s * 0.2} ${y - s * 0.42} h ${s * 0.7}
        M ${x + s * 0.2} ${y + s * 0.51} h ${s * 0.7}`}
        stroke={darken(color)} strokeOpacity={0.65} strokeWidth={0.8} />
      <path
        className={styles.pieceRoof}
        d={[
          `M ${x - s * 1.02} ${y - s * 0.1}`,
          `L ${x - s * 0.48} ${y - s * 0.78}`,
          `L ${x + s * 0.08} ${y - s * 0.1}`,
          `M ${x + s * 0.26} ${y - s * 0.45}`,
          `L ${x + s * 0.46} ${y - s * 0.62}`,
          `L ${x + s * 0.66} ${y - s * 0.45}`,
        ].join(' ')}
      />
      <path
        className={styles.pieceSeam}
        d={`M ${x + s * 0.15} ${y - s * 0.08} L ${x + s * 0.15} ${y + s * 0.7}`}
      />
      <rect className={styles.pieceDoor} x={x - s * 0.56} y={y + s * 0.18} width={s * 0.28} height={s * 0.52} rx={0.9} />
      <rect className={styles.pieceWindow} x={x + s * 0.48} y={y - s * 0.24} width={s * 0.22} height={s * 0.22} rx={0.8} />
      <rect className={styles.pieceWindow} x={x + s * 0.48} y={y + s * 0.18} width={s * 0.22} height={s * 0.22} rx={0.8} />
    </g>
  );
}

/** House silhouette (square body + triangular roof) centered at (x, y). */
function housePath(x: number, y: number, s: number): string {
  const left = x - s * 0.92;
  const right = x + s * 0.92;
  const shoulder = y - s * 0.34;
  const bottom = y + s * 0.78;
  const roof = y - s * 1.14;
  return [
    `M ${left} ${bottom}`,
    `L ${left} ${shoulder}`,
    `L ${x} ${roof}`,
    `L ${right} ${shoulder}`,
    `L ${right} ${bottom}`,
    'Z',
  ].join(' ');
}

/** City silhouette: lower manor wing joined to a compact crenellated tower. */
function cityPath(x: number, y: number, s: number): string {
  const left = x - s * 1.08;
  const wingRight = x + s * 0.14;
  const towerLeft = x + s * 0.14;
  const towerRight = x + s * 0.98;
  const bottom = y + s * 0.74;
  const eave = y - s * 0.1;
  const roof = y - s * 0.82;
  const towerTop = y - s * 0.58;
  const crenelTop = y - s * 0.76;
  const crenelLow = y - s * 0.58;
  return [
    `M ${left} ${bottom}`,
    `L ${left} ${eave}`,
    `L ${x - s * 0.48} ${roof}`,
    `L ${wingRight} ${eave}`,
    `L ${towerLeft} ${eave}`,
    `L ${towerLeft} ${towerTop}`,
    `L ${x + s * 0.3} ${towerTop}`,
    `L ${x + s * 0.3} ${crenelTop}`,
    `L ${x + s * 0.47} ${crenelTop}`,
    `L ${x + s * 0.47} ${crenelLow}`,
    `L ${x + s * 0.65} ${crenelLow}`,
    `L ${x + s * 0.65} ${crenelTop}`,
    `L ${x + s * 0.82} ${crenelTop}`,
    `L ${x + s * 0.82} ${crenelLow}`,
    `L ${towerRight} ${crenelLow}`,
    `L ${towerRight} ${bottom}`,
    'Z',
  ].join(' ');
}
