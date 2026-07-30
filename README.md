# Workspace — a real-time collaborative editor

A Notion-style block editor where several people edit the same page at once.
React on the front, Express + Socket.IO on the back, MySQL underneath.

Built to demonstrate the part of collaborative software that is actually hard:
keeping several browsers in agreement about a shared document, and making sure
each person only ever sees the projects they were invited to.

---

## The 60-second demo

Open the app in two browser windows, sign in as two different accounts, invite
one to the other's project, and open the same page in both. Type in one window.

The other updates as you type — no refresh, no save button. Each person's cursor
shows up as a coloured flag on whichever block they're in, and their avatar
appears in the top bar.

---

## Running it locally

You need Node 18+ and a running MySQL 8 (or MariaDB 10.4+).

```bash
# 1. Database
cd server
cp .env.example .env          # then edit the DB_ values to match your MySQL
npm install
npm run db:setup              # creates the database and all five tables

# 2. API + WebSocket server  → http://localhost:4000
npm run dev

# 3. Frontend, in a second terminal  → http://localhost:5173
cd ../client
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`, create an account, and you're in. Signup seeds a
starter project so you never land on an empty screen.

To see collaboration, open a second **incognito** window (not just a second tab —
they'd share the same login) and sign up as a second user.

### If `npm run db:setup` fails

It almost always means MySQL is rejecting the credentials in `server/.env`.
On a fresh MariaDB install, `root` authenticates over a unix socket and will
refuse a TCP connection. Create a normal user instead:

```sql
CREATE USER 'notion'@'%' IDENTIFIED BY 'yourpassword';
GRANT ALL PRIVILEGES ON notionclone.* TO 'notion'@'%';
FLUSH PRIVILEGES;
```

Then set `DB_USER=notion` and `DB_PASSWORD=yourpassword` in `server/.env`.

---

## Deploying

See **[DEPLOYMENT.md](./DEPLOYMENT.md)**.

The short version: the frontend goes on Vercel, the backend does **not**.
Vercel's serverless functions can't hold a persistent WebSocket connection —
they're request-scoped and freeze between invocations. The backend goes on
Railway, Render, or Fly.io, all of which run a real long-lived process.

This split is how production apps in this shape are actually deployed, and
`DEPLOYMENT.md` walks through both halves.

---

## Architecture

```
┌──────────────────────────┐         ┌───────────────────────────────┐
│  React (Vite)            │  REST   │  Express                      │
│                          │ ──────► │  auth · projects · pages      │
│  · block editor          │         │                               │
│  · presence + cursors    │  WS     │  Socket.IO                    │
│  · optimistic state      │ ◄─────► │  rooms · presence · sync      │
└──────────────────────────┘         └──────────────┬────────────────┘
                                                    │
                                             ┌──────▼──────┐
                                             │   MySQL     │
                                             └─────────────┘
```

REST handles anything transactional — signing up, creating a project, sending an
invite. The socket handles anything that happens per-keystroke. Splitting them
this way means a dropped WebSocket degrades typing latency rather than breaking
authentication.

### Data model

Five tables. The one that matters is `project_members`.

```
users ──┬── projects ──── pages ──── blocks
        │       │
        └── project_members
```

**A user can see a project if and only if a row exists in `project_members`.**
There is no public flag, no admin bypass, and no "shared with everyone" path.
Every read and every write — REST and socket alike — joins against that table.

Because a page belongs to exactly one project, page and block access is derived
transitively. Inviting someone to one project gives them that project. It gives
them nothing else, even if you own twelve others. There's a test for exactly
this (`invite grants access to ONE project only`).

Non-members get **404, not 403**. Returning "forbidden" would confirm that a
project with that ID exists, which leaks the existence of private documents to
anyone willing to guess UUIDs.

### Realtime

Socket.IO with three kinds of room:

| Room | Purpose |
| --- | --- |
| `page:<id>` | Block edits and cursors for people looking at one page |
| `project:<id>` | Sidebar changes — pages created, renamed, deleted |
| `user:<id>` | Events for one person across their tabs — being invited, losing access |

Authentication happens once, in the handshake: an unauthenticated socket never
reaches a single event handler. Authorization is re-checked per event, because
membership can be revoked mid-session — and when it is, `project:revoked` fires
on that user's personal room and their sidebar updates immediately.

Editing flow:

1. Keystroke updates local React state immediately. Typing never waits on the network.
2. A 260 ms debounce batches the burst into one `block:update`.
3. Server verifies membership, writes to MySQL, broadcasts to the room *except the sender*.
4. Other clients patch their state. A block is only rewritten from the DOM if the
   user isn't currently focused in it — otherwise a remote edit would yank the caret
   to position zero mid-word.

### Block positioning

`blocks.position` is a `DOUBLE`, not an `INT`. Inserting between two blocks takes
the midpoint of their positions:

```
1000 ──── insert ────► 1500 ──── insert ────► 1750
2000                   2000                   2000
```

No sibling rows are ever renumbered. This matters under concurrency: if inserting
a block required rewriting the positions of everything below it, two people adding
blocks in different parts of the same page would collide constantly.

---

## Tests

```bash
cd server
npm install --no-save socket.io-client
node test-e2e.mjs        # requires MySQL + the server running
```

48 assertions covering signup and username uniqueness, login by username or
email, project isolation between users, invite-by-username, viewer-vs-editor
permissions, live block sync between two sockets, persistence, and access
revocation. Including the ones that matter most:

- a socket belonging to a non-member is silently ignored when it tries to write
- a viewer's socket is ignored too
- an invite to one project grants access to that project and no other

---

## Honest engineering notes

Things a reviewer would reasonably ask about.

**Conflict resolution is last-write-wins per block.** Two people typing in
*different* blocks never conflict — that's the common case and it's handled
correctly. Two people typing in the *same* block at the same moment will clobber
each other, because the whole block's text is sent rather than a diff.

Solving that properly means a CRDT — Yjs or Automerge — where each character
carries identity and merges are commutative. That's the right answer for a
production editor and deliberately out of scope here; bolting Yjs on would have
replaced the interesting part of this project with a library call. The block-level
granularity keeps the failure mode narrow and easy to describe, which is the
honest tradeoff rather than a hidden one.

**Presence is in-process memory.** It's a `Map` in `realtime.js`. Presence is
worthless the moment it's stale, so there's nothing worth persisting. The real
cost is horizontal scaling: two server instances wouldn't see each other's
presence or broadcasts. The fix is the Socket.IO Redis adapter, which is roughly
a ten-line change.

**JWTs live in `localStorage`.** Simple, survives refresh, works across the
Vercel/Railway origin split. It's also readable by any XSS on the page. An
httpOnly cookie is stricter, at the cost of CSRF protection and cross-site cookie
configuration between two different domains. Given the deployment shape, this was
the deliberate trade.

**No rate limiting.** The username-availability endpoint in particular is a free
user-enumeration oracle. In production it wants `express-rate-limit` on a
per-IP budget.

**Rich text is plain text.** Blocks store strings, not spans. Bold and italic
within a line would need an inline mark model, which is its own project.

---

## Project layout

```
server/
  schema.sql              five tables, foreign keys, the membership constraint
  src/
    index.js              Express + HTTP + Socket.IO wiring
    db.js                 mysql2 pool
    auth.js               JWT, bcrypt, and the membership guards
    realtime.js           socket auth, rooms, presence, block sync
    routes/
      auth.routes.js      signup, login, live username check
      project.routes.js   projects, invite-by-username, members
      page.routes.js      pages and their blocks
  test-e2e.mjs            48-assertion smoke test

client/
  src/
    components/
      Block.jsx           one contentEditable block + caret maths
      Editor.jsx          block list, socket sync, optimistic state
      SlashMenu.jsx       keyboard-driven insert menu
      ShareDialog.jsx     invite by username with live lookup
      Sidebar.jsx         projects and pages
      UsernameField.jsx   debounced availability check
    routes/               Login, Signup, Workspace
    store/                auth + toast context
    styles.css            design tokens and every component style
```

---

## Notes on the frontend

Styling is hand-written CSS with a token system at the top of `styles.css`
rather than a utility framework — one fewer build step to go wrong in a zip
someone else has to run, and it made the Notion-like density easier to hit exactly.

A few details that are easy to miss and were the point:

- The caret never jumps when a collaborator types in the same page.
- Enter splits a block at the caret; Backspace at position zero merges back into
  the previous one, carrying the text with it.
- `# `, `## `, `- `, `1. `, `[] `, `> ` and ` ``` ` convert on the space, so
  `#hashtag` is left alone.
- A second Enter on an empty list item exits the list instead of adding a bullet.
- The slash menu has no open animation. It's a keyboard action people repeat
  dozens of times a session, and animating it would make the editor feel slow.
- Buttons scale to 97% on `:active`. Nothing enters from `scale(0)`.
- `prefers-reduced-motion` drops movement but keeps opacity and colour.
- Skeletons match the shape of the content they're standing in for, so nothing
  shifts on load.
