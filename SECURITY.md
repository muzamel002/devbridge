# Security Policy

## Supported versions

Security fixes are currently intended for the latest published release. This project is early access; no formal support SLA is offered.

## Reporting a vulnerability

**Do not open a public issue for an exploitable security vulnerability.** Please use GitHub's private vulnerability reporting feature for this repository, if enabled. If private reporting is unavailable, contact the maintainer privately through the contact method listed on the GitHub profile.

Include:
- A concise description and impact.
- Affected version and operating system.
- Reproduction steps or a proof of concept that does not expose real credentials or private data.
- Any suggested mitigation.

Please allow reasonable time for investigation and a fix before public disclosure.

## Security design notes

DevBridge currently:
- Binds its HTTP listener to IPv4 loopback (`127.0.0.1`).
- Requires a per-start random bearer token.
- Stores the token in `~/.devbridge/bridge-token` with owner-only permissions.
- Limits file access to the first active workspace folder and checks resolved paths to reject traversal and out-of-workspace symlinks.
- Filters common secret filenames and dependency/build directories.
- Exposes no arbitrary shell or write tool.

These controls reduce exposure but do not make the software risk-free. A local process that can read the token can call the bridge. Filename filters cannot recognize every possible secret. The connected AI service may receive source text returned by tools. Users should review the code and avoid connecting sensitive workspaces unless their policies permit it.

## Before a security report

Never include API keys, passwords, private keys, access tokens, `.env` contents, customer data, or confidential source code in a report.
