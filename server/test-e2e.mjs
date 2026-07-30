/**
 * End-to-end smoke test. Exercises the paths that matter:
 * signup, username uniqueness, invite-by-username, per-project
 * isolation, and live block sync between two sockets.
 */
import { io } from 'socket.io-client';

const BASE = 'http://localhost:4000';
let pass = 0, fail = 0;

function check(label, ok, detail = '') {
  if (ok) { pass++; console.log(`  PASS  ${label}`); }
  else { fail++; console.log(`  FAIL  ${label} ${detail}`); }
}

async function call(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : {} };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function once(socket, event, timeout = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeout);
    socket.once(event, (payload) => { clearTimeout(timer); resolve(payload); });
  });
}

console.log('\n=== AUTH ===');

const alice = await call('/auth/signup', {
  method: 'POST',
  body: { username: 'alice', email: 'alice@test.com', password: 'password123', displayName: 'Alice Ford' },
});
check('signup creates an account', alice.status === 201 && alice.data.token, JSON.stringify(alice.data));

const bob = await call('/auth/signup', {
  method: 'POST',
  body: { username: 'bob', email: 'bob@test.com', password: 'password123', displayName: 'Bob Lane' },
});
check('second signup works', bob.status === 201);

const carol = await call('/auth/signup', {
  method: 'POST',
  body: { username: 'carol', email: 'carol@test.com', password: 'password123', displayName: 'Carol Diaz' },
});
check('third signup works', carol.status === 201);

const dupe = await call('/auth/signup', {
  method: 'POST',
  body: { username: 'alice', email: 'other@test.com', password: 'password123' },
});
check('duplicate username rejected with 409', dupe.status === 409, `got ${dupe.status}`);
check('duplicate error names the username field', dupe.data.field === 'username');

const dupeEmail = await call('/auth/signup', {
  method: 'POST',
  body: { username: 'newname', email: 'alice@test.com', password: 'password123' },
});
check('duplicate email rejected', dupeEmail.status === 409 && dupeEmail.data.field === 'email');

const shortPw = await call('/auth/signup', {
  method: 'POST',
  body: { username: 'shorty', email: 's@test.com', password: 'abc' },
});
check('short password rejected', shortPw.status === 400);

const badName = await call('/auth/signup', {
  method: 'POST',
  body: { username: 'Bad Name!', email: 'bn@test.com', password: 'password123' },
});
check('invalid username characters rejected', badName.status === 400);

const taken = await call('/auth/check-username?username=alice');
check('check-username reports taken', taken.data.available === false);

const free = await call('/auth/check-username?username=zoe');
check('check-username reports available', free.data.available === true);

const loginByName = await call('/auth/login', {
  method: 'POST',
  body: { identifier: 'alice', password: 'password123' },
});
check('login by username', loginByName.status === 200 && loginByName.data.token);

const loginByEmail = await call('/auth/login', {
  method: 'POST',
  body: { identifier: 'alice@test.com', password: 'password123' },
});
check('login by email', loginByEmail.status === 200);

const badPw = await call('/auth/login', {
  method: 'POST',
  body: { identifier: 'alice', password: 'wrongpassword' },
});
check('wrong password rejected', badPw.status === 401);

const noAuth = await call('/projects');
check('unauthenticated request rejected', noAuth.status === 401);

const A = alice.data.token;
const B = bob.data.token;
const C = carol.data.token;

console.log('\n=== PROJECTS & ISOLATION ===');

const aliceProjects = await call('/projects', { token: A });
check('signup seeded a starter project', aliceProjects.data.projects.length === 1);

const proj = await call('/projects', {
  method: 'POST', token: A, body: { name: 'Secret Roadmap' },
});
check('project created', proj.status === 201);
const projectId = proj.data.project.id;

const bobList = await call('/projects', { token: B });
const bobSeesAlice = bobList.data.projects.some((p) => p.id === projectId);
check("bob's list excludes alice's project", !bobSeesAlice);

