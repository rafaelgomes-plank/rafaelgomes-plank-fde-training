const capabilities = [
  {
    title: "Answers with sources",
    description:
      "Every answer cites the policy or knowledge base article it came from, so anyone can check it.",
  },
  {
    title: "Changes wait for approval",
    planned: true,
    description:
      "WorkBot drafts updates in your CRM, ticketing and ERP, and nothing changes until a person approves it.",
  },
  {
    title: "Hands off to a person",
    planned: true,
    description:
      "When it can't resolve something, it brings in a person and passes on the full context.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-16 px-6 py-24 sm:px-12">
      <div className="flex max-w-3xl flex-col gap-6">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          WorkBot
        </h1>
        <p className="text-xl leading-9 text-muted-foreground">
          WorkBot is an AI assistant that answers your employees and customers
          from your company&apos;s knowledge base and policies. Doing the work
          in the systems you already use is planned.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-3">
        {capabilities.map(({ title, description, planned }) => (
          <li
            key={title}
            className="flex flex-col gap-2 rounded-xl border border-border bg-card p-6"
          >
            <h2 className="text-lg font-semibold">{title}</h2>
            {planned && (
              <span className="self-start rounded-full border border-border px-2 text-sm text-muted-foreground">
                Planned
              </span>
            )}
            <p className="leading-7 text-muted-foreground">{description}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
