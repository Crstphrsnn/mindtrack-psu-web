# MindTrack – React PWA + MySQL API

Converted from the uploaded MindTrack Firebase PWA project with counselor registration, Super Admin approval, and optional authorized demo accounts.

**Start here:** [`MINDTRACK_MYSQL_SETUP_DEPLOYMENT_GUIDE.md`](./MINDTRACK_MYSQL_SETUP_DEPLOYMENT_GUIDE.md) (Tagalog, complete local setup & Railway deployment instructions).

## Quick commands

```powershell
npm install
Copy-Item .env.example .env
# Edit .env with your own MySQL credentials.
npm run db:init
# Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD in .env.
npm run bootstrap:admin
npm run dev:full
```

Open `http://localhost:5173` for local development. For production:

```powershell
npm test
npm run build
npm start
```

Express serves the compiled PWA on `http://localhost:3000` and the API under `/api/*`. The MySQL backend uses secure server-side sessions, SQL account roles, and server-enforced authorization.

**Safety:** Do not deploy for real counseling records before MySQL/SMTP end-to-end tests, formal privacy review, backups and a controlled migration plan for any existing Firebase data. Existing Firebase users/data were **not** imported because they were not in the uploaded ZIP. The majority of dynamic records use JSON columns in MySQL rather than fully normalized tables.
