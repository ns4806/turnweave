# Contributing to Turnweave

Use Node.js 20 or newer. Clone the repository and run `npm test`. The core tests and build use only Node built-ins.

## Make a change

1. Reproduce the issue with a small, synthetic fixture. Never attach production conversations or API keys.
2. Edit comparison rules in `src/index.js`, terminal behavior in `src/cli.js` or interface code in `web/`.
3. Run `npm run build` to regenerate the standalone HTML. Commit it with the source changes. Run `npm test` and `npm run demo`.
4. For viewer changes, verify the file with a narrow and a wide browser window, then test import, selection, reset and export. The optional browser check uses the same setup as CI.

```sh
npm install --no-save --ignore-scripts playwright@1.56.1
npx playwright install chromium
node tests/browser.mjs
```

Describe the behavior change and include a test or clear reproduction in your pull request. Keep new adapters separate from scoring. Include malformed input and out-of-order results when relevant.

## Starter projects

- **JSON path highlighting**. Show which nested key changed inside a large argument while preserving literal rendering of untrusted text.
- **Trace adapter**. Propose a public format with a minimal synthetic fixture, document how IDs and errors map, then add a parser and tests.
- **Keyboard navigation**. Move between calls with arrow keys while keeping focus visible and preserving normal scrolling inside the inspector.

Please open a discussion in an issue before undertaking large changes. Keep runtime dependencies at zero where practical.
