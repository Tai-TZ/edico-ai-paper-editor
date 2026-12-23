# Deep research (`/research`) Implementation Plan

**Goal:** A cited report on a topic, and a Related Work draft offered as pending edits.

**Architecture:** `research/deep.py` plans sub-questions and reuses the search, answer filter and streaming
of `research/ask.py`. `research/draft.py` turns the cited sources into BibTeX plus LaTeX for one JSON route.
The client places the text and queues it behind the existing Accept/Reject gate.

**Spec:** `docs/superpowers/specs/2026-12-23-deep-research-design.md`

## Global Constraints

- 5 searches, 15 papers, 180 s, 5 runs per person per hour, 10 drafts per hour, 40 s Crossref budget.
- No new dependency or service. UI copy in EN and VI, no em dash. Bounded regex quantifiers.

## Review Focus

- Stop pressed while a search or a silent model is pending: the pending call is cancelled at once.
- A draft that cites nothing usable: an explained error, no edit.
- Two works that would get the same cite key: distinct keys.
- Text with `%`, `&`, `\`, `{` from the model: escaped, so the paper still compiles.
- The file changed between report and draft: the position is computed from the current text.

## Tasks

- [x] **1. Shared pieces in `ask.py`**: `find_sources(..., limit, registry_budget)`, `search_library(..., limit)`,
      `write_from_sources(...)` (streams `AskText`, ends with `Written`), `until_stopped(awaitable, stopped)`.
      Tests: `tests/test_services/test_ask.py` stays green.
- [x] **2. `deep.py`**: `plan_topic(topic, manuscript, history) -> ResearchPlan`, `research_topic(...)` with the
      signature of `answer_question`; task `research` in schemas, slash command, router types, stream, i18n,
      disclosure. Tests: `tests/test_services/test_deep_research.py`.
- [x] **3. `draft.py` + `POST /research/draft`**: `to_latex(text, keys, command)`, `write_draft(...)`.
      Tests: `tests/test_services/test_research_draft.py`, `tests/test_api/test_research_draft_api.py`.
- [x] **4. Frontend**: `lib/related-work-insert.ts` (placement, unit tested), `lib/api/research-draft-api.ts`,
      `state/useAskActions.ts` (`draftRelatedWork`), the button in `chat-sources.tsx`, `/research` command copy.
- [x] **5. Checks**: full test suites, lint, typecheck, build, browser run with a scripted model, docs, PR.
