# Quickstart

Four commands. Needs Node 18+ and a running MySQL.

```bash
# 1
cd server && cp .env.example .env
#    edit .env: set DB_USER / DB_PASSWORD to your MySQL credentials

# 2
npm install && npm run db:setup && npm run dev

# 3  (new terminal)
cd client && cp .env.example .env && npm install && npm run dev

# 4
open http://localhost:5173
```

Sign up, then open a **second incognito window** and sign up as someone else.
Invite them with the Share button, open the same page in both, and type.

Full details in [README.md](./README.md). Deploying: [DEPLOYMENT.md](./DEPLOYMENT.md).
