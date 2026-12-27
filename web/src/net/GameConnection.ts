// GameConnection — browser WebSocket transport to the Java SOCServer.
//
// Wraps a single WebSocket to ws[s]://HOST:PORT (default ws://localhost:8888) and
// speaks the SOCMessage protocol: each text frame carries exactly one toCmd()
// string (no writeUTF framing — see web/docs/MIGRATION_SPEC.md section 2).
//
// Responsibilities:
//   * Open/close the socket and expose a connection-state callback.
//   * Decode inbound frames (protocol decode) and dispatch to per-type handlers.
//   * Perform the version handshake: when the server's SOCVersion arrives, send
//     our SOCVersion. Echo SOCServerPing back to the server.
//   * Encode + send outbound SOCMessages.
//   * Be robust to reconnect: each connect() builds a fresh socket and resets
//     handshake state; close() tears down cleanly without firing reconnects.
//
// This module is pure transport — no React, no Zustand. The store subscribes to
// it (see ../store/gameStore.ts).

import {
  decode,
  encode,
  MessageType,
  SOCServerPing,
  SOCVersion,
  type SOCMessage,
} from '../protocol';

/** Only recognized style IDs can cross the transport/store boundary. */
const ART_STYLES = ['nouveau', 'watercolor', 'oil', 'comic', 'clay'] as const;
export type ArtStyle = typeof ART_STYLES[number];
export type ThemeEvent =
  | { type: 'state'; tiles: ArtStyle; portraits: ArtStyle }
  | { type: 'saved' | 'denied' | 'invalid' | 'storage' };

function isArtStyle(value: string): value is ArtStyle {
  return ART_STYLES.some((style) => style === value);
}

/** Our reported client version number (2.7.00). */
export const CLIENT_VERSION_NUMBER = 2700;
/** Our reported client version display string. */
export const CLIENT_VERSION_STRING = '2.7.00';
/**
 * Our reported build string. Must be non-null whenever {@link CLIENT_FEATURES}
 * is sent: Java {@code SOCVersion} throws if {@code build == null && feats != null}
 * (see SOCVersion.java line 105), and the server rejects (drops) the whole
 * VERSION message on that parse error — leaving the connection feature-limited.
 */
export const CLIENT_VERSION_BUILD = 'web';
/** Locale we report to the server in our SOCVersion handshake. */
export const CLIENT_LOCALE = 'en_US';

/**
 * Optional client features we advertise to the server, encoded as a
 * {@code SOCFeatureSet} list (";feat;feat=val;" — starts and ends with ';').
 * Mirrors the Swing client (soc/client/ClientNetwork.java), which adds:
 *   * {@code 6pl}  — CLIENT_6_PLAYERS: can play 6-player games (PL &gt; 4 / PLB).
 *   * {@code sb}   — CLIENT_SEA_BOARD: can render the sea board (SBL option).
 *   * {@code sc=<vers>} — CLIENT_SCENARIO_VERSION: supports scenarios up to this
 *     Sammys-Settlers version (and the {@code SC} / {@code _SC_*} options).
 *
 * Without these the server marks the connection "feature-limited" and returns
 * SBL / PLB / scenario options (and a 6-max PL) as OTYPE_UNKNOWN, so the New
 * Game dialog can't show them. Declaring {@code sc} equal to our version also
 * clears the limited-features flag entirely (SOCServer.setClientVersSendGamesOrReject
 * lines 7538-7551). See web/docs/protocol.md.
 */
export const CLIENT_FEATURES = `;6pl;sb;sc=${CLIENT_VERSION_NUMBER};`;

/** Default WebSocket host when none is supplied. */
export const DEFAULT_HOST = 'localhost';
/** Default WebSocket port when none is supplied (matches the Java runServer prop). */
export const DEFAULT_PORT = 8888;

/**
 * Lifecycle state of a {@link GameConnection}. Mirrors the store's `status`
 * field but is owned here so the transport can drive it.
 */
export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

