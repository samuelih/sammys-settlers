import { useState, type JSX } from 'react';
import { hexToPixel, HALFDELTA_X, HEX_CENTER_DY } from '../coords';
import styles from '../BoardSVG.module.css';

export interface MarkerProps {
  /** 0xRRCC hex coordinate the marker sits on. */
  hexCoord: number;
  /** Move aside when the hex has a dice token so the number remains readable. */
  avoidToken?: boolean;
}

/** Slide the painted robber between hexes, keeping the vector marker if the image fails. */
export function Robber({ hexCoord, avoidToken = false }: MarkerProps): JSX.Element {
  const { x: cx, y } = hexToPixel(hexCoord);
  const cy = y + HEX_CENTER_DY; // hexagon's visual center
  const dx = avoidToken ? HALFDELTA_X * 0.65 : 0;
  const dy = avoidToken ? -HALFDELTA_X * 0.10 : 0;
  const s = HALFDELTA_X * (avoidToken ? 0.36 : 0.48);
  const [failed, setFailed] = useState(false);
  return (
    <g data-testid="robber" className={styles.marker} transform={`translate(${cx + dx} ${cy + dy})`} pointerEvents="none">
      {failed ? <RobberGlyph s={s} /> : (
        <image href="/board-pieces/robber.webp" x={-s} y={-s} width={2 * s} height={2 * s}
          onError={() => setFailed(true)} />
      )}
    </g>
  );
}

function RobberGlyph({ s }: { s: number }): JSX.Element {
  return (
    <>
      <ellipse className={styles.markerShadow} cx={0} cy={s} rx={s * 0.8} ry={s * 0.26} />
      <path className={styles.robber} d={pawnPath(s)} />
      <path
        d={`M ${-s * 0.28} ${-s * 0.61} q ${s * 0.03} ${-s * 0.23} ${s * 0.24} ${-s * 0.29}
          M ${-s * 0.45} ${s * 0.65} q ${s * 0.45} ${s * 0.12} ${s * 0.9} 0`}
        fill="none" stroke="#fff" strokeOpacity={0.48} strokeWidth={1} strokeLinecap="round"
      />
      <path d={`M ${-s * 0.26} ${s * 0.03} h ${s * 0.52}`}
        stroke="#fff" strokeOpacity={0.3} strokeWidth={0.85} />
    </>
  );
}

/** Slide the painted pirate between hexes, keeping the vector marker if the image fails. */
export function Pirate({ hexCoord }: MarkerProps): JSX.Element {
  const { x: cx, y } = hexToPixel(hexCoord);
  const cy = y + HEX_CENTER_DY; // hexagon's visual center
  const s = HALFDELTA_X * 0.56;
  const [failed, setFailed] = useState(false);
  return (
    <g data-testid="pirate" className={styles.marker} transform={`translate(${cx} ${cy})`} pointerEvents="none">
      {failed ? <PirateGlyph s={s} /> : (
        <image href="/board-pieces/pirate.webp" x={-s} y={-s} width={2 * s} height={2 * s}
          onError={() => setFailed(true)} />
      )}
    </g>
  );
}

function PirateGlyph({ s }: { s: number }): JSX.Element {
  return (
    <>
      <ellipse className={styles.markerShadow} cx={0} cy={s * 0.85} rx={s * 0.85} ry={s * 0.22} />
      {/* hull */}
      <path className={styles.pirate} d={`M ${-s} ${s * 0.1} q ${s} ${s} ${s * 2} 0 Z`} />
      <path d={`M ${-s * 0.73} ${s * 0.32} q ${s * 0.73} ${s * 0.4} ${s * 1.46} 0`}
        fill="none" stroke="#e6e2d8" strokeOpacity={0.65} strokeWidth={0.85} />
      {/* mast */}
      <line className={styles.pirateRig} x1={0} y1={s * 0.1} x2={0} y2={-s} />
      {/* sail */}
      <path className={styles.pirateSail} d={`M ${s * 0.08} ${-s * 0.95} L ${s * 0.95} ${-s * 0.2} L ${s * 0.08} ${-s * 0.2} Z`} />
      {/* Skull and crossed bones remain a single high-contrast sail emblem. */}
      <g transform={`translate(${s * 0.4} ${-s * 0.49}) scale(${s})`}>
        <path d="M -.14 .17 L .14 .29 M -.14 .29 L .14 .17" fill="none"
          stroke="#1b1b2e" strokeWidth=".065" strokeLinecap="round" />
        <path className={styles.pirateSkull}
          d="M -.14 -.01 Q -.14 -.16 0 -.16 Q .14 -.16 .14 -.01 Q .14 .08 .07 .1 L .07 .17 H -.07 V .1 Q -.14 .08 -.14 -.01 Z" />
        <circle cx="-.06" cy=".01" r=".036" fill="#d9d6cc" />
        <circle cx=".06" cy=".01" r=".036" fill="#d9d6cc" />
      </g>
      <path className={styles.pirateSail}
        d={`M ${-s * 0.1} ${-s * 0.83} Q ${-s * 0.4} ${-s * 0.52} ${-s * 0.75} ${-s * 0.12}
          L ${-s * 0.1} ${-s * 0.12} Z`} />
    </>
  );
}

/**
 * A chess-pawn-like silhouette centered at the local origin (0, 0), half-size
 * `s`: flared base, narrow neck, domed head.
 */
function pawnPath(s: number): string {
  const headR = s * 0.4;
  const headCy = -s * 0.55;
  const baseY = s;
  const baseHalf = s * 0.82;
  const neckHalf = s * 0.28;
  return [
    `M ${-baseHalf} ${baseY}`,
    `Q ${-baseHalf * 0.5} ${baseY * 0.55} ${-neckHalf} ${-s * 0.08}`,
    `L ${-headR} ${headCy + headR}`,
    `A ${headR} ${headR} 0 1 1 ${headR} ${headCy + headR}`,
    `L ${neckHalf} ${-s * 0.08}`,
    `Q ${baseHalf * 0.5} ${baseY * 0.55} ${baseHalf} ${baseY}`,
    'Z',
  ].join(' ');
}
