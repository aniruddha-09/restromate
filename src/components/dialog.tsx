"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { Icon } from "./icon";

/** A sheet from the bottom on a phone, a centred ticket on anything wider. Render it only while open. */
export function Dialog({
  title,
  onClose,
  wide = false,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // A layout effect closes it while it is still on the page, which hands focus back to
  // whatever opened it.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={`mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-none overflow-y-auto bg-paper text-ink shadow-ticket transition duration-200 ease-out backdrop:bg-ink/60 backdrop:transition-opacity backdrop:duration-200 starting:translate-y-10 starting:opacity-0 starting:backdrop:opacity-0 sm:my-auto ${wide ? "sm:max-w-4xl" : "sm:max-w-md"}`}
    >
      <div className="p-5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-3xl leading-tight font-bold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center text-2xl">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