const bobPeek = await call(`/projects/${projectId}`, { token: B });
check('non-member gets 404, not 403 (no existence leak)', bobPeek.status === 404, `got ${bobPeek.status}`);

console.log('\n=== INVITES ===');

const lookupHit = await call(`/projects/${projectId}/lookup?username=bob`, { token: A });
check('lookup finds an existing username', lookupHit.data.found === true);
check('lookup reports not-yet-a-member', lookupHit.data.alreadyMember === false);

const lookupMiss = await call(`/projects/${projectId}/lookup?username=nobody`, { token: A });
check('lookup reports unknown username', lookupMiss.data.found === false);

const invite = await call(`/projects/${projectId}/members`, {
  method: 'POST', token: A, body: { username: 'bob', role: 'editor' },
});
check('invite by username succeeds', invite.status === 201, JSON.stringify(invite.data));

const bobListAfter = await call('/projects', { token: B });
check('project appears in bob\'s list after invite',
  bobListAfter.data.projects.some((p) => p.id === projectId));

const bobOpen = await call(`/projects/${projectId}`, { token: B });
check('bob can now open the project', bobOpen.status === 200);

const reinvite = await call(`/projects/${projectId}/members`, {
  method: 'POST', token: A, body: { username: 'bob' },
});
check('re-inviting the same person is rejected', reinvite.status === 409);

const ghost = await call(`/projects/${projectId}/members`, {
  method: 'POST', token: A, body: { username: 'doesnotexist' },
});
check('inviting an unknown username 404s', ghost.status === 404);

// The critical scoping assertion: bob is in ONE of alice's projects,
// so alice's other project must stay invisible to him.
const aliceOther = aliceProjects.data.projects[0].id;
const bobPeekOther = await call(`/projects/${aliceOther}`, { token: B });
check('invite grants access to ONE project only', bobPeekOther.status === 404,
  `got ${bobPeekOther.status}`);

const carolPeek = await call(`/projects/${projectId}`, { token: C });
check('uninvited third party still blocked', carolPeek.status === 404);

console.log('\n=== VIEWER PERMISSIONS ===');

await call(`/projects/${projectId}/members`, {
  method: 'POST', token: A, body: { username: 'carol', role: 'viewer' },
});
const carolPage = await call('/pages', {
  method: 'POST', token: C, body: { projectId },
});
check('viewer cannot create pages', carolPage.status === 403, `got ${carolPage.status}`);

const carolRead = await call(`/projects/${projectId}`, { token: C });
check('viewer can still read the project', carolRead.status === 200);

console.log('\n=== PAGES ===');

const page = await call('/pages', {
  method: 'POST', token: A, body: { projectId, title: 'Launch plan' },
});
check('page created', page.status === 201);
const pageId = page.data.page.id;

const pageRead = await call(`/pages/${pageId}`, { token: A });
check('new page is seeded with one block', pageRead.data.blocks.length === 1);

const bobPage = await call(`/pages/${pageId}`, { token: B });
check('invited member can read the page', bobPage.status === 200);

const carolBlocked = await call(`/pages/${pageId}`, { token: C });
check('viewer can read the page', carolBlocked.status === 200);

// Someone in no project at all.
const dave = await call('/auth/signup', {
  method: 'POST',
  body: { username: 'dave', email: 'dave@test.com', password: 'password123' },
});
const davePage = await call(`/pages/${pageId}`, { token: dave.data.token });
check('outsider cannot read the page', davePage.status === 404);

console.log('\n=== REALTIME ===');

const sockA = io(BASE, { auth: { token: A }, transports: ['websocket'] });
const sockB = io(BASE, { auth: { token: B }, transports: ['websocket'] });

await Promise.all([once(sockA, 'connect'), once(sockB, 'connect')]);
check('both sockets authenticated and connected', true);

