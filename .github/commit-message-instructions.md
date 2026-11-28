# Commit Message Generation Instructions

Generate conventional commit messages following the Conventional Commits specification (v1.0.0).

## Format

```
type(scope): description

[optional body]

[optional footer]
```

## Type Selection Logic

Follow this priority order to select the MOST specific type:

1. **ci** — GitHub Actions, CI pipelines, workflows, build validation, release automation
2. **build** — Build tooling, bundlers, package config, Dockerfile, dependency/build system changes
3. **test** — Adding or changing tests only; no other code changes
4. **docs** — Documentation, README, comments, JSDoc only; no source code changes
5. **feat** — User-visible new functionality or behavior
6. **fix** — Bug fixes that resolve observed issues
7. **refactor** — Code structure improvements with NO behavior change
8. **perf** — Performance improvements
9. **style** — Formatting, whitespace, semicolons (no logic change)
10. **chore** — Maintenance tasks not covered above
11. **revert** — Reverting a previous commit

**Golden Rule:** Choose the FIRST matching type from the priority list above. Never use `refactor` for CI, build, test, docs, or dependency updates.

## Scope Guidelines

- **Format:** Lowercase, no spaces, 1–3 words max
- **Common scopes in this project:**
  - `ui`, `api`, `auth`, `store`, `router`, `drawer`, `dialog`
  - Component names: `UserSettings`, `ResizableDrawer`
  - Module names: `socket`, `player`, `room`
- **When to include scope:** Always include unless the change affects the entire project

## Description

- **Imperative mood:** Use "add", "fix", "update", NOT "added", "fixed", "updated"
- **Not a sentence:** No period at the end
- **Concise:** 50 characters max
- **Specific:** Explain WHAT changed, not WHY (save that for the body)

### Good Examples

- `feat(api): add user registration endpoint`
- `fix(auth): correct token expiration check`
- `docs: update installation steps`
- `refactor(store): simplify room state management`

### Bad Examples

- `feature added for user registration` ❌
- `Fixed bugs` ❌
- `chore(misc): make updates` ❌

## Body (Optional)

- Explain the REASON for the change
- Describe the PROBLEM being solved
- Note any BREAKING CHANGES
- List RELATED ISSUES (e.g., `Fixes #123, Relates to #456`)
- Wrap at ~72 characters

## Footer (Optional)

- `BREAKING CHANGE: description` — Signals backward-incompatible changes
- `Fixes #123` — Links to issue tracker
- `Co-authored-by: Name <email>` — Credit collaborators

## Deep Type Selection Examples

| Change                                 | Type       | Reason                                          |
| -------------------------------------- | ---------- | ----------------------------------------------- |
| Update `.github/workflows/release.yml` | `ci`       | CI/workflow file                                |
| Upgrade Vite version, adjust config    | `build`    | Build tooling change (priority 2)               |
| Add test for login flow                | `test`     | Test-only change (priority 3)                   |
| Update README with setup steps         | `docs`     | Documentation-only (priority 4)                 |
| Add new dialog component               | `feat`     | User-visible feature (priority 5)               |
| Fix drawer resize bug                  | `fix`      | Bug fix (priority 6)                            |
| Extract color picker handler           | `refactor` | Code structure, no behavior change (priority 7) |
| Cache API responses for speed          | `perf`     | Performance improvement                         |
| Remove trailing spaces                 | `style`    | Whitespace only                                 |
| Update dependencies                    | `build`    | Dependency/build system (priority 2)            |

## Validation Checklist

- ✓ Type is from the allowed list and correctly prioritized
- ✓ Description starts with lowercase verb (imperative)
- ✓ Description has no period
- ✓ Scope is lowercase and short (if included)
- ✓ Total first line under 72 characters
- ✓ Behavior preserved for refactors
- ✓ No debug/test code in production commits
