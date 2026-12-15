# Moderator guide

## Session plan

Allow 4–5 minutes for consent and orientation, 22–32 for tasks and 4–8 for
feedback. Start from the assigned state in the
[environment guide](environment.md). Share one card or lettered segment at a
time. The caps below are minutes. If a participant runs out of time, log the
observed outcome and switch to the prepared checkpoint for the next task.

| Profile | Suggested route | Optional substitution |
| --- | --- | --- |
| N · First-time maker | T01 (8), T03a (9), T09 (6) | T08 (6) if a packaged Desktop workspace is ready. |
| O · Experienced maker / operator | T02a and T02b (9 total), T02c (6), T03b (11) | Replace one segment with T07 (8) or T08 (6). |
| B · Small-business operator | T04 (11), pick one T05 segment (11), T06 or T10 (8) | Spread T05a, b and c across different participants when possible. A full linked T05 is a longer follow-up and should be scheduled separately. |

Rotate independent tasks within a profile where possible and log order.
T05 checkpoints can be pre-seeded or reached in sequence. Log which occurred
and match comparisons accordingly. Offer role-appropriate alternatives for
participants who skip a task. Covering all ten tasks in human sessions is
unlikely with three people. Track the unsampled starts explicitly.

**Introduction (EN).** Thank you for joining. We are testing the application.
Use it as you normally would. Please tell me what you are trying to do and
what you think will happen. I may wait before I answer so I can see what the
application communicates. Use the fictional information I give you. You can
pause, skip a task or stop. Is there anything you would like to ask before we
begin?

**Introdução (PT-PT).** Obrigado por participar. Estamos a testar a aplicação.
Use-a como faria normalmente. Diga-me o que está a tentar fazer e o que espera
que aconteça. Posso esperar um pouco antes de responder, para perceber o que
a aplicação comunica. Use os dados fictícios que lhe vou dar. Pode fazer uma
pausa, saltar uma tarefa ou terminar a sessão. Quer esclarecer alguma coisa
antes de começarmos?

Read the card and answer questions about the fictional brief only. Start timing
when the participant says they understand the objective and can act. Let the
participant try independently. If they stop for about 30 seconds, ask “What
are you looking for?” / “O que procura neste momento?” Log any task-specific
hint as assistance, with the time and words used. If a hint is needed after a
help request or sustained stall, give one at a time, starting with what to
look for, then the control or path if needed. Stop at success, abandonment or
the cap. Do moderator-only readback checks after timing where possible. If a
criterion fails on readback, record the actual outcome and the stop reason.
Pause the timer for external interruptions, log the duration and
reason, and mark technical interruptions that invalidate comparability. Stop
immediately if a workspace or supplied file appears to contain real data.

## Outcome checks and observation prompts

These checks and UI references are moderator-only. The corresponding
participant-facing objectives and supplied values are in the
[English cards](tasks-en.md) and [Portuguese cards](tasks-pt-PT.md).
Use [UX-01](../ux-audit-v1.2.0/tasks.md) for action boundaries and
[the environment manifest](environment.md) for stock, files and preferences.

| Task / profile / start | Check objective completion | Observe and probe neutrally |
| --- | --- | --- |
| T01 · N · A01 Desktop first run, then A01 LAN list checkpoint | Desktop discovery ends when the participant locates Printers. On LAN, verify Bench A1 persists with Bambu Lab A1 example values and €0.25/kWh in its printer-specific costs. Capture the six-action preset segment from list to creation separately. | First action from empty Dashboard, meaning of mode and where the value applies. Ask “What would this price affect?” |
| T02a/b/c · O · A02a, A02b or A02c | Verified on-hand 12.5 g in a; b shows a 1 kg / €22.50 dated purchase and COPPER-2 with verified on-hand 1,012.5 g on the shared start; c adds 1 kg / €23.75 independently while preserving the previous €22.50 record, supplier/reference and date. Count the repeat edit segment after its dialog opens. | Track status interpretation, repeated fields, explicit rate reuse and narrow notice overlap. Ask “How did you decide which values to enter again?” |
| T03a · N/O · A03a | A new model persists with an 8 g PLA part requirement and unknown waste. In review, file evidence displays 8.75 g as plate/tool usage. | Note if the participant treats plate grams as part grams or assumes missing waste means zero. |
| T03b · N/O · A03b | Saved plan has exactly two imported planned runs of one unit each; tool grams 12.50 and 4.25 on first plate, 8.75 on second; durations 63 and 25 min. Correct three mappings, no execution or stock posting. Mark the matching subsegment from the open planner. | Initial keyboard focus if they keyboard-open, empty initial row, scroll, repeated edits, distinguish planned from completed. Capture any draft recovery if naturally encountered and mark its start separately. |
| T04 · B · A04 | Preview displays €5.70 unit cost, €11.39 total and €9.49 suggested price. Final order preserves €12.99 per unit and estimated profit €14.59 on €25.98 revenue. Actual production cost remains unavailable. Compare the mix segment from empty mix to two verified entries. | Observe expected-output weights, confirmation and price override. Ask “What information is this figure based on? What could change it?” |
| T05a · B · A05a | Internal estimate €6.18; customer offer €24.00 before acceptance, no internal estimate on issued document, accepted order records SYNTH-PO-1. | Where budget ends and offer/order begins. Observe units entered and checks made before issue. |
| T05b · B/O who schedules orders · A05b | Order holds two linked jobs, with one verified accepted unit on each named machine, 30 and 60 min, 21.5 g actual Blue each and verified zero labour. | First action after acceptance, carry-over vs re-entry, proof of assignment and which quantities mean what. |
| T05c · B · A05c | Allocate one from each completed job and ship both. History ties two shipments to the intended source units and shows 0 reserved. Financials show €1.28 actual dispatch cost and €24 unpaid. | Where the participant finds source identity, which IDs they use and whether they can match shipping choice to allocation. Observe repeated reference entry. |
| T06 · B · A06 | Both downloads match the brief period. Document starts with PDF signature and ZIP opens with the period CSV data. At the supplied start, identify 1 of 2 covered V2 orders, €24 covered payable, €1.28 covered cost and €22.72 covered profit; only the dispatched formal order is covered. Capture the PDF segment from Reports landing to download. | Which option is tried first and whether the participant can explain coverage. Ask what is included and what evidence supports it. |
| T07 · O · A07 · disposable only | Valid backup makes the marker disappear (4 → 3 filament records). A pre-replacement archive exists. Bad ZIP produces an error and leaves 3 records. Count restore from backup tab with no file selected. | Note what the participant expects to be replaced before activation. Ask what they would do if they needed the newer record. Archive undo is outside this card. |
| T08 · all · A08 Desktop | Locate channel choices, see Beta confirmation and leave Stable. Record understanding of Stable, RC, Beta and Alpha independently of navigation success. In the optional offline variant, error leaves the previous check state and Desktop stays usable. | First navigation action, words used to explain maturity and whether consent seemed clear. LAN absence is a moderator environment check. |
| T09 · N/O · A09 | Reach appearance/settings, reports and Inventory without URL navigation at 390×844. Business disabled and core pages reachable. Record each destination independently from Dashboard if comparing individual discovery. | Swipes, failed destinations, offscreen navigation, keyboard focus-visible and backtracking. Ask “Where would you look next?” |
| T10 · B · A10 | Reload shows €24 invoiced, €19 net received and €5 outstanding. Verify the €5 refund points to the original €24 payment. | First interpretation of summary vs detail, duplicate fields and which receipt is chosen. Compare all three ledger writes plus the original-entry selection. |
