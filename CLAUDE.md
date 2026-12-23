# CLAUDE.md

Edico — AI-assisted LaTeX editor for scientific papers. FastAPI + LangGraph backend (`src/`), TanStack Start + React 19 frontend (`frontend/`), PostgreSQL via Prisma schema + SQLAlchemy runtime.

## Commands

Backend (repo root, Python 3.11+; `.venv` is the local virtualenv):

```bash
pip install -r requirements-dev.txt        # runtime + ruff/pytest (runtime-only: requirements.txt)
python -m uvicorn src.main:app --host 127.0.0.1 --port 8000 --reload
pytest tests/ -q                           # full suite (~770 tests, no DB/LLM needed; never reads .env)
pytest tests/test_services/test_cors_config.py -q   # single file
ruff check src tests && ruff format --check src tests
make check                                 # lint + format-check + tests
```

Frontend (`cd frontend`, Node 22, npm — `package-lock.json` is the only lockfile):

```bash
npm install
npm run dev        # Vite dev server, proxies /api/v1 → http://127.0.0.1:8000 (override: VITE_DEV_API_PROXY)
npm test           # vitest run
npm run build
npm run lint       # eslint (prettier enforced as a lint rule)
npm run format     # prettier --write .
npm run typecheck  # tsc --noEmit — must stay at 0 errors (CI enforces it)
```

Database (repo root): `npm install && npm run db:generate && npm run db:migrate`. Diagrams: `python scripts/build_diagrams.py [name]` regenerates every SVG in `docs/assets/` (always the light newsprint palette); the README masthead comes from `python scripts/build_banner.py` (needs `pip install fonttools uharfbuzz`; downloads Fraunces into `.cache/fonts/`).

## Architecture map

