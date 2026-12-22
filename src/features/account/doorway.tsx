/** A page made of one ticket hanging from the rail, for everything before the app itself. */
export function Doorway({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <header className="bg-ink px-4 py-4 text-paper sm:px-8">
        <p className="text-4xl leading-none font-bold">Restromate</p>
      </header>
      <div className="rail relative z-10 h-4 sm:h-6" />
      <main className="mx-auto w-full max-w-md px-4 pb-16">
        <div className="bg-paper px-5 pt-8 pb-6 shadow-ticket sm:px-7">
          <h1 className="mb-5 border-b-2 border-ink pb-4 text-4xl leading-none font-bold">{title}</h1>
          {children}
        </div>
      </main>
    </>
  );
}
