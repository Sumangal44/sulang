# Installation

SuLang is distributed as a Node.js package. The CLI executable is named `su`.

## Using a package manager

```bash
# npm
npm install -g su-lang

# Bun
bun install -g su-lang

# pnpm
pnpm install -g su-lang

# Yarn
yarn global add su-lang
```

## From source

Clone the repository and build with pnpm:

```bash
git clone https://github.com/Sumangal44/sulang.git
cd sulang
pnpm install
pnpm build
```

The built CLI is available at `packages/cli/dist/index.js`.

## Verify

```bash
su --version
su --help
```
