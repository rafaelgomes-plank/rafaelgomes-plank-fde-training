The company's knowledge base: one document per Markdown file, at `<section>/<slug>.md`. The slug is lowercase and hyphenated, such as `policies/remote-work.md`. After an edit, run `pnpm knowledge:index`, because search reads the index and not the files.

The sections decide who can read a document:

- `policies`: the company's rules. Employees and customers. Also served at `/policies/<slug>`.
- `faq`: answers for customers, written to them. Employees and customers.
- `manuals`: step-by-step guides for employees' work. Employees only.
- `it`: accounts, devices and tools. Employees only.
- `people`: working at the company, from the first day to the last. Employees only.

Front matter, in YAML, is validated by `src/lib/knowledge.ts`, and an invalid file fails the build:

- `title`: the name shown in lists and as the page heading.
- `owner`: the team that keeps the document right: Operations, Finance, Support or IT.
- `updated`: the date of the last change, as `YYYY-MM-DD`. Update it whenever you edit the document.
- `summary`: policies only. One sentence saying what the policy covers.

Start the body with a `##` heading and put all text under one. Each `##` section is indexed on its own and cited as `<section>/<slug>#<heading>`, and search returns only that path. So each heading must stand on its own: "Refund limits", not "Limits". Don't repeat a heading in a document, and remember that renaming one breaks its old citations.

Address the reader as "you" and keep sentences short. Use lists for rules and numbered steps for procedures. Link policies as `/policies/<slug>`, and name other documents by their title, since only policies have a page. Tables don't render. A document must agree with the policies: when they differ, the policy wins.

Keep documents short. Without a payment method, Voyage refuses more than about 31,000 characters a minute, and the first index sends every document at once, about 26,000 characters today.
