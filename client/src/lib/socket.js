import { io } from 'socket.io-client';
import { API_BASE, tokenStore } from './api.js';

let socket = null;

/**
 * One socket for the whole session. Reconnection is Socket.IO's job;
 * we only make sure the current token rides along on every attempt,
 * otherwise a reconnect after a token refresh would be rejected.
 */
export function getSocket() {
  if (socket) return socket;

  socket = io(API_BASE, {
    auth: (cb) => cb({ token: tokenStore.get() }),
    transports: ['websocket', 'polling'],
    reconnectionDelay: 400,
    reconnectionDelayMax: 4000,
  });

  return socket;
}

export function disconnectSocket() {
  if (!socket) return;
  socket.disconnect();
  socket = null;
}
