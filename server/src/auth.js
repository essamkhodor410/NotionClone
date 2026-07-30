import jwt from 'jsonwebtoken';
import { queryOne } from './db.js';

const SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-in-production';
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

export function signToken(user) {
  return jwt.sign({ sub: user.id, username: user.username }, SECRET, {
    expiresIn: EXPIRES_IN,
  });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}

/** Strip the password hash before anything leaves the server. */
export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    avatarColor: row.avatar_color,
  };
}

/** Express middleware: requires a valid bearer token. */
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'You need to sign in to do that.' });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Your session expired. Sign in again.' });
  }

  const user = await queryOne('SELECT * FROM users WHERE id = ?', [payload.sub]);
  if (!user) {
    return res.status(401).json({ error: 'Your session expired. Sign in again.' });
  }

  req.user = publicUser(user);
  next();
}

// ---------------------------------------------------------------
// Authorization
//
// Every one of these returns the membership row or null. Routes treat
// null as 404 rather than 403 on purpose: telling someone "this project
// exists but you can't see it" leaks the existence of private projects.
// ---------------------------------------------------------------

export function getMembership(projectId, userId) {
  return queryOne(
    'SELECT * FROM project_members WHERE project_id = ? AND user_id = ?',
    [projectId, userId]
  );
}

/** Resolve a page to its project, then check membership in one round trip. */
export function getMembershipForPage(pageId, userId) {
  return queryOne(
    `SELECT m.*, p.project_id
       FROM pages p
       JOIN project_members m ON m.project_id = p.project_id
      WHERE p.id = ? AND m.user_id = ?`,
    [pageId, userId]
  );
}

/** Resolve a block to its project, then check membership. */
export function getMembershipForBlock(blockId, userId) {
  return queryOne(
    `SELECT m.*, b.page_id
       FROM blocks b
       JOIN pages p            ON p.id = b.page_id
       JOIN project_members m  ON m.project_id = p.project_id
      WHERE b.id = ? AND m.user_id = ?`,
    [blockId, userId]
  );
}

export function canEdit(membership) {
  return membership && (membership.role === 'owner' || membership.role === 'editor');
}

/**
 * Express middleware factory. Reads the project id from the given
 * route param, attaches req.membership, and 404s for non-members.
 */
export function requireProjectMember(param = 'projectId') {
  return async (req, res, next) => {
    const membership = await getMembership(req.params[param], req.user.id);
    if (!membership) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    req.membership = membership;
    next();
  };
}
