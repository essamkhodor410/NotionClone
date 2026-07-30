import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { query, queryOne } from '../db.js';
import { requireAuth, getMembershipForPage, canEdit } from '../auth.js';
import { emitToProject } from '../realtime.js';

const router = Router();
router.use(requireAuth);

/** GET /api/pages/:pageId — the page plus its blocks in order. */
router.get('/:pageId', async (req, res) => {
  const membership = await getMembershipForPage(req.params.pageId, req.user.id);
  if (!membership) return res.status(404).json({ error: 'Page not found.' });

  const page = await queryOne('SELECT * FROM pages WHERE id = ?', [req.params.pageId]);
  const blocks = await query(
    'SELECT id, type, content, checked, position FROM blocks WHERE page_id = ? ORDER BY position ASC',
    [req.params.pageId]
  );

  res.json({
    page,
    blocks: blocks.map((b) => ({ ...b, checked: Boolean(b.checked) })),
    role: membership.role,
  });
});

/** POST /api/pages  { projectId, title } */
router.post('/', async (req, res) => {
  const { projectId } = req.body || {};
  const membership = await queryOne(
    'SELECT * FROM project_members WHERE project_id = ? AND user_id = ?',
    [projectId, req.user.id]
  );
  if (!membership) return res.status(404).json({ error: 'Project not found.' });
  if (!canEdit(membership)) {
    return res.status(403).json({ error: 'Viewers can\u2019t create pages.' });
  }

  // Append: one past the current maximum, leaving room to insert later.
  const last = await queryOne(
    'SELECT MAX(position) AS max_pos FROM pages WHERE project_id = ?',
    [projectId]
  );
  const position = (last?.max_pos || 0) + 1000;

  const id = randomUUID();
  const title = String(req.body?.title || '').trim() || 'Untitled';

  await query(
    'INSERT INTO pages (id, project_id, title, icon, position, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    [id, projectId, title, req.body?.icon || 'file', position, req.user.id]
  );
  // A page with no blocks has nowhere to put the cursor, so seed one.
  await query(
    'INSERT INTO blocks (id, page_id, type, content, position) VALUES (?, ?, ?, ?, ?)',
    [randomUUID(), id, 'paragraph', '', 1000]
  );

  const page = await queryOne('SELECT * FROM pages WHERE id = ?', [id]);
  emitToProject(projectId, 'page:created', { page });
  res.status(201).json({ page });
});

/** PATCH /api/pages/:pageId  { title, icon } */
router.patch('/:pageId', async (req, res) => {
  const membership = await getMembershipForPage(req.params.pageId, req.user.id);
  if (!membership) return res.status(404).json({ error: 'Page not found.' });
  if (!canEdit(membership)) {
    return res.status(403).json({ error: 'You have view-only access to this project.' });
  }

  const fields = [];
  const values = [];
  if (typeof req.body?.title === 'string') {
    fields.push('title = ?');
    values.push(req.body.title.trim() || 'Untitled');
  }
  if (typeof req.body?.icon === 'string') {
    fields.push('icon = ?');
    values.push(req.body.icon);
  }
  if (!fields.length) return res.status(400).json({ error: 'Nothing to update.' });

  values.push(req.params.pageId);
  await query(`UPDATE pages SET ${fields.join(', ')} WHERE id = ?`, values);

  const page = await queryOne('SELECT * FROM pages WHERE id = ?', [req.params.pageId]);
  emitToProject(membership.project_id, 'page:updated', { page });
  res.json({ page });
});

/** DELETE /api/pages/:pageId */
router.delete('/:pageId', async (req, res) => {
  const membership = await getMembershipForPage(req.params.pageId, req.user.id);
  if (!membership) return res.status(404).json({ error: 'Page not found.' });
  if (!canEdit(membership)) {
    return res.status(403).json({ error: 'You have view-only access to this project.' });
  }

  const remaining = await queryOne(
    'SELECT COUNT(*) AS n FROM pages WHERE project_id = ?',
    [membership.project_id]
  );
  if (Number(remaining.n) <= 1) {
    return res.status(400).json({ error: 'A project needs at least one page.' });
  }

  await query('DELETE FROM pages WHERE id = ?', [req.params.pageId]);
  emitToProject(membership.project_id, 'page:deleted', { pageId: req.params.pageId });
  res.json({ ok: true });
});

export default router;
