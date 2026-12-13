# Security Policy

## Reporting a vulnerability

Please report a security problem in the A Story of Heroes and Villains companion app privately
rather than in a public issue.

Use [GitHub's private vulnerability reporting](https://github.com/mkane848/ASoHaVCompanionApp/security/advisories/new)
(the **Security** tab, then **Report a vulnerability**). It opens a private conversation with the
maintainers where you can share details before a fix ships.

Please include what the problem is, what it could let someone do, and how to reproduce it.

## Scope

In scope: the web app (`apps/web`), the API server (`apps/server`), the shared package, the
Supabase migrations and the deploy configuration in this repository.

Out of scope: problems in Supabase, Render or other hosted services themselves, and problems in
third-party dependencies with no app-specific way to exploit them. Please report those to their own
maintainers.

## Response

This is a small project maintained on a best-effort basis, with no formal response time. Reports
that could expose another player's data, an account or a service key are handled first.

Only the version currently deployed from `main` is supported.
