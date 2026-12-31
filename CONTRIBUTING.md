# Contributing to SuLang

Thank you for considering contributing to SuLang! This guide will help you get started.

## Development setup

1. Clone the repository:

```bash
git clone https://github.com/Sumangal44/sulang.git
cd sulang
```

2. Install dependencies (the canonical package manager is pnpm):

```bash
pnpm install
```

3. Build all packages:

```bash
pnpm build
```

4. Run the test suite:

```bash
pnpm test
```

5. Typecheck:

```bash
pnpm typecheck
```

## Recommended workflow

- Use **pnpm** for local development (the repository's canonical lockfile is `pnpm-lock.yaml`).
- Create a feature branch from `main`.
- Make your changes, add or update tests, and ensure `pnpm test`, `pnpm typecheck` and `pnpm lint` pass.
- Add a changeset so the change is reflected in the changelog and version:

```bash
pnpm changeset add
```

- Open a pull request against `main`.

## Package managers

The repository uses pnpm workspaces with a single `pnpm-lock.yaml`. The `npm`, Bun, pnpm and Yarn workflows are tested independently in CI. Do not commit competing lockfiles (e.g. `package-lock.json`, `yarn.lock`) to the repository.

## Testing

Tests are written with [Vitest](https://vitest.dev/). Run them with:

```bash
pnpm test
```

Add tests for every new feature under `tests/` or alongside the relevant package.

## Linting and formatting

```bash
pnpm lint
pnpm format
```

The project uses ESLint and Prettier.

## Releases

Releases are managed with [Changesets](https://github.com/changesets/changesets). Changesets are versioned and published via GitHub Actions. Publishing requires a successful CI run and authorized credentials.

## Code of conduct

Please read and follow [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).

## Security

See [SECURITY.md](./SECURITY.md) for security reporting.
