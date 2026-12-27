import { io, Socket } from 'socket.io-client';
import type { RealtimeEventType } from '@wag/shared-types';

type Listener<T = unknown> = (payload: T) => void;

// The backend (RealtimeGateway) is a NestJS Socket.IO gateway on the
// `/realtime` namespace, authenticating via `handshake.auth.token`. This
// must speak actual Socket.IO — a plain `WebSocket` client (the previous
// implementation here) cannot complete the Socket.IO handshake at all, so
// no realtime event has ever been deliverable end-to-end until this.
//
// Every screen shares this one connection. Each user calls connect() when it needs it and disconnect() when it is done:
// it only really closes once nobody needs it, so leaving a chat no longer silences the live map behind it.
/** Long enough to move from one live screen to the next without closing and reopening. */
const LINGER_MS = 2000;
/** Waits before trying again after the server refused us (usually an expired token, renewed by then). */
const REFUSED_WAITS = [3000, 10000, 30000];

export class RealtimeClient {
  private socket: Socket | null = null;
  private baseUrl: string;
  private getToken: () => string | null;
  private users = 0;
  private closing: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private refused = 0;
  // Remembered here, not only on the socket: a reconnect gives the server a new socket that is in no room.
  private rooms = new Map<string, { event: string; body: Record<string, string> }>();
  private listeners = new Map<string, Set<(...args: unknown[]) => void>>();

  constructor(baseUrl: string, getToken: () => string | null) {
    // baseUrl is the REST API base (e.g. http://localhost:3001/api/v1);
    // the socket server lives at the API's origin, not under /api/v1.
    this.baseUrl = baseUrl.replace(/\/api\/v1\/?$/, '');
    this.getToken = getToken;
  }

  connect() {
    this.users += 1;
    if (this.closing) { clearTimeout(this.closing); this.closing = null; }
    if (this.socket) return;
    const socket = io(`${this.baseUrl}/realtime`, {
      // Read each time it connects: the token changes every few minutes.
      auth: (cb) => cb({ token: this.getToken() }),
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });
    this.socket = socket;
    this.listeners.forEach((set, event) => set.forEach((fn) => socket.on(event, fn)));
    let steady: ReturnType<typeof setTimeout> | null = null;
    socket.on('connect', () => {
      this.rooms.forEach(({ event, body }) => socket.emit(event, body));
      // The server accepts first and refuses a moment later, so only a connection that lasts counts as accepted.
      steady = setTimeout(() => { this.refused = 0; }, 5000);
    });
    socket.on('disconnect', (reason) => {
      if (steady) clearTimeout(steady);
      // Socket.IO does not come back by itself when the server closed the connection.
      if (reason !== 'io server disconnect' || this.socket !== socket) return;
      const wait = REFUSED_WAITS[Math.min(this.refused, REFUSED_WAITS.length - 1)];
      this.refused += 1;
      this.retry = setTimeout(() => { if (this.socket === socket) socket.connect(); }, wait);
    });
  }

  /** This user is done with it. */
  disconnect() {
    if (this.users === 0) return;
    this.users -= 1;
    if (this.users === 0 && !this.closing) this.closing = setTimeout(() => this.close(), LINGER_MS);
  }

  /** Closes it at once whoever is using it: for signing out, so nothing arrives for the previous account. */
  close() {
    if (this.closing) clearTimeout(this.closing);
    if (this.retry) clearTimeout(this.retry);
    this.closing = null;
    this.retry = null;
    this.users = 0;
    this.refused = 0;
    this.rooms.clear();
    const old = this.socket;
    this.socket = null;
    old?.disconnect();
  }

  private join(event: string, body: Record<string, string>) {
    this.rooms.set(`${event}:${Object.values(body).join()}`, { event, body });
    // Before the connection is up this waits: 'connect' joins every room.
    if (this.socket?.connected) this.socket.emit(event, body);
  }

  joinBooking(bookingId: string) {
    this.join('join:booking', { bookingId });
  }

  joinSupportTicket(ticketId: string) {
    this.join('join:support', { ticketId });
  }

  on<T = unknown>(event: RealtimeEventType | string, listener: Listener<T>) {
    const handler = listener as (...args: unknown[]) => void;
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(handler);
    this.socket?.on(event, handler);
    return () => this.off(event, handler);
  }

  off(event: string, listener: Listener) {
    const handler = listener as (...args: unknown[]) => void;
    this.listeners.get(event)?.delete(handler);
    this.socket?.off(event, handler);
  }

  send(event: string, payload: unknown) {
    this.socket?.emit(event, payload);
  }
}