/**
 * A handler for one decoded message type. Receives the already-decoded
 * {@link SOCMessage}; narrow it by `msg.type` or cast to the concrete class.
 */
export type MessageHandler = (msg: SOCMessage) => void;

/** Callback invoked whenever the connection state changes. */
export type StateHandler = (state: ConnectionState, detail?: string) => void;

/**
 * Minimal structural type for the parts of the WebSocket API we use. Lets unit
 * tests inject a mock socket without depending on a real browser WebSocket.
 */
export interface WebSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  readonly readyState: number;
  readonly url?: string;
}

/** Factory that builds a {@link WebSocketLike} for a given WebSocket URL. */
export type WebSocketFactory = (url: string) => WebSocketLike;

/**
 * Options for constructing a {@link GameConnection}.
 */
export interface GameConnectionOptions {
  /** Server host, default {@link DEFAULT_HOST}. */
  host?: string;
  /** Server port, default {@link DEFAULT_PORT}. */
  port?: number;
  /**
   * Factory for the underlying socket. Defaults to the browser `WebSocket`.
   * Tests pass a mock here.
   */
  socketFactory?: WebSocketFactory;
}

/** Default factory: the real browser WebSocket, typed to our structural shape. */
function defaultSocketFactory(url: string): WebSocketLike {
  return new WebSocket(url) as unknown as WebSocketLike;
}

/**
 * WebSocket wrapper for the Sammys-Settlers protocol. Construct one, register
 * handlers with {@link on} / {@link onMessage} / {@link onStateChange}, then
 * call {@link connect}.
 */
export class GameConnection {
  private host: string;
  private port: number;
  private readonly socketFactory: WebSocketFactory;

  private readonly themeHandlers = new Set<(event: ThemeEvent) => void>();
  private themeAdvertised = false;
  private themeUnlocked = false;

  /** The active socket, or null when disconnected. */
  private socket: WebSocketLike | null = null;

  /** Current lifecycle state. */
  private state: ConnectionState = 'disconnected';

  /** Per-type message handlers. */
  private readonly handlers: Map<number, Set<MessageHandler>> = new Map();

  /** Catch-all handlers invoked for every decoded message. */
  private readonly anyHandlers: Set<MessageHandler> = new Set();

  /** Connection-state change handlers. */
  private readonly stateHandlers: Set<StateHandler> = new Set();

  /**
   * Whether the version handshake has completed (we've sent our SOCVersion in
   * response to the server's). Reset on each {@link connect}.
   */
  private handshakeDone = false;

  /** Server's reported version number, captured from its SOCVersion. */
  private serverVersionNumber: number | null = null;

  /** True while a caller-initiated {@link close} is in progress, to suppress error states. */
  private closing = false;

  constructor(options: GameConnectionOptions = {}) {
    this.host = options.host ?? DEFAULT_HOST;
    this.port = options.port ?? DEFAULT_PORT;
    this.socketFactory = options.socketFactory ?? defaultSocketFactory;
  }

  /** Explicit ws(s):// prefixes override the page's default. Port is a separate field. */
  get url(): string {
    const prefix = /^(wss?):\/\//i.exec(this.host);
    const protocol = prefix?.[1].toLowerCase() ?? (globalThis.location?.protocol === 'https:' ? 'wss' : 'ws');
    const host = this.host.slice(prefix?.[0].length ?? 0);
    return `${protocol}://${host === '::1' ? '[::1]' : host}:${this.port}`;
  }

  /** Check the parsed destination of the open socket, never a host string prefix. */
  get canSendKey(): boolean {
    if (!this.themeAdvertised || this.socket?.readyState !== 1 || this.state !== 'connected') return false;
    const { protocol, hostname } = new URL(this.socket.url || this.url);
    return protocol === 'wss:' || (protocol === 'ws:' &&
      (hostname === 'localhost' || hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(hostname)));
  }

