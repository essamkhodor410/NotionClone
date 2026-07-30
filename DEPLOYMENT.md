# Deploying

## Why the backend isn't on Vercel

Vercel runs serverless functions. They spin up per request, and freeze or die
once the response is sent. A WebSocket needs a process that stays alive holding
an open TCP connection for minutes or hours, so Socket.IO cannot run there.

So the deployment is split:

| Piece | Host | Why |
| --- | --- | --- |
| React frontend | **Vercel** | Static files on a CDN — exactly what Vercel is best at |
| Express + Socket.IO | **Railway** / Render / Fly.io | Long-lived process, holds WebSocket connections |
| MySQL | **Railway** / PlanetScale / Aiven | Managed database |

Railway is the least friction because it can host the API and the MySQL
instance side by side and wire the credentials up for you. All three have a
free tier.

---

## 1. Database + backend on Railway

1. Sign in at [railway.app](https://railway.app) and create a new project.
2. **Add MySQL**: *New → Database → MySQL*. Railway provisions it and exposes
   the connection variables.
3. **Add the API**: *New → GitHub Repo*, pick your repo, and set the root
   directory to `server`.
4. Under the service's **Variables** tab, set:

   ```
   DB_HOST=${{MySQL.MYSQLHOST}}
   DB_PORT=${{MySQL.MYSQLPORT}}
   DB_USER=${{MySQL.MYSQLUSER}}
   DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}
   DB_NAME=${{MySQL.MYSQLDATABASE}}
   JWT_SECRET=<paste a long random string>
   CLIENT_ORIGIN=https://your-app.vercel.app
   ```

   The `${{MySQL.*}}` syntax is Railway's variable referencing — it pulls the
   real values from the database service so you never copy a password by hand.

   Generate the JWT secret with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

5. **Create the tables.** Railway's MySQL service has a *Data* tab with a query
   console — paste the contents of `server/schema.sql` and run it. Or from your
   machine, using the connection string Railway shows:

   ```bash
   mysql -h <host> -P <port> -u <user> -p<password> < server/schema.sql
   ```

   Note that `schema.sql` starts with `CREATE DATABASE IF NOT EXISTS notionclone`.
   Railway already made a database with its own name, so either set
   `DB_NAME=notionclone`, or delete the first two statements from the file and
   run the rest against the database Railway gave you.

6. Under **Settings → Networking**, click *Generate Domain*. Copy the URL —
   something like `https://your-api.up.railway.app`. That's your backend.

Confirm it's alive:

```bash
curl https://your-api.up.railway.app/api/health
# {"ok":true,"service":"notion-clone-api"}
```

### Render instead

Same shape. *New → Web Service*, root directory `server`, build command
`npm install`, start command `npm start`. Add the same environment variables.
Render supports WebSockets on all plans, though free instances sleep after
inactivity and take a moment to wake.

---

## 2. Frontend on Vercel

1. Import the repo at [vercel.com/new](https://vercel.com/new).
2. Set **Root Directory** to `client`. Vercel will detect Vite and fill in
   `npm run build` / `dist` on its own; `client/vercel.json` also declares this
   explicitly, including the SPA rewrite that keeps client-side routing working
   on refresh.
3. Add one environment variable:

   ```
   VITE_API_URL=https://your-api.up.railway.app
   ```

   No trailing slash. Vite inlines `VITE_*` variables at build time, so if you
   change this later you have to **redeploy** — editing the variable alone
   won't affect the already-built bundle.

4. Deploy.

---

## 3. Close the CORS loop

Go back to Railway and set `CLIENT_ORIGIN` to your real Vercel URL, then
redeploy the backend.

The server reads this as a comma-separated list, which is useful for keeping
local development working against the deployed API, and for Vercel's preview
deployments:

```
CLIENT_ORIGIN=http://localhost:5173,https://your-app.vercel.app
```

This value governs both the CORS policy and the Socket.IO handshake. If the
frontend loads but shows **Offline** in the top bar, this is almost always why —
open the browser console and look for a CORS error on the socket request.

---

## Checklist

- [ ] `curl https://your-api.../api/health` returns `{"ok":true}`
- [ ] All five tables exist (`users`, `projects`, `project_members`, `pages`, `blocks`)
- [ ] `JWT_SECRET` is a real random string, not the placeholder
- [ ] `VITE_API_URL` has no trailing slash, and the frontend was rebuilt after setting it
- [ ] `CLIENT_ORIGIN` contains the exact Vercel URL, scheme included
- [ ] Signup works, and the top bar reads **Live** rather than **Offline**
- [ ] Two browsers on the same page see each other's edits

---

## Troubleshooting

**Top bar says "Offline".** The socket can't connect. Check `CLIENT_ORIGIN` on
the backend matches your Vercel domain exactly, and that `VITE_API_URL` points
at the backend rather than the frontend.

**"Can't reach the server."** `VITE_API_URL` is wrong, or the backend is asleep
(Render free tier) or crashed. Check the host's logs.

**Signup returns 500.** The tables don't exist. Re-run `schema.sql`.

**Everything works locally, nothing works deployed.** Nine times out of ten it's
a trailing slash on `VITE_API_URL`, or forgetting that Vite needs a rebuild after
an environment variable changes.

**Free-tier cold starts.** Render and Fly free instances sleep. The first request
after idle takes a few seconds and the socket may show Offline briefly before it
reconnects. Railway's starter plan doesn't sleep, which makes it the better
choice for something you want to send to people.
