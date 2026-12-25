# Wiki Schema

## Domain

A personal knowledge base for research, projects, decisions, reusable workflows, and long-term learning.

## Document language

- All new or modified Markdown is written in English.
- Page titles must have clear English meaning; project names, tool names, and proper nouns may stay as-is.
- Paths, commands, code identifiers, URLs, file names, and frontmatter field names are factual identifiers and are not translated.

## Directories and input sources

- `raw/inbox/`: quick notes and pending ingest staging; moved into a formal subdirectory after compilation.
- `raw/articles|papers|transcripts|notes|git|lark|mail|meeting|assets/`
- Source types: blog, pdf, chat-export, git, lark, mail, meeting, inbox, and article/paper/transcript/note/file.

## Conventions

- File names use lowercase kebab-case.
- Every synthesis page starts with YAML frontmatter.
- Internal links use Obsidian-style `[[wikilink]]`.
- When adding or updating a page, include at least two meaningful outbound links where possible.
- Every synthesis page must be added to `index.md`.
- Append to `log.md` on every ingest, query archive, lint, archive, and schema change (format: `## [YYYY-MM-DD] action | topic`).
- `raw/` is immutable after capture, except `inbox/`; explanatory corrections happen in synthesis pages.
- Lark, mail, and meeting sources are summarized by default; Git is summarized per project, not dumped wholesale.
- When synthesizing multiple sources, mark specific claims with a source tag, e.g. `^[raw/articles/source-name.md]`.

## Review cadence

- Weekly review: conflicts, open questions, frequently mentioned concepts without a page; run lint.
- Monthly review: update work-map synthesis pages and coverage pages.

## Frontmatter

```yaml
---
title: Page title
created: YYYY-MM-DD
updated: YYYY-MM-DD
type: entity | concept | comparison | query | synthesis
tags: []
sources: []
confidence: high | medium | low
contested: false
contradictions: []
---
```

## Tag taxonomy

Start small and extend cautiously:

- knowledge-management
- ai
- engineering
- finance
- research
- writing
- workflow
- decision
- project
- person
- organization
- tool
- source
- blog
- pdf
- chat-export
- git
- lark
- mail
- meeting

A new tag must be added here before use.

## Page thresholds

- Create a page when a concept or entity is central to a source, appears across multiple sources, or is likely to be reused.
- For incidental mentions or incremental facts, prefer updating an existing page.
- Do not create pages for trivia, one-off context, or out-of-domain material.
- Split a page when it exceeds roughly 200 lines and mixes different topics.
- When a page is superseded, archive it to `_archive/`; do not silently delete it.

## Update strategy

- For fast-moving topics, prefer newer first-hand sources; keep both old and new sources when a conflict matters.
- Mark unresolved conflicts with `contested: true` and `contradictions`.
- Do not overwrite an old conclusion without preserving the reason.
- Do not batch-update more than 10 existing pages without first stating the expected change set.
