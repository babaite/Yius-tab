# Scenario Lab

Interactive browser harness for synchronization states, conflict actions, error copy, fixed card sizing, and icon-source loading.

```sh
pnpm run lab
```

Open the printed local URL. Choose a scenario, language, theme, and viewport in the page.

Run every scenario headlessly:

```sh
pnpm run test:lab
```

Screenshots and `report.json` are written to `test-results/scenario-lab/`. The harness imports production CSS and shared state-rendering modules; it does not connect to real bookmarks or a real drive.
