One policy per Markdown file. The file name is the slug, lowercase and hyphenated, such as `remote-work.md`, and it's served at `/policies/<slug>`.

Front matter, in YAML, is validated by `src/lib/policies.ts`, and an invalid file fails the build:

- `title`: the name shown in lists and as the page heading.
- `summary`: one sentence saying what the policy covers.
- `updated`: the date of the last change, as `YYYY-MM-DD`. Update it whenever you edit the policy.

To write the body, address the reader as "you" and keep sentences short. Start with `##` sections, since the page supplies the h1. Use lists for rules and numbered steps for procedures, and link other policies as `/policies/<slug>`. Tables don't render.
