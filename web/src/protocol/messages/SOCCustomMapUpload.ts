// SOCCustomMapUpload - upload/register a custom map with the running server.
// Ported from src/main/java/soc/message/SOCCustomMapUpload.java.
//
// Wire format: CUSTOMMAPUPLOAD SEP filename SEP2 jsonBase64

import { MessageType, SEP, SEP2 } from '../constants';
import { registerParser, type SOCMessage } from '../SOCMessage';

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

function base64ToUtf8(encoded: string): string {
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function safeField(value: string): boolean {
  return value.length > 0 && value.indexOf(SEP) === -1 && value.indexOf(SEP2) === -1 && !/[\r\n\t]/.test(value);
}

/**
 * Upload/register one custom map JSON document with the running server.
 */
export class SOCCustomMapUpload implements SOCMessage {
  readonly type = MessageType.CUSTOMMAPUPLOAD;

  /** Filename used by the server to derive the SC_X... scenario key. */
  readonly filename: string;

  /** Base64-encoded UTF-8 JSON document text. */
  readonly jsonBase64: string;

  /** Decoded JSON text when available locally. */
  readonly jsonText: string | null;

  /**
   * @param filename  Filename used to derive the scenario key.
   * @param jsonTextOrBase64  Raw JSON text by default, or base64 when alreadyEncoded is true.
   * @param alreadyEncoded  True when jsonTextOrBase64 is already base64.
   */
  constructor(filename: string, jsonTextOrBase64: string, alreadyEncoded = false) {
    const jsonBase64 = alreadyEncoded ? jsonTextOrBase64 : utf8ToBase64(jsonTextOrBase64);
    if (!safeField(filename)) {
      throw new Error('filename');
    }
    if (!safeField(jsonBase64)) {
      throw new Error('jsonBase64');
    }
    this.filename = filename;
    this.jsonBase64 = jsonBase64;
    this.jsonText = alreadyEncoded ? tryDecode(jsonBase64) : jsonTextOrBase64;
  }

  toCmd(): string {
    return `${MessageType.CUSTOMMAPUPLOAD}${SEP}${this.filename}${SEP2}${this.jsonBase64}`;
  }

  static parse(params: string): SOCCustomMapUpload | null {
    const split = params.split(SEP2);
    if (split.length < 2) {
      return null;
    }
    try {
      return new SOCCustomMapUpload(split[0], split[1], true);
    } catch {
      return null;
    }
  }
}

function tryDecode(encoded: string): string | null {
  try {
    return base64ToUtf8(encoded);
  } catch {
    return null;
  }
}

registerParser(MessageType.CUSTOMMAPUPLOAD, SOCCustomMapUpload.parse);
