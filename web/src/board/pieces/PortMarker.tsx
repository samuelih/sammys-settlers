import type { JSX } from 'react';
import { type BoardPort, RESOURCE_HEX_TYPES, hexKind, type HexKind } from '../types';
import {
  edgeToPixel,
  getAdjacentNodesToEdge,
  nodeToPixel,
  portFacingOffset,
} from '../coords';
import styles from '../BoardSVG.module.css';

/** Port type 0 = misc 3:1; 1..5 = clay/ore/sheep/wheat/wood 2:1. */
function portLabel(ptype: number): string {
  if (ptype <= 0) {
    return '3:1';
  }
  return '2:1';
}

/** Resource key for a 2:1 port (used for the sprite and data attribute). */
function portResource(ptype: number): HexKind | 'misc' {
  if (ptype <= 0) {
    return 'misc';
  }
  const hexType = RESOURCE_HEX_TYPES[ptype - 1];
  return hexType === undefined ? 'unknown' : hexKind(hexType);
}

export interface PortMarkerProps {
  port: BoardPort;
}

/** Keep the harbor and trade rate upright, with piers to both eligible nodes. */
export function PortMarker({ port }: PortMarkerProps): JSX.Element {
  const edge = edgeToPixel(port.edge);
  const [nodeA, nodeB] = getAdjacentNodesToEdge(port.edge).map(nodeToPixel);
  const resource = portResource(port.ptype);
  const sprite = resource === 'unknown' ? 'misc' : resource;
  const land = portFacingOffset(port.facing);
  const landLen = Math.hypot(land.x, land.y);
  const outward =
    landLen > 0
      ? { x: -land.x / landLen, y: -land.y / landLen }
      : { x: -Math.sin((edge.angle * Math.PI) / 180), y: Math.cos((edge.angle * Math.PI) / 180) };
  const mx = edge.cx + outward.x * 21;
  const my = edge.cy + outward.y * 21;
  return (
    <g
      data-testid={`port-${port.edge}`}
      data-port-type={port.ptype}
      data-port-resource={resource}
      pointerEvents="none"
    >
      {[nodeA, nodeB].map((node, i) => (
        <g key={i}>
          <line className={styles.portPier} x1={node.x} y1={node.y} x2={mx} y2={my} />
          <circle className={styles.portNodeCap} cx={node.x} cy={node.y} r={3.1} />
        </g>
      ))}
      <g transform={`translate(${mx} ${my})`}>
        <image className={styles.portDock} href={`/board-pieces/port-${sprite}.webp`}
          x={-16} y={-19} width={32} height={32} />
        <rect className={styles.portBadgeRing} x={-10} y={7} width={20} height={10} rx={3} />
        <text className={styles.portLabel} x={0} y={12} fontSize={8.6}>
          {portLabel(port.ptype)}
        </text>
      </g>
    </g>
  );
}
