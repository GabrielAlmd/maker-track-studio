# Calculation settings continuity — #99 finding F2

Base `863b58db46477165d6279e3eebea83d38f4e7c12` is the fetched develop tip and squash commit of merged PR #157. This remediation addresses F2 in [PR #158](https://github.com/GabrielAlmd/maker-track-studio/pull/158). Issue #99 remains open.

## Reproduction and correction

In the isolated browser catalogue on the unchanged base, change Labor Cost (per hour) from 18 to 37.89, verify Save changes is enabled, activate Return to Dashboard, then reopen calculation settings. The input returned to 18 and zero confirmations appeared. All records were synthetic.

CalculationSettings now registers its existing dirty and submitting state with `useWorkflowDraft`. The shared DraftProvider already guards route/query navigation and Desktop close/reload behavior. No editor key is supplied, so no additional persistent draft, local storage or API mechanism is introduced. Existing calculation, save, normalization, partial-failure retry and discard behavior is preserved. The existing localized confirmation permits deliberate discard, and cancelling leaves the active form and focused link in place. The security checklist was considered: the guard introduces no new data writes, network boundary, dependencies or persistence schema.

## Validation

| Check | Result |
| --- | --- |
| `npm exec -- vitest run src/pages/Settings.test.jsx src/drafts` | 27 passed, including validation, partial save and retry, and discard. |
| `npm run lint` | Passed. |
| Web and Desktop frontend production builds | Passed; existing bundle-size warning. |
| Focused catalogue (`calculation settings guard`, `settings-calculations`, `setup guidance lifecycle`, `help search is local`) | 11 passed with updates disabled. EN and PT-PT keyboard activation of both navigation links, localized confirmation, cancellation retains value and focus, one normalized save, clean navigation without confirmation, explicit discard sends no write. Six existing settings screenshots matched in both themes; no appearance change required. |
| Focused authenticated HTTPS/SQLite browser probe | Passed against disposable data with the compiled candidate renderer and unchanged API/helper builds (no backend delta between the earlier integrated SHA and this base). Changed 15.00 to 37.89, cancelled Dashboard and Help Center navigation, verified focus and unchanged authoritative setting after each, saved and read back 37.89, navigated cleanly and reopened. 3.2 s within the existing 240 s harness limit; proxy authentication, TLS, direct API denial and recovery smoke also passed. The focused probe used a temporary copy of the established harness and was removed after testing. |
| Independent consistency review | PASS. Separate reviewer `/root/settings_review` inspected the complete correction against the verified base, traced the shared guard and Desktop dirty bridge, independently passed 19 Settings tests and whitespace verification. The final browser test also exercises deliberate discard. No blocking findings. |

Scope is the shared calculation settings form and focused regression evidence. No full #99 qualification repeated. Hosted CI and final integrated release qualification remain pending. Maintainer authorization is required before pushing this branch or opening its draft PR.
