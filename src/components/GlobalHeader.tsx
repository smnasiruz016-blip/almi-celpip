// AlmiCELPIP header. RR-398: on top, the AlmiWorld family bar (logo + Home to almiworld.com, and the same menus as almiworld.com)
// from the one generated kit; under it AlmiCELPIP's own wordmark, Practice, Log in and its own button. The old family strip (with its
// eBooks and WordPress links) is gone.

import Link from "next/link";
import { AlmiWorldBar } from "@/components/almiworld/AlmiWorldBar";
import { HeaderAuthNav } from "./HeaderAuthNav";
import { HeaderMobileMenu } from "./HeaderMobileMenu";

// RR-452: the links depend on sign-in state (Log in vs Account), so they live in the client pieces HeaderAuthNav and
// HeaderMobileMenu (lists in header-nav.ts). This shell stays a static server component, so the marketing pages stay static.

export function GlobalHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-almi-bg-peach bg-almi-bg/95 backdrop-blur">
      <AlmiWorldBar />
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          href="/"
          aria-label="AlmiCELPIP home"
          className="inline-flex shrink-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-almi-coral focus-visible:ring-offset-2 focus-visible:ring-offset-almi-bg"
        >
          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-lg bg-almi-coral text-lg font-bold text-white">A</span>
          <span className="text-xl font-semibold tracking-tight text-almi-ink">AlmiCELPIP</span>
        </Link>

        {/* Desktop: AlmiCELPIP's own actions (the family menus are in the AlmiWorld bar above). */}
        <div className="hidden flex-1 flex-col items-end gap-2 lg:flex">
          <HeaderAuthNav />
        </div>

        <div className="lg:hidden">
          <HeaderMobileMenu />
        </div>
      </div>
    </header>
  );
}
