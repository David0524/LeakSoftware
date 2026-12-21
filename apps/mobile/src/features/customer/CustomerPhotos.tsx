import {
  CUSTOMER_PHOTOS_EMPTY,
  CUSTOMER_PHOTOS_FIRST,
  CUSTOMER_PHOTOS_OFFLINE,
  CUSTOMER_PHOTOS_OPEN_JOB,
  CUSTOMER_PHOTOS_TITLE,
  customerPhotoDate,
  customerPhotoGroups,
  customerPhotoJob,
  parseMarkup,
  showAllPhotos,
  type CustomerPhoto,
  type Media,
} from "@leakbook/core";
import { router } from "expo-router";
import { useState } from "react";
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useCustomerPhotos } from "../../data/customerPhotos";
import { localMediaUri } from "../../lib/media";
import { useCompany } from "../../state/session";
import { Button, Group, ListRow, Section, T } from "../../ui/components";
import { MarkupLayer } from "../../ui/MarkupLayer";
import { ModalSheet } from "../../ui/ModalSheet";
import { color, face, minTap, space } from "../../ui/theme";

/** Photos to a row, as the capture thumbnails (features/media Thumbs). */
const PER_ROW = 4;

/**
 * A customer's page › Photos (owner, 2026-12-21), as the website's components/customer-photos:
 * every photo from their jobs, newest first, under its date and its job. The date row opens the
 * job when it's on this phone; a photo opens larger in a sheet.
 */
export function CustomerPhotos({ customerId }: { customerId: string }) {
  const company = useCompany();
  const { photos, media, jobIds, loading, offline } = useCustomerPhotos(company.id, customerId);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<CustomerPhoto | null>(null);
  const [viewing, setViewing] = useState(false);
  const byId = new Map(photos.map((p) => [p.id, p]));
  const groups = customerPhotoGroups(
    photos,
    company.timezone,
    all ? undefined : CUSTOMER_PHOTOS_FIRST,
  );
  // Nothing to say until the server answers.
  if (loading && photos.length === 0) return null;
  const openJob = (id: string) => router.push(`/jobs/${id}`);
  return (
    <>
      <Section title={CUSTOMER_PHOTOS_TITLE} footer={offline ? CUSTOMER_PHOTOS_OFFLINE : undefined}>
        <Group>
          {photos.length === 0 ? (
            <ListRow>
              <T muted>{CUSTOMER_PHOTOS_EMPTY}</T>
            </ListRow>
          ) : null}
          {groups.map((g) => {
            const here = jobIds.has(g.job_id);
            return (
              <View key={g.key}>
                <Pressable
                  accessibilityRole={here ? "button" : undefined}
                  accessibilityLabel={`${g.date}, ${g.job}`}
                  accessibilityHint={here ? "Opens the job" : undefined}
                  disabled={!here}
                  onPress={() => openJob(g.job_id)}
                  style={({ pressed }) => [
                    styles.day,
                    pressed && { backgroundColor: color.rowPressed },
                  ]}
                >
                  <T style={face.semiBold}>{g.date}</T>
                  <T
                    variant="secondary"
                    muted={!here}
                    style={[styles.job, here && { color: color.link }]}
                  >
                    {g.job}
                  </T>
                </Pressable>
                <Grid
                  photos={g.photo_ids.map((id) => byId.get(id)!)}
                  media={media}
                  label={`${g.date}, ${g.job}`}
                  onOpen={(p) => {
                    setOpen(p);
                    setViewing(true);
                  }}
                />
              </View>
            );
          })}
          {!all && photos.length > CUSTOMER_PHOTOS_FIRST ? (
            <ListRow
              title={showAllPhotos(photos.length)}
              tone="link"
              onPress={() => setAll(true)}
            />
          ) : null}
        </Group>
      </Section>
      <ModalSheet
        visible={viewing}
        onClose={() => setViewing(false)}
        title={open ? customerPhotoDate(open.taken_at, company.timezone) : ""}
        cancel="Close"
      >
        {open ? (
          <Viewer
            photo={open}
            uri={fileOf(open, media)}
            onOpenJob={
              jobIds.has(open.job_id)
                ? () => {
                    setViewing(false);
                    openJob(open.job_id);
                  }
                : undefined
            }
          />
        ) : null}
      </ModalSheet>
    </>
  );
}

/** The file on this phone, else the server's link. */
function fileOf(p: CustomerPhoto, media: Map<string, Media>): string | null {
  const row = media.get(p.id);
  return (row ? localMediaUri(row.id, row.mime_type) : null) ?? p.url;
}

function Grid({
  photos,
  media,
  label,
  onOpen,
}: {
  photos: CustomerPhoto[];
  media: Map<string, Media>;
  label: string;
  onOpen: (p: CustomerPhoto) => void;
}) {
  const [width, setWidth] = useState(0);
  const size = width > 0 ? Math.floor((width - space["2"] * (PER_ROW - 1)) / PER_ROW) : 0;
  return (
    <View style={styles.inset}>
      <View style={styles.grid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {size > 0
          ? photos.map((p) => {
              const uri = fileOf(p, media);
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Photo, ${label}${p.caption ? `, ${p.caption}` : ""}`}
                  onPress={() => onOpen(p)}
                  style={({ pressed }) => [
                    styles.thumb,
                    { width: size, height: size, backgroundColor: color.navy },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  {uri ? (
                    <Image
                      source={{ uri }}
                      style={{ width: size, height: size }}
                      resizeMode="cover"
                    />
                  ) : null}
                </Pressable>
              );
            })
          : null}
      </View>
    </View>
  );
}

function Viewer({
  photo,
  uri,
  onOpenJob,
}: {
  photo: CustomerPhoto;
  uri: string | null;
  onOpenJob?: () => void;
}) {
  const window = useWindowDimensions();
  const [failed, setFailed] = useState(false);
  const [room, setRoom] = useState(0);
  const w = photo.width || 4;
  const h = photo.height || 3;
  // Fitted: as wide as the sheet, at most 60% of the screen tall.
  const width = Math.min(room, (window.height * 0.6 * w) / h);
  const height = (width * h) / w;
  return (
    <View style={{ gap: space["4"] }} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      {uri && !failed ? (
        width > 0 ? (
          <View style={[styles.thumb, { width, height, alignSelf: "center" }]}>
            <Image
              source={{ uri }}
              style={{ width, height }}
              accessibilityLabel={photo.caption ?? `Photo from ${customerPhotoJob(photo)}`}
              onError={() => setFailed(true)}
            />
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <MarkupLayer
                shapes={parseMarkup(photo.markup).shapes}
                width={width}
                height={height}
                scale={width / 400}
              />
            </View>
          </View>
        ) : null
      ) : (
        <T muted style={{ textAlign: "center", paddingVertical: space["6"] }}>
          Couldn’t load this photo.
        </T>
      )}
      <View style={{ gap: space["1"] }}>
        <T style={face.semiBold}>{customerPhotoJob(photo)}</T>
        {photo.caption ? <T>{photo.caption}</T> : null}
      </View>
      {onOpenJob ? (
        <Button title={CUSTOMER_PHOTOS_OPEN_JOB} kind="secondary" onPress={onOpenJob} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  day: {
    minHeight: minTap,
    flexDirection: "row",
    alignItems: "center",
    gap: space["3"],
    paddingHorizontal: space["4"],
    paddingVertical: space["2"],
  },
  job: { flex: 1, textAlign: "right" },
  inset: { paddingHorizontal: space["4"], paddingBottom: space["4"] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space["2"] },
  thumb: { borderRadius: 10, overflow: "hidden" },
});
