"use client";

import { useEffect } from "react";
import { useApp } from "@/store/provider";
import { Button } from "./button";
import { Icon } from "./icon";

const VISIBLE_FOR = 8_000;

export function NoticeBar() {
  const notice = useApp((s) => s.notice);
  const undoLast = useApp((s) => s.undoLast);
  const dismiss = useApp((s) => s.dismissNotice);

  // Problems stay until someone closes them.
  useEffect(() => {
    if (!notice || notice.tone === "problem") return;
    const timer = setTimeout(dismiss, VISIBLE_FOR);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed print:hidden inset-x-4 bottom-(--notice-bottom) z-50 flex justify-center">
      {notice && (
        <div
          key={notice.id}
          className={`pointer-events-auto flex max-w-xl items-center gap-3 rounded-control border-2 transition duration-200 starting:translate-y-6 starting:opacity-0 border-paper py-1.5 pr-1.5 pl-4 text-paper shadow-ticket ${notice.tone === "problem" ? "bg-tomato" : "bg-ink"}`}
        >
          {notice.tone === "problem" && <Icon name="alert" />}
          <p className="py-2">{notice.text}</p>
          {notice.canUndo && (
            <Button look="onDark" onClick={undoLast}>
              <Icon name="undo" />
              Undo
            </Button>
          )}
          <button type="button" aria-label="Close message" onClick={dismiss} className="grid size-11 shrink-0 place-items-center">
            <Icon name="close" />
          </button>
        </div>
      )}
    </div>
  );
}