  /** Subscribe to validated appearance updates, separate from SOC messages and logging. */
  onTheme(handler: (event: ThemeEvent) => void): () => void {
    this.themeHandlers.add(handler);
    return () => this.themeHandlers.delete(handler);
  }

  /** Send directly to the current socket without retaining the key or queuing a retry. */
  sendTheme(tiles: ArtStyle, portraits: ArtStyle, key: string): 'saving' | 'offline' | 'invalid' | 'insecure' {
    if (!this.themeAdvertised || this.socket?.readyState !== 1 || this.state !== 'connected') return 'offline';
    if (!this.canSendKey) return 'insecure';
    if ((!key && !this.themeUnlocked) || /[|\r\n]/.test(key) || !isArtStyle(tiles) || !isArtStyle(portraits)) {
      return 'invalid';
    }
    try {
      this.socket.send(`@theme|set|${tiles}|${portraits}|${key}`);
      return 'saving';
    } catch {
      return 'offline';
    }
  }

  /** The current connection state. */
  getState(): ConnectionState {
    return this.state;
  }

  /** The server's version number, or null until its SOCVersion is received. */
  getServerVersion(): number | null {
    return this.serverVersionNumber;
  }

  /**
   * Register a handler for a specific message type. Returns an unsubscribe
   * function.
   *
   * @param type     a {@link MessageType} id
   * @param handler  called with the decoded message of that type
   */
  on(type: number, handler: MessageHandler): () => void {
    let set = this.handlers.get(type);
    if (set === undefined) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  /**
   * Register a catch-all handler invoked for every decoded message (after any
   * type-specific handlers). Returns an unsubscribe function.
   */
  onMessage(handler: MessageHandler): () => void {
    this.anyHandlers.add(handler);
    return () => {
      this.anyHandlers.delete(handler);
    };
  }

  /**
   * Register a connection-state callback. Immediately invoked with the current
   * state. Returns an unsubscribe function.
   */
  onStateChange(handler: StateHandler): () => void {
    this.stateHandlers.add(handler);
    handler(this.state);
    return () => {
      this.stateHandlers.delete(handler);
    };
  }

  /**
   * Open the WebSocket and begin the handshake. If a socket is already open it
   * is closed first (robust to reconnect). Optionally retarget host/port.
   *
   * @param host  optional new host; defaults to the existing host
   * @param port  optional new port; defaults to the existing port
   */
  connect(host?: string, port?: number): void {
    if (host !== undefined) {
      this.host = host;
    }
    if (port !== undefined) {
      this.port = port;
    }

    // Tear down any existing socket cleanly before reconnecting.
    if (this.socket !== null) {
      this.teardownSocket();
    }

    this.handshakeDone = false;
    this.serverVersionNumber = null;
    this.closing = false;
    this.setState('connecting');

    let sock: WebSocketLike;
    try {
      sock = this.socketFactory(this.url);
    } catch (err) {
      this.setState('error', err instanceof Error ? err.message : String(err));
      return; // <--- Early return: socket construction failed ---
    }
    this.socket = sock;

    sock.onopen = () => {
      this.setState('connected');
      // Per the handshake, we do NOT send our SOCVersion on open; we wait for
      // the server's SOCVersion and reply to it (see handleInbound).
    };
    sock.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        this.handleInbound(ev.data);
      }
    };
    sock.onerror = (ev) => {
      if (!this.closing) {
        const detail =
          ev instanceof Error ? ev.message : 'WebSocket error';
        this.setState('error', detail);
      }
    };
    sock.onclose = () => {
      this.socket = null;
      this.handshakeDone = false;
      if (!this.closing && this.state !== 'error') {
        this.setState('disconnected');
      }
    };
  }

  /**
   * Send a message to the server (encodes via the protocol layer). No-op with a
   * warning if the socket isn't open.
   *
   * @param msg  the message to send
   */
  send(msg: SOCMessage): void {
    if (this.socket === null) {
      // Robust: don't throw on a send to a closed connection.
      return; // <--- Early return: no socket ---
    }
    this.socket.send(encode(msg));
  }

  /**
   * Close the connection. Suppresses the reconnect/error path so a deliberate
   * close lands in `disconnected`.
   */
  close(): void {
    this.closing = true;
    if (this.socket !== null) {
      this.teardownSocket();
    }
    this.setState('disconnected');
  }

  /** Detach handlers from and close the current socket without state changes. */
  private teardownSocket(): void {
    const sock = this.socket;
    this.socket = null;
    if (sock === null) {
      return; // <--- Early return: nothing to tear down ---
    }
    sock.onopen = null;
    sock.onmessage = null;
    sock.onerror = null;
    sock.onclose = null;
    try {
      sock.close();
    } catch {
      // Ignore close() errors on an already-dead socket.
    }
  }

  /**
   * Decode and dispatch one inbound frame. Performs handshake bookkeeping:
   *   * On the server's SOCVersion, capture its version and reply with ours.
   *   * On SOCServerPing, echo it back.
   * Then invokes type-specific and catch-all handlers.
   *
   * @param raw  the raw text frame (one toCmd string)
   */
  private handleInbound(raw: string): void {
    if (raw.startsWith('@theme')) {
      if (!raw.startsWith('@theme|') || !this.handshakeDone || this.state !== 'connected') return;
      const fields = raw.split('|');
      const [, command, a, b] = fields;
      let event: ThemeEvent;
      if (command === 'state' && fields.length === 4 && isArtStyle(a) && isArtStyle(b)) {
        this.themeAdvertised = true;
        event = { type: 'state', tiles: a, portraits: b };
      } else if (this.themeAdvertised && command === 'saved' && fields.length === 2) {
        event = { type: 'saved' };
      } else if (this.themeAdvertised && command === 'error' && fields.length === 3 &&
          (a === 'denied' || a === 'invalid' || a === 'storage')) {
        event = { type: a };
      } else {
        return;
      }
      if (event.type === 'saved' || event.type === 'denied') this.themeUnlocked = event.type === 'saved';
      for (const handler of this.themeHandlers) handler(event);
      return;
    }
    const msg = decode(raw);
    if (msg === null) {
      return; // <--- Early return: unknown/garbled frame, ignored like Java ---
    }

    // Handshake / transport-level handling happens BEFORE user handlers so the
    // store sees a fully-handshaked connection.
    if (msg.type === MessageType.VERSION) {
      const v = msg as SOCVersion;
      this.serverVersionNumber = v.versNum;
      if (!this.handshakeDone) {
        this.handshakeDone = true;
        // Reply with our SOCVersion, advertising our client features so the
        // server doesn't downgrade sea-board / 6-player / scenario options to
        // OTYPE_UNKNOWN. build MUST be non-null when feats is sent (Java parity;
        // otherwise the server drops the whole VERSION message).
        this.send(
          new SOCVersion(
            CLIENT_VERSION_NUMBER,
            CLIENT_VERSION_STRING,
            CLIENT_VERSION_BUILD,
            CLIENT_FEATURES,
            CLIENT_LOCALE,
          ),
        );
      }
    } else if (msg.type === MessageType.SERVERPING) {
      // Echo the ping back to the server (keep-alive).
      this.send(msg as SOCServerPing);
    }

    this.dispatch(msg);
  }

  /** Invoke type-specific then catch-all handlers for a decoded message. */
  private dispatch(msg: SOCMessage): void {
    const set = this.handlers.get(msg.type);
    if (set !== undefined) {
      for (const h of set) {
        h(msg);
      }
    }
    for (const h of this.anyHandlers) {
      h(msg);
    }
  }

  /** Update state and notify state handlers (only on actual change). */
  private setState(state: ConnectionState, detail?: string): void {
    if (state !== 'connected') {
      this.themeAdvertised = false;
      this.themeUnlocked = false;
    }
    this.state = state;
    for (const h of this.stateHandlers) {
      h(state, detail);
    }
  }
}
