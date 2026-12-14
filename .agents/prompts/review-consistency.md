# Review implementation consistency

Use this prompt for every issue implementation and PR. Use it again on the
combined release candidate before promotion. The output is a review record
for the PR or release checklist. Maintainers retain approval, merge, issue
closure and release decisions. Required deterministic CI remains a separate
gate. This routine needs only repository access and the existing checks.

## 1. Set the review scope and choose a reviewer

Read the latest issue, acceptance criteria, parent and prerequisites. For a
release, read the approved scope and relevant issue PR records. Read
[AGENTS.md](../../AGENTS.md), the
[canonical contracts](../../docs/architecture/CANONICAL_CONTRACTS_V1_1.md)
and any relevant module contracts. Verify the current target and record its
commit and the reviewed head. Use `develop` for issue PRs and `main` for a
release promotion. For permanent-branch PRs, check the intended merge parents, tested tree and ancestry against the [branch guide](../../docs/development/branching-and-releases.md). For return synchronization, verify the reviewed tree preserves newer develop changes. Review the entire PR diff from the merge base to the head
(for example, `git diff origin/develop...HEAD` after verifying the remote
ref). Record the merge base when it differs from the target tip. Check for
relevant changes on the target since that point. Include staged, unstaged and
intended new files in a local pre-commit review, and repeat against the final
revision.

The implementer always reviews the change. Also require a separate human or
agent reviewer for changes that can affect authoritative costs or accepted
terms, physical balances or allocations, stored data or recovery, security
boundaries, or the integrity of a critical cross-module workflow. Apply the
same rule to changes that can weaken those review or release gates and when the
issue or parent epic explicitly requires independent review. If the risk
classification is uncertain, document the reason and seek independent review.

Give the independent reviewer the same issue, contracts, base, head and test
evidence. Have them inspect the complete diff in a separate session or review
context and verify material claims before reading the implementer's verdict.
The reviewer reports findings and evidence. The implementer resolves them.
Identify the reviewer and review revision in the record. Mark the review
incomplete when independent review is required and a reviewer is unavailable.

To invoke this routine, give your agent the issue or PR and a request such as
the following. Use a fresh agent session or give the same brief to a human
reviewer when independent review is required.

> Apply `.agents/prompts/review-consistency.md` to issue #123. Review
> `origin/develop...HEAD` using the verified target and head. Inspect the
> equivalent workflows and report findings, executed checks and a decision.
> Leave repository and GitHub state untouched during the review.

## 2. Review the change and its consumers

Trace public entry points through UI, API, domain services, SQLite and
downstream consumers as applicable. Inspect adjacent code and compare
equivalent screens or workflows. For each lens, cite the relevant contract,
changed code or observed behavior. Give a reason when a lens is inapplicable.

| Lens | Verify |
| --- | --- |
| Architecture and reuse | Identify owning modules and dependency direction. Check the implementation's search for existing components, validators and services. Verify the reuse choice and the need for each new abstraction. Compare equivalent behavior and keep optional modules optional. Check for duplicated rules, dead code and avoidable complexity. |
| Data integrity and compatibility | Check stable IDs, API contracts, source revisions, immutable snapshots and zero versus unknown. Trace transaction boundaries, stale writes, failure recovery and retries. For persistence changes, verify restart, migration, backup/restore and rollback with disposable SQLite. |
| Calculations and production | Check the canonical service, units, precision, rounding stages, allocation and provenance. Independently calculate expected values and check conservation and aggregation invariants. Review the distinction between estimates, reference costs, machine-specific actuals and agreed prices when those paths are affected. |
| UX and accessibility | Compare equivalent screens, shared controls and terms. Exercise loading, errors, retry, focus, keyboard navigation and supported layouts/locales. Trace the reuse of existing inputs, compatible overrides and drafts through adjacent workflows. Check standalone Production and Quick Sale when relevant. Update affected deterministic scenarios in [the visual catalogue](../../apps/web/visual) and [tracked screenshots](../../docs/screenshots/README.md) for visible changes. |
| Security and runtime | Apply the [repository security checklist](../../.github/skills/security-review/SKILL.md) when applicable. Verify input boundaries, sensitive output and Desktop loopback and Self-Hosted authenticated HTTPS behavior. Use synthetic fixtures and exclude sensitive data from review evidence. |
| Regression and readiness | Map acceptance criteria and risks to tests. Use the existing [CI checks](../../docs/CI.md) and affected Playwright scenarios. Confirm that API, visual, platform and integration coverage match the changed paths. Check error handling, performance regressions and accidental changes. Identify broader issues separately and keep fixes within scope. |