- `src/main.py` — FastAPI app, routers mounted under `/api/v1`; `/health` (liveness) and `/ready` (DB + TeX, `src/api/health_routes.py`) at the root. CORS in `src/cors_config.py`; settings in `src/config.py` (pydantic-settings, reads `.env`; `validate_production_settings` refuses a weak `AUTH_SECRET_KEY` in production). Middleware: `src/security_headers.py`, `src/request_context.py` (X-Request-ID); logging in `src/logging_config.py` (JSON lines outside development).
- `src/api/` — routes (chat/compile/citations in `routes.py`, plus auth, papers, admin, billing, defense, share, templates).
- `src/services/` — business logic: `chat_stream.py` (SSE editor path; shared SSE helpers in `sse.py`), `intent_router.py`, `llm_json.py` (the one place LLM replies are parsed as JSON, json-repair fallback), `guardrails/` (L1 prompt, L2 output checks), `logic_audit/`, `defense_*`, `latex_compile.py` (TeX Live + SyncTeX, sandboxed subprocess env), `citations/` (arXiv/CrossRef/S2/OpenAlex + L4 relevance; `title_match.py` uses rapidfuzz), `parser/latex.py` (bibtexparser v2 + cite-key matcher), `quota_policy.py` (every LLM path is metered), `peer_review/`, `preflight/` (deterministic submission-readiness checks, no LLM — `POST /api/v1/preflight/run`, `src/api/preflight_routes.py`; a new rule id must be added to `catalogue.py`, `frontend/src/lib/api/preflight-api.ts` and both locales of `preflight-i18n.ts` — `test_catalogue_parity.py` enforces the first two), `citations/formatter.py` (IEEE/APA/Vancouver reference lists, `POST /api/v1/citations/format`), `citations/lookup.py` (DOI/arXiv → BibTeX, `POST /api/v1/citations/lookup`; only CrossRef/DataCite/arXiv hosts), `research/` (Tools → Research: related work + overlap, topic landscape, reference health; `reference_gate.py` is the Export dialog's check that every cited key exists in a registry and is not retracted; `POST /api/v1/research/*` in `src/api/research_routes.py`; OpenAlex only, cached 6h, no LLM — without `OPENALEX_API_KEY` the server shares a ~100-request/day free budget per IP, so tests never hit the network: they stub `service.query_works`), `document_import/` (DOCX/PDF → LaTeX), `ai_disclosure.py`, `template_builtins.py` (Springer/Elsevier seeds).
- Paper access: `src/services/paper_access.py` is the one place that answers "may this user do this to this paper" (owner = `Paper.user_id`; editor / commenter / viewer = `PaperCollaborator` rows). New routes with a paper or session id must use `require_paper` / `assert_paper_session_access(..., minimum=...)`, never `get_paper` (owner-only, kept for owner actions). It also binds the acting user per request: usage and LLM quota are charged to the caller, and a role below editor cannot write paper content through the session store (`SessionStoreProxy`). Invites and roles: `collaboration_service.py`, `collaboration_routes.py`; design in `docs/superpowers/specs/2026-11-29-realtime-collaboration-design.md` (Phases A–C done). Live editing: `src/services/collab_room.py` is a `pycrdt` room speaking the y-websocket protocol on `WS /api/v1/ws/collab/{paper_id}` (subprotocols `["edico-collab", "bearer.<jwt>"]`); it drops updates from roles below editor, saves `PaperYDoc` and writes the text back into `metadata.files` + `raw_latex` (2 s debounce and when the last person leaves). While a room is open, a PATCH carrying content gets 409 `paper_live`. Client: `frontend/src/features/editor/state/useCollabSync.ts` (also carets in awareness, IME composition, `subscribeText` that pending AI edits rebase on via `lib/collab/rebase-edits.ts`). Comments: `comment_service.py` + `comment_routes.py` (`/papers/{id}/comments`, table `paper_comments`, anchors are client-made Yjs relative positions); a change sends room message type 100 so clients refetch.
- `src/agents/graph.py` — LangGraph graph for the sync `POST /chat` path. Prompts live in `src/prompts/prompts.default.yaml`.
- `src/db/` — SQLAlchemy models mirroring `prisma/schema.prisma` (Prisma owns migrations).
- `frontend/src/routes/` — file-based routes; `frontend/src/routeTree.gen.ts` is generated, never edit it. Editor lives in `frontend/src/features/editor/` (`EditorWorkspace.tsx` + `state/` hooks). API clients in `frontend/src/lib/api/`.
- Docs: `ARCHITECTURE.md` (Vietnamese, diagrams in `docs/assets/`), `EVALUATION.md`, `docs/`.

Core invariant: AI output never applies itself — every edit goes through the Integrity Monitor and a diff the user Accepts/Rejects. Deterministic client-built edits (formatted bibliography, empty section skeleton) use the same gate via `useEditorChat.proposeLocalEdits`.

## Conventions

- Python: ruff (line length 120, rules in `ruff.toml`), formatted with `ruff format`; CI fails on lint or format drift.
- Frontend: Prettier (`frontend/.prettierrc`, width 100) + ESLint; CI runs `npm run lint -- --max-warnings 0`.
- Effects that must call a fresh callback without re-running use `useLatestRef` (`frontend/src/lib/use-latest-ref.ts`); don't silence `exhaustive-deps`.
- `.tsx` component files export only components (Fast Refresh); contexts/hooks live in sibling `.ts` files (e.g. `locale-context.ts`).
- `frontend/vite.config.ts` uses `@lovable.dev/vite-tanstack-config`, which already registers TanStack Start, React, Tailwind and path aliases — do not add those plugins again.
- UI copy is bilingual (EN/VI) via `frontend/src/lib/*-i18n.ts`; update both locales. ESLint (`no-restricted-syntax` in `eslint.config.js`) fails on one-language text or labels in `.tsx`; it cannot see strings built in `.ts` files. Labels shared by many pages are in `controls-i18n.ts`; chat progress labels from the backend are in `src/services/stream_i18n.py`.
- Docs are Vietnamese with English technical terms. Commits follow Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).
- Never commit `.env` (copy from `.env.example`).

## Known state

