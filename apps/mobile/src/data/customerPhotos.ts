import { useCallback, useEffect, useMemo, useState } from "react";
import type { CustomerPhoto, Job, Media, Property } from "@leakbook/core";
import { API_URL } from "../lib/config";
import { mergeCustomerPhotos, phoneCustomerPhotos } from "../lib/customerPhotos";
import { getServices } from "../lib/services";
import { useRows } from "./hooks";

async function load(customerId: string): Promise<CustomerPhoto[]> {
  const token = API_URL ? await getServices().sync.accessToken() : null;
  if (!token) throw new Error("signed out");
  const res = await fetch(`${API_URL}/api/customers/${customerId}/photos`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`The server said ${res.status}.`);
  return ((await res.json()) as { photos: CustomerPhoto[] }).photos;
}

/**
 * Every photo from a customer's jobs (owner, 2026-12-21). Phones keep only recent jobs, so the
 * whole list comes from the website's /api/customers/[id]/photos; the phone's own photos show
 * at once, and without a signal (`offline`), including any still waiting to upload.
 */
export function useCustomerPhotos(companyId: string, customerId: string) {
  const media = useRows<Media>("media", companyId);
  const jobs = useRows<Job>("job", companyId);
  const properties = useRows<Property>("property", companyId);
  const [server, setServer] = useState<CustomerPhoto[] | null>(null);
  const [offline, setOffline] = useState(false);
  const reload = useCallback(async () => {
    try {
      setServer(await load(customerId));
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [customerId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    void reload();
  }, [reload]);
  const local = useMemo(
    () => phoneCustomerPhotos(customerId, media, jobs, properties),
    [customerId, media, jobs, properties],
  );
  const photos = useMemo(() => mergeCustomerPhotos(local, server), [local, server]);
  return {
    photos,
    /** The phone's own rows, for a photo's file and to know which jobs open here. */
    media: useMemo(() => new Map(media.map((m) => [m.id, m])), [media]),
    jobIds: useMemo(() => new Set(jobs.filter((j) => !j.deleted_at).map((j) => j.id)), [jobs]),
    loading: !server && !offline,
    offline: offline && !server,
  };
}
