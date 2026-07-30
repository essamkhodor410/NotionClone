import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { query, queryOne } from '../db.js';
import { requireAuth, requireProjectMember, canEdit } from '../auth.js';
import { emitToProject } from '../realtime.js';

const router = Router();
router.use(requireAuth);

/**
 * GET /api/projects
 * Only projects the caller is a member of. The JOIN is the whole
 * access rule — there is no "or is public" branch anywhere.
 */
router.get('/', async (req, res) => {
  const projects = await query(
    `SELECT p.id, p.name, p.icon, p.owner_id, m.role,
            (SELECT COUNT(*) FROM project_members x WHERE x.project_id = p.id) AS member_count
       FROM projects p
       JOIN project_members m ON m.project_id = p.id
      WHERE m.user_id = ?
      ORDER BY p.created_at ASC`,
    [req.user.id]
  );
  res.json({ projects });
});

/** POST /api/projects */
router.post('/', async (req, res) => {
  const name = String(req.body?.name || '').trim() || 'Untitled project';
  const id = randomUUID();

  await query('INSERT INTO projects (id, name, icon, owner_id) VALUES (?, ?, ?, ?)', [
    id, name, req.body?.icon || 'book', req.user.id,
  ]);
  // The creator is a member like anyone else, just with the owner role.
  await query(
    'INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, ?)',
    [randomUUID(), id, req.user.id, 'owner']
  );

  const pageId = randomUUID();
  await query(
    'INSERT INTO pages (id, project_id, title, position, created_by) VALUES (?, ?, ?, ?, ?)',
    [pageId, id, 'Untitled', 1000, req.user.id]
  );
  await query(
    'INSERT INTO blocks (id, page_id, type, content, position) VALUES (?, ?, ?, ?, ?)',
    [randomUUID(), pageId, 'paragraph', '', 1000]
  );

  const project = await queryOne('SELECT * FROM projects WHERE id = ?', [id]);
  res.status(201).json({ project: { ...project, role: 'owner', member_count: 1 } });
});

/** GET /api/projects/:projectId — project, its pages, and its members. */
router.get('/:projectId', requireProjectMember(), async (req, res) => {
  const project = await queryOne('SELECT * FROM projects WHERE id = ?', [req.params.projectId]);
  const pages = await query(
    'SELECT id, title, icon, position, updated_at FROM pages WHERE project_id = ? ORDER BY position ASC',
    [req.params.projectId]
  );
  const members = await query(
    `SELECT u.id, u.username, u.display_name, u.avatar_color, m.role
       FROM project_members m
       JOIN users u ON u.id = m.user_id
      WHERE m.project_id = ?
      ORDER BY FIELD(m.role,'owner','editor','viewer'), u.username`,
    [req.params.projectId]
  );
  res.json({ project: { ...project, role: req.membership.role }, pages, members });
});

/** PATCH /api/projects/:projectId — rename. Owner only. */
router.patch('/:projectId', requireProjectMember(), async (req, res) => {
  if (req.membership.role !== 'owner') {
    return res.status(403).json({ error: 'Only the project owner can rename it.' });
  }
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Give the project a name.' });

  await query('UPDATE projects SET name = ? WHERE id = ?', [name, req.params.projectId]);
  emitToProject(req.params.projectId, 'project:updated', { id: req.params.projectId, name });
  res.json({ ok: true, name });
});

// ---------------------------------------------------------------
// Invites
// ---------------------------------------------------------------

/**
 * GET /api/projects/:projectId/lookup?username=sarah
 * Powers the live "found / not found" state under the invite input.
 * Also reports whether they're already in, so the UI can say so
 * before the user hits send.
 */
router.get('/:projectId/lookup', requireProjectMember(), async (req, res) => {
  const username = String(req.query.username || '').trim().toLowerCase();
  if (username.length < 3) return res.json({ found: false });

  const user = await queryOne(
    'SELECT id, username, display_name, avatar_color FROM users WHERE username = ?',
    [username]
  );
  if (!user) return res.json({ found: false });

  const member = await queryOne(
    'SELECT id FROM project_members WHERE project_id = ? AND user_id = ?',
    [req.params.projectId, user.id]
  );

  res.json({
    found: true,
    alreadyMember: Boolean(member),
    user: {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      avatarColor: user.avatar_color,
    },
  });
});

/**
 * POST /api/projects/:projectId/members  { username, role }
 * Grants access to this project and nothing else — the row we insert
 * names a single project_id, so there is no path from one invite to
 * another project the inviter happens to belong to.
 */
router.post('/:projectId/members', requireProjectMember(), async (req, res) => {
  if (!canEdit(req.membership)) {
    return res.status(403).json({ error: 'Viewers can\u2019t invite people.' });
  }

  const username = String(req.body?.username || '').trim().toLowerCase();
  const role = ['editor', 'viewer'].includes(req.body?.role) ? req.body.role : 'editor';

  if (!username) return res.status(400).json({ error: 'Enter a username to invite.' });

  const user = await queryOne('SELECT * FROM users WHERE username = ?', [username]);
  if (!user) {
    return res.status(404).json({ error: `No account with the username @${username}.` });
  }
  if (user.id === req.user.id) {
    return res.status(400).json({ error: 'You\u2019re already in this project.' });
  }

  try {
    await query(
      `INSERT INTO project_members (id, project_id, user_id, role, invited_by)
       VALUES (?, ?, ?, ?, ?)`,
      [randomUUID(), req.params.projectId, user.id, role, req.user.id]
    );
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: `@${username} is already in this project.` });
    }
    throw err;
  }

  const member = {
    id: user.id,
    username: user.username,
    display_name: user.display_name,
    avatar_color: user.avatar_color,
    role,
  };

  // Tell everyone already in the project, and push the new project
  // into the invitee's sidebar if they happen to be online.
  emitToProject(req.params.projectId, 'member:joined', {
    projectId: req.params.projectId,
    member,
  });
  emitToProject(`user:${user.id}`, 'project:granted', { projectId: req.params.projectId });

  res.status(201).json({ member });
});

/** DELETE /api/projects/:projectId/members/:userId */
router.delete('/:projectId/members/:userId', requireProjectMember(), async (req, res) => {
  const { projectId, userId } = req.params;
  const isSelf = userId === req.user.id;

  if (!isSelf && req.membership.role !== 'owner') {
    return res.status(403).json({ error: 'Only the owner can remove people.' });
  }

  const target = await queryOne(
    'SELECT * FROM project_members WHERE project_id = ? AND user_id = ?',
    [projectId, userId]
  );
  if (!target) return res.status(404).json({ error: 'They\u2019re not in this project.' });
  if (target.role === 'owner') {
    return res.status(400).json({ error: 'The owner can\u2019t be removed. Delete the project instead.' });
  }

  await query('DELETE FROM project_members WHERE project_id = ? AND user_id = ?', [projectId, userId]);
  emitToProject(projectId, 'member:left', { projectId, userId });
  emitToProject(`user:${userId}`, 'project:revoked', { projectId });
  res.json({ ok: true });
});

/** DELETE /api/projects/:projectId — owner only. Cascades to pages and blocks. */
router.delete('/:projectId', requireProjectMember(), async (req, res) => {
  if (req.membership.role !== 'owner') {
    return res.status(403).json({ error: 'Only the project owner can delete it.' });
  }
  await query('DELETE FROM projects WHERE id = ?', [req.params.projectId]);
  emitToProject(req.params.projectId, 'project:deleted', { projectId: req.params.projectId });
  res.json({ ok: true });
});

export default router;
