---
name: github-issue-workflow
description: Flow for working on a GitHub issue and for pull requests in this repo. Use as soon as work on an issue is requested ("arbeite an #123", "fix #123", "implement issue 123") or a pull request is to be created, described, labeled or linked to an issue. Covers taking over the issue, creating the worktree, branch names, checks before pushing, the PR template, labels, assignee, `Closes #` linking and removing the worktree.
---

# Working on GitHub Issues and Pull Requests

## Working on GitHub Issues

When work on an issue is requested (e.g. "arbeite an #123", "fix #123"), this flow applies
by default — without asking back, unless something else is explicitly requested:

1. **Read and take over the issue:** `gh issue view <nr> --comments` — comments are part of
   the requirement. Then `gh issue edit <nr> --add-assignee r00tat`, so the issue tracker
   shows that someone is working on it.
2. **Create a worktree** instead of working in the main directory. Branch by
   Conventional Commit type and issue number, worktree directory with `-` instead of `/`:

   ```bash
   npm run worktree -- fix/123-short-description
   cd .worktrees/fix-123-short-description
   ```

   The script creates the branch from `origin/main`, copies `.env.local`, the
   HTTPS certificates and the other local files and runs
   `npm install --ignore-scripts` (see CLAUDE.md, "Git Worktrees").
3. **Implement and commit** in the worktree (Conventional Commits in English, see CLAUDE.md).
4. **Before pushing** run the checks one by one (`npm run typecheck`, `npx eslint`,
   `npx vitest run`, `npx next build`).
5. **Create the PR** following the template below, including `Closes #123`, the matching label and
   `--assignee r00tat`.
6. **Remove the worktree** once the PR is up:

   ```bash
   cd /Users/paul/Documents/Feuerwehr/hydranten-map
   git worktree remove .worktrees/fix-123-short-description
   ```

On step 6:

- **Leave the worktree first.** `git worktree remove` fails while the
  current working directory is inside it.
- **Only remove it when everything is pushed.** Check `git status` and
  `git log origin/<branch>..HEAD` first — unpushed commits are only reachable through the
  reflog after removal. Never use `--force` to get past a dirty worktree; ask in that case.
- **The local branch stays** and is therefore not lost. If CI failures or review comments
  come in later, simply create the worktree for the same branch again:
  `git worktree add .worktrees/fix-123-short-description fix/123-short-description`
  (without `-b`).
- After the merge, `/clean_gone` cleans up the orphaned branches and worktrees.

## Pull Requests

**Before creating a PR** `npm run check` must pass (no errors, no warnings).

**Language:** commit messages are always in English. The PR title follows the Conventional
Commit format and is **in English** (it becomes the commit message on `main` when
squash-merging); the **description is in German**.

**Labels:** every PR automatically gets the matching label, based on the commit type:

- `feat:` → `feature`
- `fix:` → `bug`
- `docs:` → `documentation`
- `chore(deps):` / Dependabot → `dependencies`
- Other improvements → `enhancement`

**Assignee:** every PR gets `r00tat` as assignee (`gh pr create --assignee
r00tat`) — GitHub does not add the author by itself. For a PR on an issue, the issue
itself is assigned too (`gh issue edit <nr> --add-assignee r00tat`).

**Issue linking:** if the PR works on a GitHub issue, the PR description must contain
`Closes #<issue>` — GitHub then closes the issue automatically on merge. Note:

- The keyword belongs in the **PR description** (body), not the title; GitHub ignores it
  in the title.
- For several issues repeat the keyword per issue:
  `Closes #123, closes #124` — `Closes #123, #124` only closes the first.
- If the PR concerns an issue that should **not** be closed (partial work), reference it
  without a keyword instead: `Teil von #123`.

**PR description** (German, Markdown):

```markdown
## Zusammenfassung

<Kurze Beschreibung aller Änderungen im Branch gegenüber main>

## Änderungen

- <Auflistung der wesentlichen Änderungen>

## Test plan

- [ ] <Testschritte>

Closes #<issue>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

Example (see PR #462): the summary describes the feature, the changes list all essential
points, the test plan has concrete steps.
