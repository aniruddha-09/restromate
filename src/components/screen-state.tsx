/** For empty, loading and error states: a blank ticket with a message. */
export function ScreenState({
  title,
  text,
  heading: Heading = "h2",
  children,
}: {
  title: string;
  text: string;
  /** "h1" when this is the whole page. */
  heading?: "h1" | "h2";
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-xs bg-paper px-5 pt-7 pb-5 shadow-ticket">
      <Heading className="text-3xl leading-none font-bold">{title}</Heading>
      <p className="mt-3 border-t border-dashed border-perforation pt-3 font-body text-base leading-normal">{text}</p>
      {children && <div className="mt-4 flex flex-col">{children}</div>}
    </div>
  );
}

export function TicketSkeleton() {
  return (
    <div className="animate-pulse bg-paper shadow-ticket" aria-hidden="true">
      <div className="h-32 border-b-2 border-ink bg-steel-light" />
      <div className="flex flex-col gap-4 p-4">
        <div className="h-6 w-4/5 bg-steel-light" />
        <div className="h-6 w-3/5 bg-steel-light" />
        <div className="h-14 bg-steel-light" />
      </div>
    </div>
  );
}

/** Stands in for a whole screen until its address is known. */
export function ScreenFallback({ label }: { label: string }) {
  return (
    <div role="status">
      <div className="h-21 bg-ink" />
      <div className="rail h-4 sm:h-6" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
