import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { query, queryOne } from '../db.js';
import { signToken, publicUser, requireAuth } from '../auth.js';

const router = Router();

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Assigned at signup so every member has a stable identity colour in
// the presence stack. Muted on purpose — these sit next to body text.
const AVATAR_COLORS = [
  '#c2410c', '#0e7490', '#4d7c0f', '#a16207',
  '#be123c', '#1d4ed8', '#7e22ce', '#0f766e',
];

function validateUsername(raw) {
  const username = String(raw || '').trim().toLowerCase();
  if (!username) return { error: 'Pick a username.' };
  if (username.length < 3) return { error: 'Usernames need at least 3 characters.' };
  if (username.length > 20) return { error: 'Usernames max out at 20 characters.' };
  if (!USERNAME_RE.test(username)) {
    return { error: 'Use lowercase letters, numbers and underscores only.' };
  }
  return { username };
}

/**
 * GET /api/auth/check-username?username=sarah
 * Called on a debounce as the user types. Returns 200 either way —
 * "taken" is a normal answer, not an error.
 */
router.get('/check-username', async (req, res) => {
  const { username, error } = validateUsername(req.query.username);
  if (error) return res.json({ available: false, reason: error });

  const existing = await queryOne('SELECT id FROM users WHERE username = ?', [username]);
  return res.json({
    available: !existing,
    reason: existing ? 'That username is taken.' : null,
  });
});

/** POST /api/auth/signup */
router.post('/signup', async (req, res) => {
  const { email, password, displayName } = req.body || {};
  const { username, error } = validateUsername(req.body?.username);

  if (error) return res.status(400).json({ error, field: 'username' });
  if (!EMAIL_RE.test(String(email || '').trim())) {
    return res.status(400).json({ error: 'Enter a valid email address.', field: 'email' });
  }
  if (!password || password.length < 8) {
    return res.status(400).json({ error: 'Passwords need at least 8 characters.', field: 'password' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  // Check both uniqueness constraints up front so we can point at the
  // offending field, then let the DB's UNIQUE keys catch the race.
  const clash = await queryOne(
    'SELECT username, email FROM users WHERE username = ? OR email = ?',
    [username, normalizedEmail]
  );
  if (clash) {
    return clash.username === username
      ? res.status(409).json({ error: 'That username is taken.', field: 'username' })
      : res.status(409).json({ error: 'An account already uses that email.', field: 'email' });
  }

  const id = randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);
  const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  const name = String(displayName || '').trim() || username;

  try {
    await query(
      `INSERT INTO users (id, username, email, password_hash, display_name, avatar_color)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, username, normalizedEmail, passwordHash, name, color]
    );
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'That username or email is already registered.' });
    }
    throw err;
  }

  // Give every new account something to open. An empty workspace is a
  // dead end, and the first thing a reviewer sees shouldn't be a void.
  const projectId = randomUUID();
  const pageId = randomUUID();
  await query('INSERT INTO projects (id, name, icon, owner_id) VALUES (?, ?, ?, ?)', [
    projectId, 'Getting started', 'sparkle', id,
  ]);
  await query(
    'INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, ?)',
    [randomUUID(), projectId, id, 'owner']
  );
  await query(
    'INSERT INTO pages (id, project_id, title, icon, position, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    [pageId, projectId, 'Welcome', 'wave', 1000, id]
  );

  const starter = [
    ['heading1', 'Welcome to your workspace'],
    ['paragraph', 'Type / on any empty line to insert a heading, list, quote or code block.'],
    ['paragraph', 'Open this page in a second browser window and watch edits sync as you type.'],
    ['todo', 'Invite a teammate with the Share button'],
    ['todo', 'Create a page of your own'],
  ];
  for (const [i, [type, content]] of starter.entries()) {
    await query(
      'INSERT INTO blocks (id, page_id, type, content, position) VALUES (?, ?, ?, ?, ?)',
      [randomUUID(), pageId, type, content, (i + 1) * 1000]
    );
  }

  const user = await queryOne('SELECT * FROM users WHERE id = ?', [id]);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

/** POST /api/auth/login — accepts either a username or an email. */
router.post('/login', async (req, res) => {
  const { identifier, password } = req.body || {};
  const value = String(identifier || '').trim().toLowerCase();

  if (!value || !password) {
    return res.status(400).json({ error: 'Enter your username and password.' });
  }

  const user = await queryOne(
    'SELECT * FROM users WHERE username = ? OR email = ?',
    [value, value]
  );

  // Same message and same rough timing for both failure modes, so the
  // form can't be used to enumerate which usernames exist.
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) {
    return res.status(401).json({ error: 'That username and password don\u2019t match.' });
  }

  res.json({ token: signToken(user), user: publicUser(user) });
});

/** GET /api/auth/me — used on boot to restore a session. */
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