- Vite builds without type-checking, so run `npm run typecheck` yourself; CI fails on any type error.
- pdf.js is v6: `AnnotationLayer` takes `linkService` in its constructor (render() ignores it) and `page.render()` needs `canvas`; free a document with `pdf.loadingTask.destroy()`. pdf.js 6 has no eval/`new Function` path (the `isEvalSupported` option is gone); PDF links are limited to http(s)/mailto (`frontend/src/lib/pdf-safe-url.ts`).
- CodeQL `py/polynomial-redos` gates PRs: regexes over user text must not let two quantifiers claim the same characters (bound them, or use a lookahead as `CITE_RE` does); add a hostile-input timing test.
- One vitest test is timing-sensitive and can fail once under heavy CPU load; re-run before investigating.
- DB URLs are rewritten to `postgresql+psycopg2://` (`sqlalchemy_database_url`): SQLAlchemy 2.1 defaults bare `postgresql://` to psycopg 3, which isn't installed.
- WebSocket tests must enter the client (`with TestClient(app) as client`): otherwise every `websocket_connect` gets its own event loop, and a message relayed between two sockets can fail to wake the receiver (the test hangs). `pytest.ini` stops a test stuck for 300 s and prints every thread's stack.
- `tests/conftest.py` disables `.env` loading for the whole suite — tests must never reach the real database or LLM keys.
- TeX runs with an allowlisted env, `shell_escape=f`, `openin_any=p`/`openout_any=p` (TeX Live; MiKTeX ignores the kpathsea vars). latexmk always gets `-norc` (rc files are Perl), and compile assets named like tool configuration (`latexmkrc`, `*.cnf`, `biber.conf`) or starting with `.` are dropped (`_safe_asset_path`); `/compile` stays anonymous for public share links. `main_file` must match `[A-Za-z0-9._/-]+` and end in `.tex`/`.latex`. Rerun detection reads the TeX `.log` (batchmode keeps warnings out of stdout).
- Metadata visibility has one rule for `/papers/{id}` and `/sessions/{id}` (`paper_routes.visible_metadata`, `PROTECTED_KEYS`): only the owner renames or sees the share token, each person sees only their own chats; the public `GET /share/{token}` returns only `files`, `mainFile`, `compiler`, `assets`. Profile saves merge into `profile_settings` (admin `llm_limits` and `is_god_admin` live there). Editor-wide shortcuts ignore other text fields and dialogs (`lib/editable-target.ts`).
- Auth hardening: access tokens carry `pv` (`credential_fingerprint` of the password hash) and every token-to-user lookup goes through `auth_service.user_for_token`, so a password change ends older sessions (tokens without `pv` are refused). Sign-in/sign-up routes have per-IP and per-address limits (`services/auth_limits.py`, reset per test in `tests/conftest.py`); the sign-up code attempt is counted in a conditional UPDATE and committed before the 400. Google sign-in: the tab stores a nonce (`edico-oauth-nonce` in sessionStorage) that rides in `state` and comes back in the URL fragment with the token; errors come back as `error_code` only. "Remember me" off = a session cookie marker (`edico_session_alive`) plus `edico-session-ephemeral` in localStorage.
- Request `llm_model` is a `ClientModel` (`services/model_allowlist.py`): unknown models fall back to the provider default. Stored provider keys use `SECRETS_ENCRYPTION_KEY` when set (legacy JWT-derived key still decrypts). Per-user limits on citation verify/lookup (`services/rate_window.py`). Frontend pages get anti-framing headers in `frontend/src/server.ts`; production builds also send `script-src 'self' 'nonce-…'` with a fresh nonce per request (AsyncLocalStorage in `server.ts`, read by `getRouter` through `lib/csp-nonce.ts` as `ssr.nonce`, so the router stamps it on every script it writes). Any new inline `<script>` must take `useRouter().options.ssr?.nonce`. Dev builds skip script-src (Vite injects un-nonced scripts).
- Document history: `paper_snapshots` (`snapshot_service.py`, `snapshot_routes.py`, `/papers/{id}/snapshots`). `checkpoint_before_change` runs in both content write paths (`apply_paper_update`, collab `_write_back`) and keeps the pre-change text when no version is newer than `AUTO_INTERVAL`; it must never block a save. Restore is client-side: whole-file pending edits through the usual gate (`EditorWorkspace.handleRestoreVersion`), after saving the current text as a version. Line diff for Compare: `frontend/src/lib/line-diff.ts`. Marked-up copy for revisions: `GET /papers/{id}/snapshots/{sid}/changes?format=pdf|tex` (`services/changes_export.py`) flattens both sides, runs TeX Live's `latexdiff` (Debian package in the Dockerfile and `latex.yml`; 503 `latexdiff_unavailable` without it), and compiles the result with the paper's current `.bib`, styles and figures. Errors are codes the panel maps to text (`historyCopy.markedErrors`).
- Comment mentions: the composer sends `mentions` (user ids); `mention_service.mentioned_members` keeps only active paper members other than the author, and e-mails go out as a FastAPI background task after the response (60/hour per author, profile setting `mention_emails`). Mentions are not stored: the panel highlights `@Name` for current member names (`lib/mentions.ts`).
- Editor completion: `frontend/src/lib/latex-completion.ts` (pure: context at the caret, ranked items, resulting text) + `components/editor/use-latex-completion.ts` (state, keys). `getCompletionSource` is only called when something can be completed, and each project file is re-indexed only when its text changed. Commands, environments and the package each needs live in `lib/latex-commands.ts`, shared with the compile hints.
- Project search: `lib/project-search.ts` + `state/useProjectSearch.ts` (Ctrl/Cmd+F). Replacements are `document` pending edits, one per file. The panel is mounted twice (desktop and mobile layouts), so focus goes to the visible input.
- Compile problems: `lib/compile-problems.ts` parses the last TeX run in the log, `compile-problems-i18n.ts` explains each code in both locales. The backend runs TeX with `-file-line-error` and `max_print_line=1000` and returns the `.log` on success too. `_compile_latex_impl` removes the workspace's previous PDF before compiling (its presence means success) and puts it back when the compile fails.
- `switchActiveFile` saves the file being left when it has unsaved text: autosave only follows the open file.
- Word export: `src/services/docx_export.py` walks the LaTeX with pylatexenc (`LatexWalker`, tolerant parsing, extra `MacroSpec`s for `caption`/`href`/cite variants) and writes python-docx; `GET /papers/{id}/export/docx?style=` (viewer+, 10/min per user, 60 s timeout) returns warnings in `X-Export-Warnings` (URL-encoded JSON, exposed through CORS). It converts the last saved version, not unsaved edits.
- Shared papers: a content save sends `expected_version` (409 when a collaborator saved first); only 401 logs the client out, 403 means the role does not allow the action. Live share sync (`WS /ws/share/{token}`) is owner-only: the client sends subprotocols `["edico-share", "bearer.<jwt>"]`; anonymous viewers get the `GET /share/{token}` snapshot.
- Billing: the payment-less QR checkout only runs when `BILLING_DEMO_CHECKOUT` is on (unset: on only for `APP_ENV` development or test); `/billing/upgrade` is god-admin only.
- Prisma migrations were verified locally against Postgres 16 (`migrate deploy` + `migrate diff --exit-code` with a shadow DB); CI repeats that check.

