/**
 * A video on a report (owner, 2026-12-04: "videos also don't show up on the report"): plays in
 * the page, with the system controls. The PDF can't play one, so it shows a plain card saying
 * where to watch it instead.
 */
export function ReportVideo({
  url,
  label,
  className,
}: {
  url: string;
  /** "Video of Main drain", for screen readers. */
  label: string;
  className?: string;
}) {
  return (
    <>
      <video
        // #t=0.1: Safari shows the first frame instead of a black box before Play.
        src={`${url}#t=0.1`}
        controls
        playsInline
        preload="metadata"
        aria-label={label}
        className={`w-full bg-navy object-contain print:hidden ${className ?? ""}`}
      />
      <div
        className={`hidden items-center justify-center bg-bg p-4 text-center text-[0.9375rem] print:flex ${className ?? ""}`}
      >
        Video. Watch it in the online report.
      </div>
    </>
  );
}

/** "Photos", "Videos", or "Photos and Videos", for what the section holds. */
export function photosTitle(media: { kind: string }[]): string {
  const videos = media.some((m) => m.kind === "video");
  const photos = media.some((m) => m.kind !== "video");
  return videos ? (photos ? "Photos and Videos" : "Videos") : "Photos";
}
