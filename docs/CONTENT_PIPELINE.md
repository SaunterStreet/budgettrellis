# Content pipeline

Topic → brief → queued article generation → schema validation and QA → human
review → READY/PUBLISHED. Existing articles are reused when a generation job is
retried. New content, revision, sources, cost and topic state persist together.

QA validates persisted block structure, title/slug/description, minimum length,
heading hierarchy/duplicates, internal links, alt text, claim ledger and declared
calculation checks. Invalid calculations, empty expectations and non-finite inputs
block approval. Links to draft articles fail the live service's QA context.
Warnings include long excerpts/articles, empty sections, duplicate titles,
similar excerpts and generation artifacts; these are not all critical failures.
There is no minimum-two-internal-links requirement in code.

Approval reruns QA and requires every SOURCE_REQUIRED_FACT to be VERIFIED with
a source URL. Failed recurring QA and rejection of a source-required claim
withdraw article readiness/publication. Approval is serialized against article
changes. Human review remains responsible for truth, source quality and numbers
in free-form prose: only `example.check` calculations are machine-recomputed.
A CALCULATED_FACT label alone does not prove arbitrary prose correct.

`AI_TEXT_PROVIDER` explicitly selects mock or Gemini; without an override, a
configured key selects Gemini and no key selects the deterministic mock.
Metadata records provider/model/prompt/usage. Gemini errors are visible and jobs
retry with bounded backoff. Live paid requests were not made during the audit.
Unknown-model cost estimates remain null. Production seed is admin-only; demo
seeding refuses configured Gemini credentials.

Admin provides content preview, QA/source controls, approval/archive, revision
history and generation metadata. It does **not** provide a complete block editing
UI. Editing workflows require further work; do not describe preview as an editor.
