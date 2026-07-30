import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';

import { assertConnection } from './db.js';
import { attachRealtime } from './realtime.js';
import authRoutes from './routes/auth.routes.js';
import projectRoutes from './routes/project.routes.js';
import pageRoutes from './routes/page.routes.js';

const app = express();
const httpServer = createServer(app);

// Comma-separated so you can list localhost and your Vercel URL at once.
const origins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(cors({ origin: origins, credentials: true }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'notion-clone-api' }));

app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/pages', pageRoutes);

app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));

// Async route handlers throw into here rather than hanging the request.
app.use((err, _req, res, _next) => {
  console.error('[api]', err);
  res.status(500).json({ error: 'Something went wrong on our end.' });
});

attachRealtime(httpServer, origins);

const PORT = Number(process.env.PORT) || 4000;

try {
  await assertConnection();
  httpServer.listen(PORT, () => {
    console.log(`\n  API + WebSocket listening on http://localhost:${PORT}`);
    console.log(`  Accepting browsers from: ${origins.join(', ')}\n`);
  });
} catch (err) {
  console.error('\n  Could not reach MySQL. Check server/.env and that MySQL is running.');
  console.error(`  ${err.message}\n`);
  process.exit(1);
}
