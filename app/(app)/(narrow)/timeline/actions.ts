"use server";

import { rename, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { removeFiles, removeMeetupFilesOnDelete, removePendingMeetupFiles } from "@/lib/media";

import { revalidatePath } from "next/cache";
import type { City } from "@/lib/geo";
import { MAX_MEETUP_PHOTOS, MAX_STOPS, MAX_WRITE_UP } from "@/lib/meetups";
import { notifyMembers } from "@/lib/push";
import { requireMember } from "@/lib/session";
import type { MeetupPhoto } from "@/lib/types";
import { isUuid, looksLikeVideo, partPath } from "@/lib/videoFiles";
import { queueVideo } from "@/lib/videoJobs";

type Result = { error?: string };

export type MeetupInput = {
  id?: string;
  title: string;
  startsOn: string;
  endsOn: string | null;
  places: City[]; // in the order you went; the first is the meetup's own city
  memberIds: string[];
  postcardIds: string[]; // the postcards about it (#95)
  flagCodes: string[]; // countries whose flags it shows (#65); empty = the first place's
  hadFlags: boolean; // it had flags picked before, so an empty list has to be saved to clear them
};

/** Add a meetup, or change one (anyone in the group may). Returns its id. */
export async function saveMeetup(input: MeetupInput): Promise<Result & { id?: string }> {
  const { supabase, member } = await requireMember();
  const title = input.title.trim();
  if (!title) return { error: "Give the meetup a name." };
  if (input.endsOn && input.endsOn < input.startsOn) return { error: "It can't end before it starts." };
  if (new Set(input.memberIds).size < 2) return { error: "Add who else was there: a meetup needs at least two people." };
  if (input.places.length > MAX_STOPS + 1) return { error: `A trip can have up to ${MAX_STOPS + 1} places.` };

  const postcardIds = [...new Set(input.postcardIds)];
  const [first, ...rest] = input.places;
  const fields = {
    title,
    starts_on: input.startsOn,
    ends_on: input.endsOn || null,
    city: first?.name ?? null,
    country: first?.country ?? null,
    country_code: first?.countryCode ?? null,
    lat: first?.lat ?? null,
    lng: first?.lng ?? null,
    stops: rest.map(({ name, country, countryCode, lat, lng }) => ({ name, country, countryCode, lat, lng })),
    // The first card stays here too, for a page still on the old version (before #95)
    postcard_id: postcardIds[0] ?? null,
  };
  // Only countries on the trip, once each. Sent only when there's something to save, so
  // meetups still save on a database that hasn't had migration 0026 yet.
  const countries = new Set(input.places.map((p) => p.countryCode));
  const flagCodes = [...new Set(input.flagCodes)].filter((c) => countries.has(c));
  const row = flagCodes.length || input.hadFlags ? { ...fields, flag_codes: flagCodes } : fields;
  const friendly = (message: string) =>
    message.includes("flag_codes") ? "Picking flags needs a small database update first (migration 0026)." : message;

  let id = input.id;
  if (id) {
    const { error } = await supabase.from("meetups").update(row).eq("id", id);
    if (error) return { error: friendly(error.message) };
  } else {
    const { data, error } = await supabase
      .from("meetups")
      .insert({ ...row, group_id: member.group_id, created_by: member.id })
      .select("id")
      .single();
    if (error) return { error: friendly(error.message) };
    id = data.id as string;
  }

  // Who was there: only add and remove the changes, so people already on it
  // don't get another "you were added" in their inbox
  const { data: rows } = await supabase.from("meetup_members").select("member_id").eq("meetup_id", id);
  const before = new Set((rows ?? []).map((r) => r.member_id as string));
  const removed = [...before].filter((m) => !input.memberIds.includes(m));
  const added = input.memberIds.filter((m) => !before.has(m));
  if (removed.length) {
    const { error } = await supabase.from("meetup_members").delete().eq("meetup_id", id).in("member_id", removed);
    if (error) return { error: error.message, id };
  }
  if (added.length) {
    const { error } = await supabase.from("meetup_members").insert(added.map((member_id) => ({ meetup_id: id, member_id })));
    if (error) return { error: error.message, id };
  }
  // The postcards about it: only the changes, like who was there
  const { data: linked, error: linkError } = await supabase.from("meetup_postcards").select("postcard_id").eq("meetup_id", id);
  if (linkError) {
    // Before migration 0032 only one card fits, in meetups.postcard_id (saved above)
    if (postcardIds.length > 1) return { error: "Linking more than one postcard needs a small database update first (migration 0032).", id };
  } else {
    const had = new Set((linked ?? []).map((r) => r.postcard_id as string));
    const unlinked = [...had].filter((c) => !postcardIds.includes(c));
    const toLink = postcardIds.filter((c) => !had.has(c));
    if (unlinked.length) {
      const { error } = await supabase.from("meetup_postcards").delete().eq("meetup_id", id).in("postcard_id", unlinked);
      if (error) return { error: error.message, id };
    }
    if (toLink.length) {
      const { error } = await supabase.from("meetup_postcards").insert(toLink.map((postcard_id) => ({ meetup_id: id, postcard_id })));
      if (error) return { error: error.message, id };
    }
  }

  // The inbox message comes from the database; a phone notification too, if they're on
  const others = added.filter((m) => m !== member.id);
  if (others.length)
    await notifyMembers(supabase, others, {
      title: "🗓️ You're on the timeline",
      body: `${member.display_name} added you to ${title}.`,
      url: `/timeline/${id}`,
      tag: `meetup-${id}`,
    });

  revalidatePath("/timeline", "layout");
  return { id };
}

/** Only whoever added a meetup can delete it (the database checks). Its photos go too. */
export async function deleteMeetup(id: string): Promise<Result> {
  const { supabase, member } = await requireMember();
  const { data: meetup } = await supabase.from("meetups").select("created_by").eq("id", id).single();
  if (!meetup || meetup.created_by !== member.id) return { error: "Only the person who added this meetup can delete it." };

  // "*" so it works before and after 0028 (a video's still image goes too)
  const { data: photos } = await supabase.from("meetup_photos").select("*").eq("meetup_id", id);
  const paths = ((photos ?? []) as MeetupPhoto[]).flatMap((p) => [p.path, p.poster_path ?? null].filter((x): x is string => !!x));
  if (paths.length) await removeMeetupFilesOnDelete(supabase, id, paths);

  const { error } = await supabase.from("meetups").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/timeline", "layout");
  return {};
}

/** Save photos already uploaded to storage. The first becomes the main one if there isn't one yet. */
export async function addMeetupPhotos(meetupId: string, paths: string[]): Promise<Result> {
  const { supabase, member } = await requireMember();
  const { data: existing } = await supabase.from("meetup_photos").select("is_main, position").eq("meetup_id", meetupId);
  const hasMain = !!existing?.some((p) => p.is_main);
  const after = Math.max(-1, ...(existing ?? []).map((p) => (p.position as number | null) ?? 0)) + 1; // new ones go at the end
  const { error } = await supabase.from("meetup_photos").insert(
    paths.map((path, i) => ({ meetup_id: meetupId, path, uploaded_by: member.id, is_main: !hasMain && i === 0, position: after + i })),
  );
  if (error) {
    await removePendingMeetupFiles(supabase, paths); // don't leave orphaned files
    return { error: error.message.includes("up to 50") ? `A meetup can have up to ${MAX_MEETUP_PHOTOS} photos.` : error.message };
  }
  revalidatePath("/timeline", "layout");
  return {};
}

/**
 * A video whose pieces have all arrived (`app/api/videos/…`): add it to the meetup's
 * gallery, "getting ready" until the server has converted it (#55). Goes at the end.
 */
export async function addMeetupVideo(meetupId: string, uploadId: string): Promise<Result> {
  const { supabase, member } = await requireMember();
  if (!isUuid(meetupId) || !isUuid(uploadId) || !member.user_id) return { error: "That upload didn't work. Try again." };
  const { data: meetup } = await supabase.from("meetups").select("group_id").eq("id", meetupId).maybeSingle();
  if (!meetup) return { error: "That meetup is gone." };

  const part = partPath(meetupId, uploadId);
  const size = await stat(part).then((s) => s.size).catch(() => 0);
  if (!size) return { error: "That upload didn't arrive. Try again." };
  if (!(await looksLikeVideo(part))) {
    await unlink(part).catch(() => {});
    return { error: "That doesn't look like a video. Try an MP4 or MOV from your phone." };
  }

  const { data: existing } = await supabase.from("meetup_photos").select("position").eq("meetup_id", meetupId);
  const after = Math.max(-1, ...(existing ?? []).map((p) => (p.position as number | null) ?? 0)) + 1;
  const base = `${meetup.group_id}/${meetupId}/${uploadId}`;
  const { data: added, error } = await supabase
    .from("meetup_photos")
    .insert({
      meetup_id: meetupId,
      path: `${base}.mp4`,
      poster_path: `${base}.jpg`,
      kind: "video",
      video_status: "processing",
      uploaded_by: member.id,
      is_main: false,
      position: after,
    })
    .select("id")
    .single();
  if (error) {
    await unlink(part).catch(() => {});
    if (/kind|poster_path|video_status/.test(error.message)) return { error: "Videos need a small database update first (migration 0028)." };
    return { error: error.message.includes("up to 50") ? `A meetup can have up to ${MAX_MEETUP_PHOTOS} photos and videos.` : error.message };
  }

  // Out of the way of new pieces, then into the converter's queue
  const source = path.join(path.dirname(part), `${uploadId}.source`);
  await rename(part, source);
  await queueVideo({ photoId: added.id as string, userId: member.user_id!, source, video: `${base}.mp4`, poster: `${base}.jpg` });
  revalidatePath("/timeline", "layout");
  return {};
}

export async function setMainPhoto(meetupId: string, photoId: string): Promise<Result> {
  const { supabase } = await requireMember();
  const { data: chosen } = await supabase.from("meetup_photos").select("*").eq("id", photoId).maybeSingle();
  if ((chosen as MeetupPhoto | null)?.kind === "video") return { error: "The main photo has to be a photo, not a video." };
  // One main photo per meetup: clear the old one first
  const { error: clearError } = await supabase.from("meetup_photos").update({ is_main: false }).eq("meetup_id", meetupId).eq("is_main", true);
  if (clearError) return { error: clearError.message };
  const { error } = await supabase.from("meetup_photos").update({ is_main: true }).eq("id", photoId).eq("meetup_id", meetupId);
  if (error) return { error: error.message };
  revalidatePath("/timeline", "layout");
  return {};
}

/** Whoever added the photo, or anyone who was there, may remove it. */
export async function removeMeetupPhoto(photoId: string): Promise<Result> {
  const { supabase } = await requireMember();
  const { data: row } = await supabase.from("meetup_photos").select("*").eq("id", photoId).maybeSingle();
  const photo = row as MeetupPhoto | null;
  if (!photo) return { error: "That photo is already gone." };

  // The files first: the database checks the photo's row to allow it. A video's still
  // image goes with it; one still converting has no files yet, and the converter
  // drops what it made once it finds the row gone.
  const removed = await removeFiles(supabase, "meetups", [photo.path, photo.poster_path ?? null].filter((x): x is string => !!x));
  if (!removed) return { error: "Only whoever added this photo, or someone who was there, can remove it." };

  const { error } = await supabase.from("meetup_photos").delete().eq("id", photoId);
  if (error) return { error: error.message };

  // Keep a main photo if there are any left
  if (photo.is_main) {
    const { data: rest } = await supabase
      .from("meetup_photos")
      .select("*")
      .eq("meetup_id", photo.meetup_id)
      .order("position", { nullsFirst: true })
      .order("created_at");
    const next = ((rest ?? []) as MeetupPhoto[]).find((p) => p.kind !== "video"); // never a video
    if (next) await supabase.from("meetup_photos").update({ is_main: true }).eq("id", next.id);
  }
  revalidatePath("/timeline", "layout");
  return {};
}

/** Move a photo one place earlier (-1) or later (1). Anyone in the group may. */
export async function moveMeetupPhoto(meetupId: string, photoId: string, step: -1 | 1): Promise<Result> {
  const { supabase } = await requireMember();
  const { data } = await supabase.from("meetup_photos").select("id, position, created_at").eq("meetup_id", meetupId);
  const photos = ((data ?? []) as { id: string; position: number | null; created_at: string }[]).sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0) || a.created_at.localeCompare(b.created_at),
  );
  const from = photos.findIndex((p) => p.id === photoId);
  const to = from + step;
  if (from === -1 || to < 0 || to >= photos.length) return {};
  [photos[from], photos[to]] = [photos[to], photos[from]];
  // Number them 0, 1, 2… again, saving only the ones that changed
  const changed = photos.map((p, i) => ({ ...p, i })).filter((p) => p.position !== p.i);
  for (const p of changed) {
    const { error } = await supabase.from("meetup_photos").update({ position: p.i }).eq("id", p.id);
    if (error) return { error: error.message };
  }
  revalidatePath("/timeline", "layout");
  return {};
}

