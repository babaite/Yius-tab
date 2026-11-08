## Summary

<!-- What changed and which P0/P1 behavior is protected? -->

## Failure case

<!-- Link or quote the regression case added before the fix. -->

## Verification

- [ ] `pnpm run typecheck`
- [ ] `pnpm run test:unit`
- [ ] `pnpm run package`
- [ ] `pnpm run test:e2e` when UI, extension APIs, service worker, or packaging changed

## Architecture checklist

- [ ] Pure core/sync logic has mirrored tests and no direct `chrome.*` dependency
- [ ] Local-first behavior is preserved; sync failures do not block local use
- [ ] Credentials remain outside cloud configuration and backups
- [ ] No telemetry or undocumented external endpoint was added
- [ ] No heavy framework or compile-time runtime dependency was introduced
- [ ] UI changes reuse `UI_SPEC.md` tokens, states, and reduced-motion behavior
- [ ] Persistent identity is environment-independent
