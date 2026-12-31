# Security Policy

## Supported versions

Security updates are provided for the latest stable release of SuLang.

## Reporting a vulnerability

Please do not report security vulnerabilities through public GitHub issues.

Instead, send details to the project maintainers. Include as much of the following as possible:

- A description of the vulnerability and the affected component(s)
- Steps to reproduce the issue
- SuLang version and runtime environment (Node.js version, operating system)
- A minimal SuLang program or input that demonstrates the issue
- Any suggested mitigation or fix

## Scope

The SuLang interpreter is a tree-walking language runtime. The following are considered out of scope for security reports:

- Abuse of the language itself (e.g. infinite loops, resource exhaustion via user programs)
- Behavior of the standard library's file-system module when explicitly pointed at sensitive paths (file access is opt-in and constrained to a configured root directory)

## Disclosure policy

We will acknowledge receipt of your report, investigate, and coordinate a fix and disclosure timeline with you. Public disclosure will be delayed until a fix is available.
