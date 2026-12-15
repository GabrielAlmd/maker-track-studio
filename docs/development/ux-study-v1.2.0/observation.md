# Observation sheet

Copy one session header and one task block per segment into private notes.
Use the participant code throughout. Add rows as needed.

## Session header

| Field | Entry |
| --- | --- |
| Session date / moderator code / participant code | |
| Profile N/O/B and experience band, typical tasks, app familiarity | |
| Language and input method or accommodation relevant to the task | |
| Written-note consent confirmed / optional de-identified quote consent | |
| Runtime and app build commit / browser or WebView / OS | |
| Locale, theme, viewport and zoom / fixture pack revision / environment manifest | |
| Assigned tasks, segment order and reason for substitutions | |

## Task block

| Field | Entry |
| --- | --- |
| Task and segment / start ID / route or staged checkpoint / baseline matched? | |
| Start, stop, paused seconds and reason / usable elapsed seconds | |
| First attempted action | |
| Outcome: independent / assisted / incomplete; checkpoints verified, stop reason | |
| Deliberate actions total / matching UX-01 segment actions and boundaries | |
| Navigation / scroll / errors and retries / backtracks / help requests | |
| Repeated data entry (field and whether required) | |
| Evidence of a misunderstanding (action or statement and correction if any) | |
| Difficulty 1–5 / confidence 1–5 or skipped | |

| Elapsed | Objective action / application response | Count or tag | Assistance wording or context |
| --- | --- | --- | --- |
| | | | |

**Qualitative response in participant's own words or a labelled paraphrase:** ___

**Moderator interpretation or hypothesis to check later:** ___

### Counting and outcomes

Use [UX-01 counting](../ux-audit-v1.2.0/tasks.md). Count each intentional
control activation or committed edit once, including a committed search.
Opening a picker and selecting are two actions when both are necessary. A
failed submit or retry activation counts as an action and gets a separate
error or retry tag. Tag navigations and backtracks as well as counting their
explicit activations. Track scrolling separately (one continuous gesture or
key sequence counts as one scroll episode for this study), along with errors,
retries, backtracks, help requests and assistance. Exclude fixture setup,
inspection, focus-only movement and harness actions. Mark mechanically
unmeasurable counts as missing. Use the agreed start and stop for each
comparable segment. Time reflects human performance on that start. Automated
action counts provide a subflow reference.

**Independent** means the objective outcome was verified without a
task-specific hint. **Assisted** means it was verified after such a hint or
moderator action. **Incomplete** means it was unverified, abandoned or timed
out. Record why and which checkpoints were reached. Mark a skipped or
technically invalid task separately and exclude it from the comparable
denominator. Neutral think-aloud prompts and rereading the written brief
are logged but do not change the outcome.

## Post-session feedback · English

After each task, ask for difficulty from 1 (very easy) to 5 (very difficult),
then confidence they achieved the goal from 1 (very unsure) to 5 (very sure).
“What led to those ratings?” At the end ask:

1. What, if anything, was different from what you expected?
2. Where, if anywhere, did you feel unsure about what to do next?
3. Which information would you check again before acting on it, and why?
4. Is there anything you would do differently in your usual work?
5. What else would you like us to know?

## Comentários após a sessão · Português (Portugal)

Após cada tarefa, peça uma avaliação da dificuldade de 1 (muito fácil) a 5
(muito difícil), e da confiança de que atingiu o objetivo de 1 (muito baixa)
a 5 (muito alta). «O que o levou a escolher esses valores?» No fim pergunte:

1. Houve alguma coisa diferente do que esperava? O quê?
2. Em que momento, se houve algum, teve dúvidas sobre o passo seguinte?
3. Que informação voltaria a confirmar antes de agir e porquê?
4. Há algo que faria de outra forma no seu trabalho habitual?
5. Há mais alguma coisa que queira partilhar connosco?
