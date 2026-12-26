# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub private vulnerability reporting: <https://github.com/sam-ash-cy/sams-threat-intelligence/security/advisories/new>. Do not open a public issue or pull request for a security problem.

Include what you found, how to reproduce it, and what an attacker could do with it.

## Supported versions

Only the newest release is supported. A fix reaches `main` through a release or hotfix branch and goes out in a new release (see [CONTRIBUTING.md](CONTRIBUTING.md)). Until the first release, `main` is what is supported.

## Disclosure timeline

- Acknowledgement within 3 working days.
- A first assessment, and a fix or a plan, within 14 days.
- Public disclosure through a GitHub security advisory once a fix is released, or after 90 days, whichever comes first. The reporter is credited unless they ask not to be.

## Scope

In scope: this repository's code, its GitHub workflows, and the deployed site once it is public. Out of scope: vulnerabilities in the upstream Sources themselves (report those to their owners), and findings that need a compromised Admin machine.

## How the project handles security

The threat model and the rules every change follows are in [docs/security.md](docs/security.md).
