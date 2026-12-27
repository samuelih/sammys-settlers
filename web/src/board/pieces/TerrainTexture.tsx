import type { JSX } from 'react';

import { HALFDELTA_X, HALFDELTA_Y, HEXY_OFF_SLOPE } from '../coords';
import type { HexKind } from '../types';

import { tileUrl, useArtStyle } from '../../theme/art';
import type { ArtStyle } from '../../store/appearanceStore';

/**
 * Project-local bitmap texture for a board terrain kind, if one exists.
 *
 * @since 2.7.00
 */
export function terrainTextureFor(kind: HexKind, style: ArtStyle = 'nouveau'): string | null {
  return kind === 'unknown' ? null : tileUrl(style, kind);
}

export interface TerrainTextureProps {
  kind: HexKind;
  coord?: number;
  className?: string;
}

/**
 * Draw a terrain WebP in the local coordinate space of {@code #hex-clip}.
 *
 * @since 2.7.00
 */
export function TerrainTexture({ kind, coord = 0, className }: TerrainTextureProps): JSX.Element | null {
  const href = terrainTextureFor(kind, useArtStyle('tiles'));
  if (href === null) {
    return null; // <--- Early return: unknown stays vector fallback only ---
  }

  // Reflect and crop the waves deterministically so neighboring ocean cells
  // differ without additional downloads or movement on a re-render.
  const variant = kind === 'water' ? (Math.imul(coord, 0x9e3779b1) >>> 28) : 0;
  const zoom = 1 + (variant >> 2) * 0.12;
  const scaleX = (variant & 1) ? -zoom : zoom;
  const scaleY = (variant & 2) ? -zoom : zoom;
  return (
    <image
      className={className}
      href={href}
      transform={variant ? `translate(0 ${HEXY_OFF_SLOPE / 2}) scale(${scaleX} ${scaleY}) translate(0 ${-HEXY_OFF_SLOPE / 2})` : undefined}
      x={-HALFDELTA_X}
      y={-HALFDELTA_Y}
      width={HALFDELTA_X * 2}
      height={HALFDELTA_Y * 2 + HEXY_OFF_SLOPE}
      preserveAspectRatio="xMidYMid slice"
      pointerEvents="none"
    />
  );
}