/** Put the photos in this order (dragged into place). Any added meanwhile go at the end. */
export async function reorderMeetupPhotos(meetupId: string, ids: string[]): Promise<Result> {
  const { supabase } = await requireMember();
  const { data } = await supabase.from("meetup_photos").select("id, position, created_at").eq("meetup_id", meetupId);
  const photos = ((data ?? []) as { id: string; position: number | null; created_at: string }[]).sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0) || a.created_at.localeCompare(b.created_at),
  );
  const rank = new Map(ids.map((id, i) => [id, i]));
  const key = (p: (typeof photos)[number]) => rank.get(p.id) ?? ids.length + photos.indexOf(p);
  const ordered = [...photos].sort((a, b) => key(a) - key(b));
  // Number them 0, 1, 2… again, saving only the ones that changed
  const changed = ordered.map((p, i) => ({ ...p, i })).filter((p) => p.position !== p.i);
  for (const p of changed) {
    const { error } = await supabase.from("meetup_photos").update({ position: p.i }).eq("id", p.id);
    if (error) return { error: error.message };
  }
  revalidatePath("/timeline", "layout");
  return {};
}

/** A short caption under a photo; empty takes it off. */
export async function setPhotoCaption(photoId: string, caption: string): Promise<Result> {
  const { supabase } = await requireMember();
  const text = caption.trim();
  if (text.length > 300) return { error: "Keep it short: under 300 characters." };
  const { error } = await supabase.from("meetup_photos").update({ caption: text || null }).eq("id", photoId);
  if (error) return { error: error.message };
  revalidatePath("/timeline", "layout");
  return {};
}

