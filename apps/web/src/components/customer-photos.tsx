"use client";

import {
  CUSTOMER_PHOTOS_EMPTY,
  CUSTOMER_PHOTOS_FIRST,
  CUSTOMER_PHOTOS_OPEN_JOB,
  CUSTOMER_PHOTOS_TITLE,
  customerPhotoDate,
  customerPhotoGroups,
  customerPhotoJob,
  parseMarkup,
  showAllPhotos,
  type CustomerPhoto,
} from "@leakbook/core";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MarkupOverlay } from "./markup";
import { Sheet } from "./sheet";
import { ButtonLink, Grouped, Row } from "./ui";

/**
 * A customer's page › Photos (owner, 2026-12-21): every photo from their jobs, newest first,
 * under its date and its job. The date row opens the job; a photo opens larger in a sheet.
 */
export function CustomerPhotosList({
  photos,
  timeZone,
}: {
  photos: CustomerPhoto[];
  timeZone: string;
}) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<CustomerPhoto | null>(null);
  const [viewing, setViewing] = useState(false);
  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const groups = customerPhotoGroups(photos, timeZone, all ? undefined : CUSTOMER_PHOTOS_FIRST);
  return (
    <>
      <Grouped title={CUSTOMER_PHOTOS_TITLE}>
        {photos.length === 0 ? (
          <Row label={<span className="text-text-muted">{CUSTOMER_PHOTOS_EMPTY}</span>} />
        ) : null}
        {groups.map((g) => (
          <li key={g.key} data-testid="customer-photos-day">
            <Link
              href={`/jobs/${g.job_id}`}
              className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 hover:bg-text/[0.03] active:bg-text/[0.06]"
            >
              <span className="font-semibold">{g.date}</span>
              <span className="text-right text-[0.9375rem] text-link">{g.job}</span>
            </Link>
            <ul className="grid grid-cols-4 gap-2 px-4 pb-4 sm:grid-cols-6 lg:grid-cols-8">
              {g.photo_ids.map((id) => {
                const p = byId.get(id)!;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      aria-label={`Photo, ${g.date}, ${g.job}${p.caption ? `, ${p.caption}` : ""}`}
                      onClick={() => {
                        setOpen(p);
                        setViewing(true);
                      }}
                      className="relative block aspect-square w-full overflow-hidden rounded-[10px] bg-navy"
                    >
                      {p.url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- signed storage URL
                        <img
                          src={p.url}
                          alt=""
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
        {!all && photos.length > CUSTOMER_PHOTOS_FIRST ? (
          <li>
            <button
              type="button"
              onClick={() => setAll(true)}
              className="flex min-h-11 w-full items-center px-4 py-2.5 text-left text-link hover:bg-text/[0.03] active:bg-text/[0.06]"
            >
              {showAllPhotos(photos.length)}
            </button>
          </li>
        ) : null}
      </Grouped>
      <Sheet
        open={viewing}
        onClose={() => setViewing(false)}
        title={open ? customerPhotoDate(open.taken_at, timeZone) : ""}
        doneOnly
        wide
      >
        {open ? <Viewer photo={open} /> : null}
      </Sheet>
    </>
  );
}

function Viewer({ photo }: { photo: CustomerPhoto }) {
  const [failed, setFailed] = useState(false);
  const width = photo.width ?? 4;
  const height = photo.height ?? 3;
  return (
    <div className="space-y-4">
      {photo.url && !failed ? (
        <div
          className="relative mx-auto overflow-hidden rounded-[10px] bg-navy"
          style={{
            aspectRatio: `${width} / ${height}`,
            maxWidth: `calc(60vh * ${width / height})`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
          <img
            src={photo.url}
            alt={photo.caption ?? `Photo from ${customerPhotoJob(photo)}`}
            className="h-full w-full object-contain"
            onError={() => setFailed(true)}
          />
          <MarkupOverlay shapes={parseMarkup(photo.markup).shapes} width={width} height={height} />
        </div>
      ) : (
        <p className="py-10 text-center text-text-muted">Couldn’t load this photo.</p>
      )}
      <div>
        <p className="font-semibold">{customerPhotoJob(photo)}</p>
        {photo.caption ? <p className="mt-1">{photo.caption}</p> : null}
      </div>
      <ButtonLink kind="secondary" href={`/jobs/${photo.job_id}`}>
        {CUSTOMER_PHOTOS_OPEN_JOB}
      </ButtonLink>
    </div>
  );
}