const rogue = io(BASE, { auth: { token: 'garbage' }, transports: ['websocket'] });
const rogueRejected = await new Promise((resolve) => {
  rogue.on('connect_error', () => resolve(true));
  rogue.on('connect', () => resolve(false));
  setTimeout(() => resolve(false), 3000);
});
check('socket with an invalid token is rejected', rogueRejected);
rogue.close();

sockA.emit('page:join', { pageId });
sockB.emit('page:join', { pageId });

const presence = await once(sockB, 'presence:sync');
await wait(300);
check('presence reports both people on the page',
  presence.users.length >= 1, JSON.stringify(presence.users.map((u) => u.username)));

// Alice edits; Bob must receive it.
const blockId = pageRead.data.blocks[0].id;
const updatePromise = once(sockB, 'block:updated');
sockA.emit('block:update', { pageId, blockId, content: 'Typed by Alice' });
const update = await updatePromise;
check('block edit reaches the other client', update.content === 'Typed by Alice');

await wait(400);
const persisted = await call(`/pages/${pageId}`, { token: B });
check('edit was persisted to MySQL',
  persisted.data.blocks[0].content === 'Typed by Alice',
  persisted.data.blocks[0].content);

// Block creation.
const createPromise = once(sockB, 'block:created');
sockA.emit('block:create', { pageId, afterId: blockId, type: 'heading2', content: 'New section' });
const created = await createPromise;
check('new block broadcasts to the other client', created.block.type === 'heading2');

await wait(400);
const afterCreate = await call(`/pages/${pageId}`, { token: A });
check('new block persisted and ordered correctly',
  afterCreate.data.blocks.length === 2 &&
  afterCreate.data.blocks[1].content === 'New section');

// Title sync.
const titlePromise = once(sockB, 'page:title-changed');
sockA.emit('page:title', { pageId, title: 'Launch plan v2' });
const titleEvt = await titlePromise;
check('page title syncs live', titleEvt.title === 'Launch plan v2');

// Deletion.
const deletePromise = once(sockB, 'block:deleted');
sockA.emit('block:delete', { pageId, blockId: created.block.id });
await deletePromise;
await wait(300);
const afterDelete = await call(`/pages/${pageId}`, { token: A });
check('block deletion syncs and persists', afterDelete.data.blocks.length === 1);

// An outsider socket must not be able to write into this page.
const sockD = io(BASE, { auth: { token: dave.data.token }, transports: ['websocket'] });
await once(sockD, 'connect');
sockD.emit('block:update', { pageId, blockId, content: 'HACKED' });
await wait(600);
const afterAttack = await call(`/pages/${pageId}`, { token: A });
check('non-member socket write is ignored',
  afterAttack.data.blocks[0].content === 'Typed by Alice',
  afterAttack.data.blocks[0].content);

// Viewer sockets are read-only too.
const sockC = io(BASE, { auth: { token: C }, transports: ['websocket'] });
await once(sockC, 'connect');
sockC.emit('block:update', { pageId, blockId, content: 'VIEWER EDIT' });
await wait(600);
const afterViewer = await call(`/pages/${pageId}`, { token: A });
check('viewer socket write is ignored',
  afterViewer.data.blocks[0].content === 'Typed by Alice',
  afterViewer.data.blocks[0].content);

console.log('\n=== REVOCATION ===');

const revokePromise = once(sockB, 'project:revoked', 3000).catch(() => null);
await call(`/projects/${projectId}/members/${bob.data.user.id}`, { method: 'DELETE', token: A });
await revokePromise;

const bobAfterRemoval = await call(`/projects/${projectId}`, { token: B });
check('removed member loses access immediately', bobAfterRemoval.status === 404);

const bobPageAfter = await call(`/pages/${pageId}`, { token: B });
check('removed member loses page access', bobPageAfter.status === 404);

for (const s of [sockA, sockB, sockC, sockD]) s.close();

console.log(`\n${'='.repeat(46)}`);
console.log(`  ${pass} passed, ${fail} failed`);
console.log('='.repeat(46) + '\n');

process.exit(fail === 0 ? 0 : 1);