/** Which part of a photo shows where it's cropped (the timeline), in % across and down. */
export async function setPhotoFocus(photoId: string, x: number, y: number): Promise<Result> {
  const { supabase } = await requireMember();
  const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)));
  const { error } = await supabase.from("meetup_photos").update({ focus_x: clamp(x), focus_y: clamp(y) }).eq("id", photoId);
  if (error) return { error: error.message };
  revalidatePath("/timeline", "layout");
  return {};
}

/** Your own write-up of a meetup: one each, signed with your name. Empty deletes it. */
export async function saveMeetupNote(meetupId: string, body: string): Promise<Result> {
  const { supabase, member } = await requireMember();
  const text = body.trim();
  if (text.length > MAX_WRITE_UP)
    return { error: `That's a bit long: keep it under ${MAX_WRITE_UP.toLocaleString("en")} characters.` };
  const { error } = text
    ? await supabase
        .from("meetup_notes")
        .upsert(
          { meetup_id: meetupId, member_id: member.id, body: text, updated_at: new Date().toISOString() },
          { onConflict: "meetup_id,member_id" },
        )
    : await supabase.from("meetup_notes").delete().eq("meetup_id", meetupId).eq("member_id", member.id);
  if (error) return { error: error.message };
  revalidatePath("/timeline", "layout");
  return {};
}
