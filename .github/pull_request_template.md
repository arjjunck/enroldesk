## What

<!-- What does this PR change, in one or two sentences? -->

## Why

<!-- Why is this change needed? Link the milestone / spec / issue. -->

## How it was tested

<!-- Commands run and their result. e.g. `cd api && npm run format && npm run lint && npm test` -->
- [ ] `api`: `npm run format && npm run lint && npm test` pass
- [ ] `web`: `npm run lint && npm run build` pass
- [ ] Migrations (if any) read before running; `migration:run` on a fresh DB works

## Screenshots

<!-- For UI changes. Delete if not applicable. -->

## Reviewer checklist

<!-- See docs/review-checklist.md once it exists (Milestone 2.5). -->
- [ ] No secrets committed; `.env.example` updated if config changed
- [ ] Validation / error handling considered
- [ ] No N+1 queries introduced
- [ ] Tests cover the change