## Tooling

- **CI/CD** (`.github/workflows/`, no deployment): `ci.yml` (ruff, pytest on Python 3.11 + 3.12 with coverage, frontend lint/format/typecheck/test/build, Prisma migrations on Postgres 16), `security.yml` (CodeQL, pip-audit, npm audit, gitleaks, dependency review, license gate — no GPL/AGPL in shipped deps), `docker.yml` (build + smoke-test both images, nothing pushed), `latex.yml` (full suite on TeX Live), `release.yml` (tag `vX.Y.Z` → GitHub Release). Dependabot in `.github/dependabot.yml`.
- **Local gate**: `pre-commit install` once (hooks: ruff, Prettier + ESLint on staged frontend files, gitleaks on staged changes — needs the `gitleaks` binary, hygiene checks); `make ci` runs the backend + frontend checks CI runs. Tool versions are pinned in `requirements-dev.txt`. `.gitleaks.toml` keeps the default ruleset and allowlists one literal: the shared fake JWT key the test suite monkeypatches (`generic-api-key` flags it on entropy, so any PR adding another test that uses it would fail the scan).
- **Third-party licenses**: `THIRD_PARTY_NOTICES.md` + full texts in `LICENSES/` (verbatim, excluded from pre-commit); after dependency changes regenerate its tables with `python scripts/generate_third_party_notices.py` (pip-licenses + license-checker-rseidelsohn JSON; steps in the script docstring).
- **CodeGraph**: index lives in `.codegraph/` (local, git-ignored). After cloning run `codegraph init`; after large changes `codegraph sync`. Prefer `codegraph explore "<symbols or question>"` over grep for understanding code.
- **Skills** (installed with `npx autoskills -a claude-code`, pinned in `skills-lock.json`): backend/data skills in `.claude/skills/` (FastAPI, Pydantic, SQLAlchemy, Prisma, Python testing, Bash, frontend-design, accessibility, SEO) and frontend-scoped skills in `frontend/.claude/skills/` (React, composition patterns, TanStack Start, Vite, Vitest, Tailwind, shadcn, TypeScript). Re-run autoskills in the same folder to update; `.agents/` copies are git-ignored.
