# Offline Help Center

The v1.2.0 Help Center is part of the shared React bundle used by Desktop and
Self-Hosted. Content is compiled with the release. Search and article navigation
run in memory and require neither an API nor external assets.

## Registry and contribution

`apps/web/src/help/articles.js` owns the registry. Each entry has a stable
language-independent `id`, category, related article IDs and an optional
availability (`shared`, `business`, `desktop`). Each locale supplies title,
description, keywords and sections with stable IDs and plain text bodies.
Contextual definitions come directly from the existing `helpTopics` translations.
The English article is the fallback for an unsupported or missing locale.
Business articles are educational and labelled even when Business is disabled.
Desktop update guidance identifies its distribution scope.

Add or revise both EN and PT-PT content together. Preserve existing article and
section IDs in future releases, even when titles or wording change. Link to a
registry ID rather than embedding a URL. Related links navigate locally, and
`#/help/<article-id>/<section-id>` supports direct entry (for example,
`#/help/material-consumption/practice`). `overview` is the primary destination.
The seven contextual topic IDs in the shared UI catalogue resolve directly to
articles of the same ID. New topic IDs need corresponding articles and tests.

Use concise task-oriented guidance and check definitions against the domain
contracts and user documentation. React renders the content as text without
HTML interpretation. No markup or external link format is supported. Search
normalizes accents and case, requires all query terms and ranks title, keyword,
description and section matches in that order. Registry order breaks ties.

Contextual help opens a shared Modal above the source workflow. Related articles
remain inside that overlay. Closing restores focus to the trigger and the
original mounted form retains its values. Short hints remain available on hover
and focus. Rich popovers offer a Read article action.

Keep the initial article set aligned with the application version. Review content
and all stable destinations as part of release preparation; #98 expands the
user-facing documentation. Run the article registry tests, contextual help tests,
frontend build and deterministic visual catalogue when changing content or links.
