# UX-03 screenshot gallery

[Direction C gallery and measured comparison](direction-c.md) · [Iconography sheets](iconography.md)

These original A and B Chromium captures use the same synthetic workspace in both design directions. Desktop captures use 1440 px and English. Narrow captures use 390 px and Portuguese (Portugal).

| Direction and screen | Desktop light | Desktop dark | Narrow light | Narrow dark |
| --- | --- | --- | --- | --- |
| A · Operational · Dashboard | [Light en](screenshots/a-dashboard-light-en.png) | [Dark en](screenshots/a-dashboard-dark-en.png) | [Light pt-PT](screenshots/a-dashboard-light-pt-PT.png) | [Dark pt-PT](screenshots/a-dashboard-dark-pt-PT.png) |
| A · Operational · Print Jobs | [Light en](screenshots/a-production-light-en.png) | [Dark en](screenshots/a-production-dark-en.png) | [Light pt-PT](screenshots/a-production-light-pt-PT.png) | [Dark pt-PT](screenshots/a-production-dark-pt-PT.png) |
| A · Operational · Business order | [Light en](screenshots/a-business-light-en.png) | [Dark en](screenshots/a-business-dark-en.png) | [Light pt-PT](screenshots/a-business-light-pt-PT.png) | [Dark pt-PT](screenshots/a-business-dark-pt-PT.png) |
| B · Guided · Dashboard | [Light en](screenshots/b-dashboard-light-en.png) | [Dark en](screenshots/b-dashboard-dark-en.png) | [Light pt-PT](screenshots/b-dashboard-light-pt-PT.png) | [Dark pt-PT](screenshots/b-dashboard-dark-pt-PT.png) |
| B · Guided · Print Jobs | [Light en](screenshots/b-production-light-en.png) | [Dark en](screenshots/b-production-dark-en.png) | [Light pt-PT](screenshots/b-production-light-pt-PT.png) | [Dark pt-PT](screenshots/b-production-dark-pt-PT.png) |
| B · Guided · Business order | [Light en](screenshots/b-business-light-en.png) | [Dark en](screenshots/b-business-dark-en.png) | [Light pt-PT](screenshots/b-business-light-pt-PT.png) | [Dark pt-PT](screenshots/b-business-dark-pt-PT.png) |

| Additional state | A · Operational | B · Guided |
| --- | --- | --- |
| Empty setup, narrow PT-PT | [Light](screenshots/a-empty-light-pt-PT.png) | [Light](screenshots/b-empty-light-pt-PT.png) |
| Loading jobs, desktop EN | [Dark](screenshots/a-loading-dark-en.png) | [Dark](screenshots/b-loading-dark-en.png) |

Run `node apps/web/visual/ux-03/check.mjs` from the repository root to exercise the matrix using the installed Playwright Chromium. Add `--update` to regenerate the Direction C review images while preserving these original captures. Run from Phase A commit `a6e1296` to reproduce the original layout and measurements. The check builds a separate entry under a temporary directory, serves it through Playwright request interception, and checks for external requests. The regular application entry and permanent visual catalogue have their own checks.

[Return to the design comparison](README.md)
