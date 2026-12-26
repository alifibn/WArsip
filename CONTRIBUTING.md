# Contributing to WArsip

Thank you for your interest in contributing to **WArsip**! 🎉
WArsip is a local document & media archive management system integrated with WhatsApp Web
(QR scan) — built with **React (Vite) · Fastify · Baileys · Socket.IO · MySQL · FastAPI**.

This guide explains how to set up your development environment, the code conventions you
**must follow**, the Git & Pull Request workflow, and the security rules to respect before
committing.

> By contributing, you are deemed to have read and agreed to our
> [Code of Conduct (`CODE_OF_CONDUCT.md`)](CODE_OF_CONDUCT.md).

---

## Table of Contents

- [Ways to Contribute](#ways-to-contribute)
- [Local Development Setup](#local-development-setup)
- [WArsip Code Conventions & Standards](#warsip-code-conventions--standards)
- [Git Workflow & Pull Requests](#git-workflow--pull-requests)
- [Mandatory Security Rules Before Committing](#mandatory-security-rules-before-committing)
- [Questions?](#questions)

---

## Ways to Contribute

There are many ways to help — you do not have to write code:

| Contribution | How |
|---|---|
| 🐛 **Report a bug** | Open an issue using the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.md) template |
| 💡 **Request a feature** | Open an issue using the [Feature Request](.github/ISSUE_TEMPLATE/feature_request.md) template |
| 📝 **Fix documentation** | Typos, broken links, unclear explanations — send a `docs/...` PR |
| 🔧 **Send a Pull Request** | Bug fixes, new features, or refactors following the conventions below |
| 💬 **Discuss & review** | Help answer issues and give constructive feedback on other people's PRs |

Before opening a new issue, please search first to see whether a similar problem has
already been reported.

---

## Local Development Setup

### Prerequisites

| Component | Recommended version | Notes |
|---|---|---|
| **Node.js** | ≥ 20 (tested on 25) | npm ≥ 10 |
| **Python** | ≥ 3.11 (tested on 3.14) | `python3 -m venv` available |
| **MySQL** | 8.x / 9.x | `utf8mb4` charset |
| **Git** | latest | for cloning & forking |

### 1. Clone the repository

```bash
git clone https://github.com/alifibn/WArsip.git
cd WArsip
```

*(If you are not a maintainer, fork the repository first and clone your fork — see [Git Workflow](#git-workflow--pull-requests).)*

### 2. Prepare the MySQL database

```bash
# macOS (Homebrew) — if MySQL is not running yet
brew services start mysql

# Create the `warsip` database + all tables (idempotent, no DROP)
mysql -u root -p < database/schema.sql
```

### 3. Run the Python microservice (port 4444)

```bash
cd python-service
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # match PYTHON_SERVICE_KEY with the backend
uvicorn app.main:app --host 127.0.0.1 --port 4444
```

Check: `curl http://127.0.0.1:4444/health`

### 4. Run the Node.js backend (port 3333)

```bash
# new terminal
cd backend
cp .env.example .env               # fill in ADMIN_PASSWORD, JWT_SECRET, MySQL credentials, service key
npm install
npm run seed                       # dummy data + physical files + thumbnails (needs the Python service running)
npm run migrate                    # ensure chat history tables + migrate wa_* → whatsapp_* (safe to re-run)
npm run dev                        # http://localhost:3333
```

Check: `curl http://localhost:3333/api/health`

> **Caution:** `npm run seed` empties (TRUNCATE) the archive tables and wipes the contents
> of `storage/`. Do not run it against important data. WhatsApp chat history
> (`whatsapp_chats`, `whatsapp_messages`) is **not** deleted by the seeder.

Useful verification scripts (no WhatsApp QR scan required):

```bash
npm run verify:whatsapp   # chat history persistence & deduplication
npm run verify:search     # /cari command + file re-send
npm run verify:access     # RBAC, WhatsApp whitelist & multi-number accounts
npm run verify:wa-lid     # bot access for LID JID senders
```

### 5. Run the React frontend (port 8888)

```bash
# new terminal
cd frontend
cp .env.example .env               # optional for local development
npm install
npm run dev                        # http://localhost:8888
```

Log in with `ADMIN_USERNAME` / `ADMIN_PASSWORD` from `backend/.env` (bootstrap values).
Vite proxies `/api` and `/socket.io` to `http://127.0.0.1:3333`, so the frontend does not
need to know the backend port.

### Port Summary

| Service | URL |
|---|---|
| React frontend (Vite) | `http://localhost:8888` |
| Fastify backend | `http://localhost:3333` |
| Python microservice | `http://127.0.0.1:4444` |

Details about `.env` configuration, the seeder, and the project structure are available in [`README.md`](README.md).

---

## WArsip Code Conventions & Standards

> **Important:** the conventions in this section are **mandatory**. Pull Requests that
> violate them will be asked to adjust before they can be merged.

### Frontend

- **React 19 (Vite 8) with plain JavaScript / JSX** — `.js` and `.jsx` only.
  **Do NOT use TypeScript** (no `.ts`/`.tsx`, no `tsconfig.json`, no TypeScript-style
  `interface`/`type` declarations).
- **Tailwind CSS v4** with CSS-first `@theme` configuration in `frontend/src/index.css` —
  no `tailwind.config.js`.
- Components are written as functions with *hooks*; global state uses the existing Contexts
  (`Theme`, `Toast`, `Auth`, `Realtime`).
- API calls go through the `frontend/src/lib/api.js` helper (axios) — do not scatter raw
  `fetch` calls inside components.
- Follow the existing structure: pages in `src/pages/`, domain components in
  `src/components/<domain>/`, pure utilities in `src/lib/`.

### Typography & Design (Neutral Elegance)

- Primary font **Lexend** (Google Fonts, `wght 100..900`) for all UI text — headings, body,
  buttons, inputs, selects, modals, toasts, tables, sidebar, and the login page.
  **JetBrains Mono** is used only for tree lines (`├──`, `└──`, `│`).
- The **Neutral Elegance** aesthetic must be preserved — warm neutral tones with a muted
  sage/emerald accent, **no** neon gradients or flashy colors.
- **Light Mode and Dark Mode support is mandatory.** Every new element must be tested in
  both themes using the theme tokens in `index.css` (never hardcode a single mode):

  | Token | Light Mode | Dark Mode |
  |---|---|---|
  | Background | `#FAF9F7` | `#111110` |
  | Card | `#FFFFFF` | `#191917` |
  | Border | `#E5E2DC` | `#2A2926` |
  | Text | `#1C1B18` | `#F2F0EB` |
  | Accent | `#1F3A34 → #2E564B` | `#2A5448 → #1D2926` |

- Icons use `lucide-react`; charts use Recharts. Toasts/notifications use the existing
  `ui/` components, not `alert()`.

### Backend

- **Node.js (Fastify 5)** with ESM (`"type": "module"`), entry point `backend/src/server.js`.
- **Prepared statements are mandatory** for every MySQL query — use `?` placeholders with
  `pool.query` / `pool.execute`. Never interpolate values directly into a SQL string.
  `LIKE` wildcards are escaped and `ORDER BY` comes from a fixed whitelist.
- **Anti path traversal validation is mandatory** on every file/folder operation (create,
  rename, move, upload, download, delete): pass through `sanitizeName()` and make sure the
  absolute path stays inside `STORAGE_ROOT`. Do not weaken or bypass this check.
- Every endpoint except `GET /api/health` and `POST /api/auth/login` must be authenticated;
  admin endpoints use the `requireAdmin` hook, and data endpoints must filter rows according
  to the user's company scope (`getRequestScope` / `assertCompanyAccess`) — never add a new
  endpoint without access checks.
- Error/validation messages follow the Indonesian wording already used by existing
  endpoints (the application UI is in Indonesian).
- Avoid adding new dependencies without a strong reason — explain it in the PR description.

### Database

- Schema changes **must be additive and idempotent**: `CREATE TABLE IF NOT EXISTS`, and
  `ADD COLUMN` / `ADD INDEX` only when missing. **Never** use `DROP TABLE` or `TRUNCATE` in
  migrations.
- **Never modify or delete the persistent WhatsApp chat history tables** —
  `whatsapp_chats` and `whatsapp_messages`. That data must survive migrations, restarts,
  and the seeder; RAM is only used for interactive bot sessions.

### Python Microservice

- FastAPI, listening on `127.0.0.1` only, and every request must include the
  `X-Service-Key` header.
- Use `safe_resolve` (ensuring the path is inside `STORAGE_ROOT`) every time you access a
  file.

### Writing Style

- UTF-8, 2 spaces for JS/JSX/CSS/JSON and 4 spaces for Python (follow the surrounding
  files), end files with a newline.
- Never include personal data, real phone numbers, or credentials in code or comments.

---

## Git Workflow & Pull Requests

### 1. Fork & clone

1. Open <https://github.com/alifibn/WArsip> and click **Fork**.
2. Clone your fork and add the upstream remote:

```bash
git clone https://github.com/<your-username>/WArsip.git
cd WArsip
git remote add upstream https://github.com/alifibn/WArsip.git
git fetch upstream
```

### 2. Create a branch from `main`

```bash
git checkout main
git pull upstream main
git checkout -b feat/your-feature
```

Use tidy branch names:

| Prefix | Purpose | Example |
|---|---|---|
| `feat/your-feature` | New feature | `feat/category-export-zip` |
| `fix/your-bug` | Bug fix | `fix/pdf-preview-dark-mode` |
| `docs/your-doc` | Documentation | `docs/deployment-guide` |

### 3. Commit using Conventional Commits

Format: `type(scope): short summary` — the scope is optional and the description should be
consistent with the repository's history.

```bash
feat(archive): add export category to ZIP button
fix(whatsapp): fix number normalization for LID JIDs
docs: complete the contributing guide and code of conduct
refactor(frontend): extract tree logic into lib/treeOps
```

`type` values in use: `feat`, `fix`, `docs`, `refactor`, `style`, `chore`, `test`.

### 4. Make sure everything is clean before opening a PR

- Run `npm run dev` in `backend/` and `frontend/` — there must be **no errors** in the
  browser console or the terminal.
- Run the relevant verification scripts (`npm run verify:*`) when touching the backend or
  the WhatsApp bot.
- Test the UI in **Light Mode** and **Dark Mode**.
- When you change public behavior, update the related parts of `README.md`.

### 5. Submit the Pull Request

1. Push your branch to your fork: `git push origin feat/your-feature`.
2. Open a Pull Request against the `main` branch of `alifibn/WArsip` — the PR template is
   filled in automatically; complete every checklist item.
3. Link the related issue (e.g. `Closes #12`).
4. Wait for review; if changes are requested, add new commits to the same branch.

> PRs that do not pass the testing checklist or the security checklist will not be merged.

---

## Mandatory Security Rules Before Committing

> **Attention:** this repository is public. Violating the security rules may lead to your
> contribution being rejected and your collaboration access being revoked.

**You MUST NOT commit:**

- `.env` files of any kind (`.env`, `.env.local`, `.env.production`, `.env.*.local`) — only
  `.env.example` with placeholders may be committed.
- WhatsApp authentication sessions: `auth_info*`, `.wwebjs_auth*`, `.wwebjs_cache/`,
  `.sessions/`.
- The `storage/` and `uploads/` folders (physical archives, thumbnails, `.inbox/`),
  `node_modules/`, `.venv/`, or `dist/`.
- Any credentials: passwords, hashes, tokens, `JWT_SECRET`, service keys, database
  credentials, or local import manifests (`bulk-import-manifest*.json`).
- Personal data: real phone numbers, production server IPs/addresses, personal
  email/addresses, archive contents, or real WhatsApp conversations.

**You MUST:**

- Always use **dummy numbers** — for example `08123456789` — for examples, placeholders,
  documentation, and test data.
- Review the files that are about to be committed before pushing:

```bash
git status
git diff --cached --name-only
```

- If you accidentally commit a secret: **do not** push — undo the local commit
  (`git reset HEAD~1`), rotate the affected credentials, and make a clean commit. If it has
  already been pushed, report it to the maintainer immediately so the history can be
  cleaned.

---

## Questions?

- Open an issue in the GitHub repository.
- Also read [`README.md`](README.md) for the architecture & feature documentation, and
  [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) for the community behavior standards.

Thank you for helping make WArsip better!
