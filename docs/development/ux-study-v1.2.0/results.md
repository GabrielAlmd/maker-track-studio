# Consolidated results and roadmap handover

**Research record:** 0 participants and 0 task observations received. Human
research is deferred to [#147](https://github.com/GabrielAlmd/maker-track-studio/issues/147).
Populate this record from consented, de-identified notes when sessions happen.

## Coverage and comparable outcomes

| Task and start / profile / runtime, locale, viewport | Eligible attempts and participant codes | Independent / assisted / incomplete | Elapsed and action counts by code and baseline segment | Errors, retries, backtracks, help or repeat entry | Skipped, untested or unmatched starts |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

Keep verbatim or paraphrased qualitative observations in a separate section
with the participant code, task and consent flag. List objectively observed
actions and results first. Keep participant preferences, researcher
interpretations and proposed changes separately attributed. Report raw counts
with the exposed denominator, for example “2 of 3 people shown this start.”
A participant who skipped or saw an inequivalent start is not exposed.
Describe differences in locale, runtime, task phrasing, setup or assistance.
Compare UX-01 action counts only at matching boundaries and starts. Compare
human timing with equivalent human sessions at #99. Report sample limitations
and avoid population-level inferences.

## Findings register

Assign IDs `UX02-01`, `UX02-02` and so on in analysis. Cross-reference UX-01
IDs and tested segment where applicable.

| ID / classification / UX-01 link | Task, start and profile | Supporting objective evidence and codes | Affected / exposed | Severity and user impact | Reproducibility / open questions | Proposed improvement | Issue / proposed acceptance test |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |

Use one classification per finding: confirmed existing UX-01 finding;
existing finding not reproduced by participants exposed to the same start;
newly observed usability problem; individual preference; unresolved
hypothesis. Use the exposure table for unsampled findings, and keep their
prior evidence status. Retain the risk of unintended active-data replacement
(UX01-01 / #145) and verified focus issue (UX01-05) even if no participant
encounters them. Rate severity by consequence and recovery using the
[repository rubric](../../../.agents/prompts/review-consistency.md). Rank by
user impact, observed frequency among exposed participants and operational
risk. Record rationale and factor uncertainty into the proposal.

## Roadmap review

These are UX-01 research inputs. Observations, scope sufficiency and accepted
changes from participant research are pending for each issue. #91 may use the
verified audit and preparation now. #99 applies the technical comparisons to
the release candidate. For each row after human testing, enter
supporting finding IDs, whether the current scope covers them, the exact
change proposed if needed, a reproducible acceptance test and the
maintainer’s decision. Scope changes require approval.

| Issue | Question to resolve with observations | Candidate comparison for #99 |
| --- | --- | --- |
| #91 Visual design | Do first-run priorities, repeated planner fields, cost mode labels or temporary feedback obscure the action? T01, T02c, T03b, T09. | Same screens, themes and sizes; verify notice placement and which cues people actually use. |
| #92 Navigation and workflow | Can users reach the next step and identify which specific run is being dispatched? T03b, T05, T09, T10. | Match first actions, planner focus, fulfilment references, backtracks and repeated fields. |
| #93 Dashboards | Can operators distinguish planned, accepted, allocated and shipped work and see report coverage? T05, T06. | Verify source quantities and coverage against the pinned fixture. |
| #94 Contextual help | At which decision do people need brief help with a unit, tool mapping, allocation or channel? T01, T03, T04, T05, T08. | At the same decision, check comprehension and resumption. |
| #95 Calculation transparency | Do participants understand the source and status of estimate, actual, agreed price and received money? T04, T05, T06, T10. | Match backend totals and ask what would change each number. |
| #96 Help Center | Which tasks require guidance longer than an inline explanation? T01, T03, T07, T08. | Start from the same problem, find offline help and return to the workflow. |
| #97 Onboarding | Where do first-time makers stall before first setup or planning? T01, T03. | Keep workspace state and previous experience comparable; verify optional steps can be skipped. |
| #98 User documentation | Which gaps persist in EN/PT-PT for reporting, quotes, recovery or releases? T05–T08. | Reuse goal wording and test whether the guide resolves the same question. |
| #99 Final usability validation | Which tasks, risk checks and variant starts must be repeated? | Retain packet revision, manifests, checkpoint recipes and technical outcomes. Run functional, visual, accessibility and packaged-runtime checks. Record human evidence as deferred and unverified until #147 supplies it. |

**Approval record:** Findings reviewed by ___ on ___; issue scope decisions ___;
deferred findings and owner ___; #99 packet revision ___.
