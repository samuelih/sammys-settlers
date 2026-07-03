// SOCDiceResult — server reports the amount rolled on the dice.
// Ported from src/main/java/soc/message/SOCDiceResult.java (extends SOCMessageTemplate1i).
//
// Wire format:  DICERESULT SEP game SEP2 result [SEP2 die1 SEP2 die2 SEP2 eventDie]
// `result` is the dice total this turn, or -1 at game start / to clear the
// displayed result. Individual dice are optional for compatibility.

import { MessageType, SEP, SEP2 } from '../constants';
import { registerParser, type SOCMessage } from '../SOCMessage';
import { parseJavaInt } from '../javaInt';

/** Strict integer check matching Java Integer.parseInt (allows leading sign). */
function parseIntStrict(s: string): number | null {
  return parseJavaInt(s);
}

/**
 * Dice-roll total report. Mirrors Java {@code SOCDiceResult}.
 */
export class SOCDiceResult implements SOCMessage {
  readonly type = MessageType.DICERESULT;

  /** Name of the game. */
  readonly game: string;

  /** Dice total this turn (2..12), or -1 to clear. */
  readonly result: number;

  /** Red/first die face, or 0 if not supplied. */
  readonly d1: number;

  /** Yellow/second die face, or 0 if not supplied. */
  readonly d2: number;

  /** Cities & Knights event die face, or 0 if not supplied / not a C&K roll. */
  readonly eventDie: number;

  /**
   * @param game    game name
   * @param result  dice total, or -1
   * @param d1      red/first die face, or 0
   * @param d2      yellow/second die face, or 0
   * @param eventDie C&K event die face, or 0
   */
  constructor(game: string, result: number, d1 = 0, d2 = 0, eventDie = 0) {
    this.game = game;
    this.result = result;
    this.d1 = d1;
    this.d2 = d2;
    this.eventDie = eventDie;
  }

  toCmd(): string {
    if (this.d1 !== 0 || this.d2 !== 0 || this.eventDie !== 0) {
      return `${MessageType.DICERESULT}${SEP}${this.game}${SEP2}${this.result}${SEP2}${this.d1}${SEP2}${this.d2}${SEP2}${this.eventDie}`;
    }
    return `${MessageType.DICERESULT}${SEP}${this.game}${SEP2}${this.result}`;
  }

  /**
   * Parse the data portion. Mirrors Java: game = first SEP2 token, result = second,
   * then optional red/yellow/event dice.
   *
   * @returns the parsed message, or null if garbled
   */
  static parse(params: string): SOCDiceResult | null {
    const tok = params.split(SEP2).filter((t) => t.length > 0);
    if (tok.length < 2) {
      return null;
    }
    const result = parseIntStrict(tok[1]);
    if (result === null) {
      return null;
    }
    const d1 = tok.length >= 3 ? parseIntStrict(tok[2]) : 0;
    const d2 = tok.length >= 4 ? parseIntStrict(tok[3]) : 0;
    const eventDie = tok.length >= 5 ? parseIntStrict(tok[4]) : 0;
    if (d1 === null || d2 === null || eventDie === null) {
      return null;
    }
    return new SOCDiceResult(tok[0], result, d1, d2, eventDie);
  }
}

registerParser(MessageType.DICERESULT, SOCDiceResult.parse);
