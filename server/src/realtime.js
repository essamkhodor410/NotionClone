import { Server } from 'socket.io';
import { randomUUID } from 'node:crypto';
import { query, queryOne } from './db.js';
import { verifyToken, publicUser, getMembershipForPage, canEdit } from './auth.js';

let io = null;

/**
 * Who is looking at what, right now.
 *   pageId -> socketId -> { user, blockId }
 * Deliberately in memory: presence is worthless the moment it's stale,
 * so there is nothing here worth surviving a restart. (The one cost is
 * that this won't survive horizontal scaling as-is — see README.)
 */
const presence = new Map();

function roomFor(target) {
  // REST routes pass a bare project id, or a prefixed room like `user:<id>`.
  return target.includes(':') ? target : `project:${target}`;
}

/** Emit from anywhere in the app, including plain REST handlers. */
export function emitToProject(target, event, payload) {
  if (!io) return;
  io.to(roomFor(target)).emit(event, payload);
}

function rosterFor(pageId) {
  const page = presence.get(pageId);
  if (!page) return [];

  // One entry per person, not per tab — two windows shouldn't look
  // like two collaborators.
  const byUser = new Map();
  for (const entry of page.values()) {
    byUser.set(entry.user.id, { ...entry.user, blockId: entry.blockId });
  }
  return [...byUser.values()];
}

function broadcastPresence(pageId) {
  if (!io) return;
  io.to(`page:${pageId}`).emit('presence:sync', { pageId, users: rosterFor(pageId) });
}

function leavePage(socket, pageId) {
  const page = presence.get(pageId);
  if (!page) return;

  page.delete(socket.id);
  if (page.size === 0) presence.delete(pageId);

  socket.leave(`page:${pageId}`);
  broadcastPresence(pageId);
}

