# MindTrack: Hosting Continuity Plan (para sa panel comments)

**Panel comment:** “The capacity of the program to be used after the expiry date of the web registration remains uncertain.”

## Issue

The PWA can remain installed after a hosting subscription or trial expires, but it cannot guarantee access to the MySQL server, live counseling sessions, user authentication, or remote synchronization if Railway hosting stops. A custom domain's renewal date and hosting credits are separate concerns.

## Recommended operational safeguards

1. **Assign ownership and budget** — The institution must assign a system owner and ensure ongoing funding. Choose a paid, always-on hosting plan for sustained school operations; free/trial tiers are not assured to remain continuously available.
2. **Monitor billing** — Review Railway workspace usage, spending limits, billing alerts, service status, project ownership, and domain renewal at least monthly and more often near trial expiry.
3. **Backup and recovery** — Set a documented, encrypted MySQL export/backup schedule and restore-test it to a separate secured database. Include least-privilege access, off-host backup storage, backup retention, and audit trail; never expose student counseling data in GitHub or PWA caches.
4. **Migration readiness** — Keep GitHub source, dependency lock file, configuration variable inventory (NOT plaintext secrets), migration scripts and a documented cutover plan. If moving hosts, validate MySQL restore, email integration, `/api/health`, and role permissions before changing the URL.
5. **Expiration notice** — If hosting service is unavailable, show a neutral outage notice via a separate institutional communication channel; do not claim that an offline PWA can securely accept and sync new counseling records when its backend is down.

## Suggested evaluator response

“MindTrack's operational continuity depends on maintained web hosting and database service, not solely on web registration. We propose ongoing institutional hosting support, renewal and billing monitoring, encrypted database backups, and a tested migration/recovery procedure. The system remains deployable beyond the original hosting period as long as its infrastructure and domain are maintained.”

## Railway references (reviewed November 25, 2026)

- https://docs.railway.com/pricing/free-plan — trial to Free, idle sleep, Hobby always-on guidance
- https://docs.railway.com/pricing/free-trial — trial credit expiration and volume-retention warning
- https://docs.railway.com/pricing/plans — plan and volume retention terms
- https://docs.railway.com/projects/project-usage — usage monitoring

**Not implemented by a code patch:** purchase/renewal of Railway plan/domain; backup scheduler configuration; disaster recovery test. These require institution decisions and authorized infrastructure access.
