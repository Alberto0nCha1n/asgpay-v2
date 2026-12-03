# Security

Security notes and manual operations for ASG Pay v2. The findings come from the read-only security review of Dec 2, 2026 (H = high, M = medium, L = low). Each topic file is added by the pull request that fixes it, so a file listed here may not exist yet on a branch where that fix is not merged.

| Topic | File | Findings |
|---|---|---|
| Rate limits (Vercel Firewall) and request-size limits | [security/rate-limits.md](security/rate-limits.md) | H2, M6, L1 |
| Wert credentials, sandbox isolation, `/api/wert/session` origin checks | [security/wert.md](security/wert.md) | M1, M2, L3, L8 |
| Environments: Blob store per environment, preview protection | [security/environments.md](security/environments.md) | M3 |
| Payer safety: destination checks, unverified labels, security headers (CSP) | [security/payer-safety.md](security/payer-safety.md) | M4, M7, L4, L7 |

Rules that always apply: never commit or paste secrets (refer to the variable name and where it lives), test card checkout only in the Wert sandbox and stop before payment, and change Vercel settings only with the owner's approval.

Report a vulnerability privately to alberto@asgcompute.com.
