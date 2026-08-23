# Community synchronization runbook

Public upstream: <https://github.com/frankfika/secondplanet-community>

## Local remotes

```bash
git remote -v
git fetch community --tags
```

`origin` points to the private Enterprise repository. `community` is read-only by convention when working in the Enterprise checkout; public changes should be developed and reviewed in a separate Community checkout.

## Upgrade checklist

1. Fetch an immutable Community release tag.
2. Verify the tag and record its commit SHA in the Enterprise release manifest.
3. Merge through a dedicated `chore/community-vX.Y.Z` branch.
4. Run Community tests unchanged, then Enterprise compatibility tests.
5. Verify migrations are expand-compatible and Community has no Enterprise imports.
6. Publish Enterprise only after the corresponding Community release exists.

The first source synchronization is intentionally blocked until the edition extraction described in `docs/OPEN_CORE_STRATEGY.md` is complete.

