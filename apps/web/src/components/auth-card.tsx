import type { ReactNode } from "react";
import { Bone } from "./page-skeleton";

/**
 * Sign In, Sign Up, setup, and invite: an iOS form straight on the grouped gray page, with the
 * fields as one inset grouped block (white on gray, so no card around them), in a centered
 * column. Phones show the Sundeck Pro mark above it (the brand moment); wider screens have it
 * in the header.
 */
export function AuthCard({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex flex-1 items-start justify-center px-4 pt-8 pb-12 sm:py-12">
      <div className="w-full max-w-md">
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG */}
        <img
          src="/sundeck-mark.svg"
          alt=""
          width={48}
          height={70}
          className="mx-auto mb-4 sm:hidden"
        />
        <h1 className="font-display text-[2.125rem] leading-tight font-extrabold max-sm:text-center sm:text-3xl">
          {title}
        </h1>
        {intro ? (
          <div className="mt-2 text-text-muted max-sm:px-2 max-sm:text-center">{intro}</div>
        ) : null}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

/** A sign-in form while it loads: two fields and the button, as gray shapes (no spinner). */
export function FormSkeleton() {
  return (
    <div className="h-64 space-y-4 pt-1" aria-busy="true">
      <p className="sr-only" role="status">
        Loading…
      </p>
      {/* The fields' grouped block: two 44 pt rows. */}
      <Bone className="h-[5.5rem] w-full rounded-xl" />
      <Bone className="h-12 w-full" />
    </div>
  );
}
