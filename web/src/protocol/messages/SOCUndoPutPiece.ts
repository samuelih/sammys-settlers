// SOCUndoPutPiece - client requests undo, server announces undo or denial.
// Ported from src/main/java/soc/message/SOCUndoPutPiece.java.

import { MessageType, SEP, SEP2 } from '../constants';
import { registerParser, type SOCMessage } from '../SOCMessage';
import { parseJavaInt } from '../javaInt';

/**
 * Undo a piece placement or move. For build undo, movedFromCoordinates is 0.
 */
export class SOCUndoPutPiece implements SOCMessage {
  readonly type = MessageType.UNDOPUTPIECE;

  readonly game: string;
  readonly playerNumber: number;
  readonly pieceType: number;
  readonly coordinates: number;
  readonly movedFromCoordinates: number;

  constructor(
    game: string,
    playerNumber: number,
    pieceType: number,
    coordinates: number,
    movedFromCoordinates = 0,
  ) {
    this.game = game;
    this.playerNumber = playerNumber;
    this.pieceType = pieceType;
    this.coordinates = coordinates;
    this.movedFromCoordinates = movedFromCoordinates;
  }

  toCmd(): string {
    const base = `${MessageType.UNDOPUTPIECE}${SEP}${this.game}${SEP2}${this.playerNumber}${SEP2}${this.pieceType}${SEP2}${this.coordinates}`;
    if (this.movedFromCoordinates !== 0) {
      return `${base}${SEP2}${this.movedFromCoordinates}`;
    }
    return base;
  }

  static parse(data: string): SOCUndoPutPiece | null {
    const tok = data.split(SEP2).filter((t) => t.length > 0);
    if (tok.length < 4) {
      return null;
    }
    const playerNumber = parseJavaInt(tok[1]);
    const pieceType = parseJavaInt(tok[2]);
    const coordinates = parseJavaInt(tok[3]);
    const movedFromCoordinates = tok.length >= 5 ? parseJavaInt(tok[4]) : 0;
    if (
      playerNumber === null ||
      pieceType === null ||
      coordinates === null ||
      movedFromCoordinates === null
    ) {
      return null;
    }
    return new SOCUndoPutPiece(tok[0], playerNumber, pieceType, coordinates, movedFromCoordinates);
  }
}

registerParser(MessageType.UNDOPUTPIECE, SOCUndoPutPiece.parse);