export function attachRealtime(httpServer, corsOrigins) {
  io = new Server(httpServer, {
    cors: { origin: corsOrigins, credentials: true },
    // Try WebSocket first; fall back to polling on networks that block it.
    transports: ['websocket', 'polling'],
  });

  // ── Handshake auth ────────────────────────────────────────────
  // Rejecting here means an unauthenticated socket never reaches a
  // single event handler, so no handler has to re-check identity.
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return next(new Error('unauthorized'));

    const row = await queryOne('SELECT * FROM users WHERE id = ?', [payload.sub]);
    if (!row) return next(new Error('unauthorized'));

    socket.user = publicUser(row);
    next();
  });

  io.on('connection', async (socket) => {
    const user = socket.user;

    // Personal room, for events aimed at one person across their tabs
    // (being invited to a project, losing access to one).
    socket.join(`user:${user.id}`);

    // Subscribe to every project they belong to, so sidebar changes
    // land without a refresh.
    const memberships = await query(
      'SELECT project_id FROM project_members WHERE user_id = ?',
      [user.id]
    );
    for (const m of memberships) socket.join(`project:${m.project_id}`);

    let currentPageId = null;

    /** Membership check used by every write below. Returns null if not allowed. */
    async function authorize(pageId, { write = true } = {}) {
      if (!pageId) return null;
      const membership = await getMembershipForPage(pageId, user.id);
      if (!membership) return null;
      if (write && !canEdit(membership)) return null;
      return membership;
    }

    // ── Opening a page ──────────────────────────────────────────
    socket.on('page:join', async ({ pageId }) => {
      const membership = await authorize(pageId, { write: false });
      if (!membership) {
        socket.emit('error:access', { message: 'You don\u2019t have access to that page.' });
        return;
      }

      if (currentPageId && currentPageId !== pageId) leavePage(socket, currentPageId);
      currentPageId = pageId;

      socket.join(`page:${pageId}`);
      if (!presence.has(pageId)) presence.set(pageId, new Map());
      presence.get(pageId).set(socket.id, { user, blockId: null });

      broadcastPresence(pageId);
    });

    socket.on('page:leave', ({ pageId }) => {
      if (pageId) leavePage(socket, pageId);
      if (currentPageId === pageId) currentPageId = null;
    });

    // ── Live cursor position ────────────────────────────────────
    // Never persisted. Fires on every focus change, so it stays cheap.
    socket.on('presence:focus', ({ pageId, blockId }) => {
      const page = presence.get(pageId);
      const entry = page?.get(socket.id);
      if (!entry) return;
      entry.blockId = blockId;
      broadcastPresence(pageId);
    });

    // ── Block edits ─────────────────────────────────────────────
    // The client debounces keystrokes and sends whole-block state.
    // Last write wins per block. Two people in the same block can
    // clobber each other; two people in different blocks never will.
    socket.on('block:update', async ({ pageId, blockId, type, content, checked }) => {
      if (!(await authorize(pageId))) return;

      const sets = [];
      const values = [];
      if (type !== undefined) { sets.push('type = ?'); values.push(type); }
      if (content !== undefined) { sets.push('content = ?'); values.push(content); }
      if (checked !== undefined) { sets.push('checked = ?'); values.push(checked ? 1 : 0); }
      if (!sets.length) return;

      sets.push('updated_by = ?');
      values.push(user.id, blockId, pageId);

      await query(
        `UPDATE blocks SET ${sets.join(', ')} WHERE id = ? AND page_id = ?`,
        values
      );

      // Everyone in the room except the sender — echoing to the author
      // would fight their own cursor.
      socket.to(`page:${pageId}`).emit('block:updated', {
        pageId, blockId, type, content, checked, by: user.id,
      });
    });

    socket.on('block:create', async ({ pageId, blockId, afterId, type = 'paragraph', content = '' }) => {
      if (!(await authorize(pageId))) return;

      // Fractional positioning: sit halfway between the anchor and the
      // next block. No sibling rows get rewritten, so a concurrent
      // insert elsewhere on the page can't collide with this one.
      let position;
      if (afterId) {
        const anchor = await queryOne(
          'SELECT position FROM blocks WHERE id = ? AND page_id = ?',
          [afterId, pageId]
        );
        const next = await queryOne(
          'SELECT position FROM blocks WHERE page_id = ? AND position > ? ORDER BY position ASC LIMIT 1',
          [pageId, anchor?.position ?? 0]
        );
        position = next
          ? ((anchor?.position ?? 0) + next.position) / 2
          : (anchor?.position ?? 0) + 1000;
      } else {
        const first = await queryOne(
          'SELECT MIN(position) AS min_pos FROM blocks WHERE page_id = ?',
          [pageId]
        );
        position = (first?.min_pos ?? 1000) - 1000;
      }

      const id = blockId || randomUUID();
      await query(
        'INSERT INTO blocks (id, page_id, type, content, position, updated_by) VALUES (?, ?, ?, ?, ?, ?)',
        [id, pageId, type, content, position, user.id]
      );

      socket.to(`page:${pageId}`).emit('block:created', {
        pageId,
        block: { id, type, content, checked: false, position },
        afterId,
      });
    });

    socket.on('block:delete', async ({ pageId, blockId }) => {
      if (!(await authorize(pageId))) return;
      await query('DELETE FROM blocks WHERE id = ? AND page_id = ?', [blockId, pageId]);
      socket.to(`page:${pageId}`).emit('block:deleted', { pageId, blockId });
    });

    // ── Page title ──────────────────────────────────────────────
    // Emitted to the project room, not just the page: the sidebar
    // entry has to follow along for people who aren't on this page.
    socket.on('page:title', async ({ pageId, title }) => {
      const membership = await authorize(pageId);
      if (!membership) return;

      const clean = String(title ?? '').slice(0, 255);
      await query('UPDATE pages SET title = ? WHERE id = ?', [clean || 'Untitled', pageId]);

      socket.to(`page:${pageId}`).emit('page:title-changed', { pageId, title: clean });
      io.to(`project:${membership.project_id}`).emit('page:renamed', {
        pageId, title: clean || 'Untitled',
      });
    });

    socket.on('disconnect', () => {
      if (currentPageId) leavePage(socket, currentPageId);
      // Belt and braces: a socket that jumped pages quickly could have
      // stale entries elsewhere.
      for (const pageId of [...presence.keys()]) leavePage(socket, pageId);
    });
  });

  return io;
}