## 3. Report evidence and readiness

Record each check with its command or CI job, reviewed revision and result.
Use **passed**, **failed**, **pending**, **not run** or **not applicable**.
Explain skipped, unavailable and inapplicable checks and name the evidence still
needed. Only a successful execution on the relevant revision supports a pass.
Pending required hosted checks block merge or promotion until verified. A PR
can enter maintainer review while those hosted checks run if implementation,
mandatory local validation and consistency review are complete.

For each finding include severity (**Critical**, **High**, **Medium** or
**Low**), category and verification status (**verified** or **hypothesis**).
Cite a repo-relative file and line, expected and observed behavior,
reproduction steps or a traceable static code path, impact, proposed correction
and required regression coverage. A hypothesis records what would confirm it.
Any missing mandatory evidence is a readiness gap in its own right.

- **Critical** covers data loss, corruption or security failures with severe
  consequences. **High** covers material cost errors, broken core workflows,
  significant data or security risk, or violated ownership or history invariants.
- **Medium** covers limited regressions such as problems in a recoverable
  secondary path. **Low** covers minor usability or maintainability problems
  with bounded impact.

Return one decision for the documented review scope and revision.

- **PASS** when mandatory review evidence for the current stage is complete
  and there are no unresolved findings or warnings.
- **PASS WITH WARNINGS** (WARN) when mandatory review evidence for the current
  stage is complete and only non-blocking findings or limitations remain.
  Record the impact and the follow-up or mitigation.
- **FAIL** when required review evidence for the current stage is missing,
  including mandatory independent review or applicable local validation, or
  any blocking finding remains. Critical or high regressions in data, costs,
  security or workflows block readiness. A violated architecture contract also
  blocks readiness.

Keep the PR in draft when implementation, mandatory local validation or
consistency review is incomplete or fails. Resolve in-scope blockers and
repeat the affected checks and review on the resulting revision. Remove stale
claims when the diff or evidence changes. Update issue checkboxes only when the
specific requirement has verified evidence.

## Example report

This example uses a hypothetical change and synthetic inputs.

**Scope and reviewer** — Commercial reference costing, issue #123, target
`develop` at `aaaaaaa`, reviewed head `bbbbbbb`. Independent agent reviewer
(session identifier recorded in the PR). Risk requires independent review
because the result can feed proposed commercial prices.

**Decision** — FAIL.

- **High / Calculation integrity / Verified** — In this hypothetical diff,
  `apps/api/modules/sales/budget/estimate.go:42` averages two machine rates
  with equal weights. Give the same model 60 accepted units at EUR 1.50 and
  40 at EUR 1.30. The reviewed expression yields EUR 1.40 per unit by static
  inspection. The canonical contract requires EUR 1.42
  ((60 × 1.50 + 40 × 1.30) ÷ 100). The proposed quote understates reference
  cost by EUR 2.00 per 100 units. Weight the canonical calculation by
  accepted units and add a regression at the estimate entry point asserting
  EUR 142.00 for 100 units.

**Validation** — Static trace verified on the example head. Targeted estimate
regression not run because the fix and test are still outstanding. Hosted
preflight pending. Quote workflow and visual checks not run because the
calculation still needs correction.
