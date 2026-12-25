const TRUST_CARDS = [
  {
    n: "01",
    title: "Evidence, not claims",
    body: 'Every line names its source and its date. Nobody is called "verified".',
  },
  {
    n: "02",
    title: "Fair by design",
    body: "Your skills score never uses disability. Needs only show how a job supports you.",
  },
  {
    n: "03",
    title: "Private by default",
    body: "Your needs stay with you unless you choose to share them when you apply.",
  },
] as const;

/** The three promises, numbered, on quiet cards. */
export function HomeTrust() {
  return (
    <section
      aria-labelledby="home-trust-heading"
      data-home-trust="true"
      className="mx-auto mt-14 max-w-[1344px] px-5 sm:px-12 md:mt-20"
    >
      <h2
        id="home-trust-heading"
        className="mx-auto max-w-3xl text-balance text-center font-display text-3xl font-semibold leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl lg:text-[52px]"
      >
        Built so the job proves itself, not the candidate.
      </h2>
      <div className="mt-8 grid gap-5 md:grid-cols-2 lg:mt-10 lg:grid-cols-3">
        {TRUST_CARDS.map((card) => (
          <article
            key={card.n}
            data-trust-card={card.n}
            className="rounded-[32px] border border-border bg-card p-7 text-foreground shadow-[0_14px_32px_color-mix(in_oklab,var(--color-foreground)_6%,transparent)] lg:p-8"
          >
            <p
              aria-hidden="true"
              className="home-num font-display text-5xl font-medium leading-none lg:text-6xl"
            >
              {card.n}
            </p>
            <h3 className="mt-4 font-display text-2xl font-semibold lg:text-[28px]">
              {card.title}
            </h3>
            <p className="mt-2.5 text-base leading-[1.55] text-muted-foreground lg:text-[17px]">
              {card.body}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
