---
name: feature-screenshots
description: "Use when adding or changing a user-facing feature in this plugin, or before cutting a release/registry update: capture updated store screenshots in English and Spanish and update listing metadata."
---

# Feature screenshots

Every user-facing feature or visible UI change must ship with store screenshots showing it in **English and Spanish**. This applies to new controls, filters, search operators, sorting, rescue actions, panels, layout changes, and visible copy changes.

## Rules

- `paseo-plugin.json` `media` is the **English default**; `translations.es.media` is the **Spanish** set. Both lists must contain the same scenes in the same order.
- The first `media` image is the card thumbnail. Keep `overview` first unless the new feature is the main selling point.
- Use the synthetic fixture only: fictional authors, synthetic commits, no private data, no host paths, no usernames.
- Playwright is development tooling only; never move it to runtime `dependencies`, and never add a browser download to install/build scripts.
- Never edit PNGs by hand; regenerate them with `npm run screenshots`.
- Never capture against the user's real daemon, `~/.paseo`, or real repositories. The script starts and cleans up its own isolated daemon, home, fixture, and browser.
- Do not claim screenshots are updated until you have inspected both the English and Spanish PNGs.

## Workflow

1. **Identify the feature and scene.**
   - Decide whether an existing scene shows the feature or whether to add a new scene name (e.g. `branches`, `compact`).
   - New scene names need assets for every supported screenshot language (`en` and `es` today).

2. **Extend the deterministic fixture.**
   - `scripts/screenshots/fixture.mjs`: add branches, commits, paths, merges, tags, reflog operations, dangling commits, or working-tree changes needed to make the feature visible.
   - Add both `en` and `es` message/copy strings (and `SCREENSHOT_COPY` keys if the feature needs interaction).
   - Keep dates relative to run time and authors fictional.

3. **Add the capture interaction.**
   - `scripts/screenshots/capture.mjs`: drive the real app through accessible labels in both locales, wait for the feature state, and call `saveScreenshot(page, "<scene>", language, context)`.
   - Keep both language runs on the same scene list; update `SCENES` when adding a scene.
   - Wait on visible text/roles, not fixed sleeps alone, and move the pointer away before capturing.

4. **Run the capture pipeline.**
   - One-time per machine: `npx playwright install chromium`.
   - Then:
     ```bash
     npm run screenshots
     ```
   - Requires Linux user namespaces (`unshare -rm`) and a Paseo CLI that can run `daemon run` (the script detects the mounted wrapper of a running AppImage; set `PASEO_CLI` to override).
   - Use `KEEP_SCREENSHOT_TMP=1 npm run screenshots` to keep temporary files/logs while debugging.
   - The script validates that captured text has no temp/home paths or system username, and that `paseo-plugin.json` lists every generated scene in both `media` and `translations.es.media`.

5. **Inspect the generated PNGs.**
   - Open every `assets/screenshot-<scene>-{en,es}.png`.
   - Check the new feature is actually visible, labels are translated, nothing is clipped/overlapping, and no local paths, hostnames, or personal data appear.
   - Fix the fixture or capture script and rerun if anything is off.

6. **Update listing metadata and docs.**
   - `paseo-plugin.json`: update `media` (English order) and `translations.es.media` (Spanish same order); delete stale assets from `assets/`.
   - `OVERVIEW.md` and `OVERVIEW.es.md`: update capabilities/limitations when the feature changes them; no installation commands.
   - `docs/PUBLISHING.md` only if the capture workflow or assets layout changes.

7. **Verify before commit.**
   - `npm run typecheck`
   - `npm test`
   - `npm run screenshots` (must end with manifest validation passing)
   - `npm pack --dry-run --ignore-scripts`: files include `paseo-plugin.json`, `OVERVIEW*.md`, `assets/`, and exclude `scripts/` and dev-only tooling.

8. **Commit and release.**
   - Commit feature code, fixture/capture updates, regenerated assets, manifest, and docs together (or with the release commit).
   - For a version bump, follow the `change-version` skill; it requires this skill first when there were visible changes since the last release.
   - Mention the regenerated EN/ES screenshots in the PR body.
