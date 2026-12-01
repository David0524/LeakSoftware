"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useChoice } from "./sheet";

// Call and Text on a computer before the shop's number works (owner, 2026-12-01, after a shop
// owner's video: the browser asked to open a "tel link", then the Mac's Messages opened empty).
// Until the company number is active, the website's call and text buttons are tel: and sms:
// links, which a phone hands to its own Phone and Messages apps as expected. A computer can't
// do that well, so there they explain what's missing and lead to Settings › Phone and Texting.
// Phones (the mobile website and both apps) keep handing off to the phone's own apps.

export type CompanyLineState = "active" | "registering" | "none";

/** A computer: a mouse or trackpad that hovers (a phone or tablet held in the hand doesn't). */
function onComputer(): boolean {
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export function ComputerTexting({
  line,
  isManager,
}: {
  line: CompanyLineState;
  isManager: boolean;
}) {
  const router = useRouter();
  const [choose, chooseSheet] = useChoice<"setup" | "open">();

  useEffect(() => {
    if (line === "active") return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]");
      const href = link?.getAttribute("href") ?? "";
      const kind = href.startsWith("sms:") ? "text" : href.startsWith("tel:") ? "call" : null;
      if (!kind || !onComputer()) return;
      e.preventDefault();
      const registering = line === "registering";
      const message = registering
        ? "Your shop’s number is being registered with the phone companies. Texts and calls from Sundeck Pro start once it’s approved. Until then, use your phone."
        : `Once your shop’s number is registered, texts and calls go out from it right here, and replies come back to Messages. ${isManager ? "Until then, use your phone." : "Ask an owner to set it up. Until then, use your phone."}`;
      void choose({
        title:
          kind === "text"
            ? "Texting from Sundeck Pro isn’t set up yet"
            : "Calling from Sundeck Pro isn’t set up yet",
        message,
        choices: [
          ...(isManager
            ? [{ key: "setup" as const, label: registering ? "See Status" : "Set Up Texting" }]
            : []),
          {
            key: "open" as const,
            label: kind === "text" ? "Use This Computer’s Messages" : "Use This Computer’s Phone",
          },
        ],
      }).then((pick) => {
        if (pick === "setup") router.push("/settings/phone");
        else if (pick === "open") window.location.href = href;
      });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [line, isManager, choose, router]);

  return chooseSheet;
}
