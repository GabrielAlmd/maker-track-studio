# Development dependency security — #99 finding R2

Base `5c5b89c91117cc35cb77951005435c6fd0e342c2` is the latest fetched develop and includes merged PRs #157–#160. This focused remediation addresses R2 from the [integrated qualification report](final-qualification.md). Historical audit evidence and the existing [dependency security policy](../../DEPENDENCY_SECURITY.md) remain applicable.

## Advisories and exposure

Both findings reproduced in the locked full npm audit on 21 December 2026.

| Advisory | Locked affected version | Compatible fixed version | Dependency path and exposure |
| --- | --- | --- | --- |
| [GHSA-p4f5-76q4-ffq7](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7), CVE-2026-140097, Critical | Vite 7.3.7 (affected 7.0.0–7.3.7) | 7.3.8 | Direct development dependency, shared by `@vitejs/plugin-react` and Vitest / `@vitest/mocker`. A crafted request to a network-accessible vulnerable development server can cause arbitrary code execution. `npm run dev` uses `--host`, and `vite.config.js` sets `server.host: true`; local web and Desktop development launchers therefore have relevant exposure while the development server is reachable. The deployed Desktop and Self-Hosted renderers use built static assets. |
| [GHSA-rfgr-cjwv-66j6](https://github.com/npm/node-semver/security/advisories/GHSA-rfgr-cjwv-66j6), CVE-2026-137201, Moderate | semver 6.3.1 (affected 6.0.0–6.3.1) | 6.3.2 | `@vitejs/plugin-react` → `@babel/core` → semver; also `@babel/core` → `@babel/helper-compilation-targets` → semver. Crafted untrusted version ranges may cause quadratic CPU use and block the Node event loop. This dependency is used by Babel tooling with build-time version ranges; no production user-input range parsing path was identified. |

## Focused changes

- Raise the direct Vite requirement from `^7.0.4` to `^7.3.8`, locking 7.3.8. The React plugin's existing Vite 7 peer range and Vitest's Vite 6/7/8 peer range accept the patch. Published Vite engines support Node 20.19+ in the 20 series and Node 22.12+.
- Update the existing deduplicated semver lock entry from 6.3.1 to 6.3.2. Both Babel consumers declare `^6.3.1`; no direct dependency or override is needed.
- Used `npm install --package-lock-only --save-dev vite@7.3.8 --ignore-scripts --no-audit` followed by `npm update semver --package-lock-only --ignore-scripts --no-audit`, then fresh `npm ci` and audits. Registry integrity values match both changed lock entries. The package entry set and 53 non-dev package entries (54 including root) are unchanged. No unrelated package, application, CI, security policy or visual baseline changes.

## Audit results

| Scope and command | Before | After |
| --- | --- | --- |
| `npm audit --package-lock-only --include=dev --audit-level=high --json` | Exit 1, 1 critical and 1 moderate | Exit 0, zero vulnerabilities at every severity |
| `npm audit --package-lock-only --omit=dev --audit-level=high --json` | Exit 0, zero vulnerabilities | Exit 0, zero vulnerabilities |

After results were repeated using Node 24.14.0 / npm 11.9.0, with both audits again returning zero findings. Independent reviewer ran both locked audits separately and verified zero findings. Auditor results are based on the current advisory database and do not establish absence of unknown vulnerabilities.

## Validation

| Check | Result |
| --- | --- |
| Clean `npm ci` | Passed on Node 22.23.3 / npm 12.2.1 and downloaded official Linux Node 24.14.0 / npm 11.9.0 (archive checksum verified against official SHASUMS256). Lockfile SHA-256 stayed `6330b81212eeeca413427fbadc21948a5f8cf67799402e8c40fb00d8e4606520` across both installs. All 306 installed package metadata entries matched the lock version and integrity. |
| `npm ls --all vite semver` | Passed, one deduplicated Vite 7.3.8 and semver 6.3.2; compatible peer/dependency ranges. |
| `npm test` and `npm run lint` | 424 tests in 69 files and lint passed on both Node 22 and Node 24. |
| Development server smoke | Node 24 `npm run dev` with explicit loopback host and temporary port returned HTTP 200 for entry HTML and transformed React entry module. First probe passed HTTP assertions but its npm child retained the output pipe during teardown; second run used a separate process group and completed with clean teardown. |
| `npm run build` and `node scripts/build-frontend.mjs` | Passed on Node 24, Vite 7.3.8. Each output tree contains 19 files whose relative paths and SHA-256 values match the previously validated F2 builds (same application source, Vite 7.3.7). Existing bundle-size warning. |
| Full browser catalogue | 214 passed in 2.3 minutes under Node 24, prebuilt renderers and snapshot updates disabled. Includes both themes/locales, compact/narrow, offline Help Center and settings continuity. No screenshot updates. |
| Authenticated LAN regression | Passed in 118.2 s, below the unchanged 240 s timeout. Real Nginx HTTPS and disposable SQLite using earlier candidate API/helper binaries from the byte-identical backend source tree. Includes no-reload profitability regression, inventory, accepted/declined proposals, production, payments/refund, backup consent/recovery, TLS/authentication/CSRF and password rotation. |
| Independent consistency review | PASS on dependency diff. Reviewer `/root/r2_review` verified the two patch versions, complete JSON lock diff, unchanged production graph, actual exposure, advisory audits and peer/engine compatibility. No blocking findings. |

The Node 22 install warned that ESLint 9.39.5 is deprecated and npm 12 blocked the existing esbuild postinstall under its script approval policy. Node 24 clean install succeeded and both production builds passed. No dependency unrelated to R2 was upgraded, and no existing gate was weakened. Host-level development exposure remains governed by the unchanged development configuration; patched dependencies resolve the reported findings. Hosted CI and final integrated release qualification remain pending. Issue #99 remains open.
