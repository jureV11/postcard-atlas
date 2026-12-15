import Link from "next/link";
import { MeetupStats } from "@/components/MeetupStats";
import { Timeline, type TimelineEntry } from "@/components/Timeline";
import { WriteUpsToDo } from "@/components/WriteUpsToDo";
import { meetupStats } from "@/lib/meetupStats";
import { loadMeetups, mainPhoto, meetupDates, meetupFlags, meetupPlaces, photoFocus } from "@/lib/meetups";
import { loadGroupData } from "@/lib/postcards";
import { requireMember } from "@/lib/session";

// Full width (not in the narrow column), so the line runs edge to edge.
export default async function TimelinePage() {
  const { supabase, member } = await requireMember();
  const [meetups, { postcards, members, membersById }] = await Promise.all([loadMeetups(supabase), loadGroupData(supabase, member)]);

  // Only delivered, public cards count, so the badge never hints at a surprise (#95)
  const shown = new Set(postcards.filter((c) => c.status === "received" && c.is_public).map((c) => c.id));
  const entries: TimelineEntry[] = meetups.map((m) => {
    const photo = mainPhoto(m.photos);
    return {
      id: m.id,
      title: m.title,
      dates: meetupDates(m),
      startsOn: m.starts_on,
      places: meetupPlaces(m),
      flags: meetupFlags(m),
      photoUrl: photo?.url ?? null,
      photoFocus: photo ? photoFocus(photo) : "50% 50%",
      members: m.memberIds.flatMap((id) => membersById.get(id) ?? []),
      postcards: m.postcardIds.filter((id) => shown.has(id)).length,
    };
  });
  const today = new Date().toISOString().slice(0, 10);
  // Yours to write (#67): past meetups you were at, without your write-up yet
  const todo = meetups
    .filter((m) => m.starts_on <= today && m.memberIds.includes(member.id) && !m.notes.some((n) => n.member_id === member.id))
    .map((m) => ({ id: m.id, title: m.title, dates: meetupDates(m) }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Timeline</h1>
          <p className="mt-1 text-ink-soft">Every time we met up, from the first one to the next one.</p>
        </div>
        <Link href="/timeline/new" className="btn">
          + Add a meetup
        </Link>
      </div>

      {entries.length === 0 ? (
        <div className="card mx-auto max-w-4xl text-center">
          <p className="font-display text-xl font-semibold">Nothing on the line yet</p>
          <p className="mt-1 text-ink-soft">Add the first time you all met up: a trip, a weekend, a night out.</p>
          <Link href="/timeline/new" className="btn mt-4">
            Add the first meetup
          </Link>
        </div>
      ) : (
        <>
          {/* The line comes first, so it's what you see without scrolling (#82) */}
          <Timeline entries={entries} today={today} afterLine={todo.length > 0 && <WriteUpsToDo todo={todo} className="max-w-xl" />} />
          <MeetupStats stats={meetupStats(meetups, members, today)} avatars={membersById} />
        </>
      )}
    </div>
  );
}
