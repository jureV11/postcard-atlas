# Timeline and meetups (`/timeline`)

The times the group met up in person. Tables from `0020`, extended by `0021`–`0023` and `0026`.
Code in `components/Timeline.tsx`, `TimelineMap.tsx`, `TripMap.tsx`, `MeetupStats.tsx`,
`lib/meetups.ts`, `lib/meetupStats.ts`, `app/(app)/(narrow)/timeline/`.

## Who can do what (enforced in `0020`)

- Anyone in the group can add a meetup, change its details and add photos.
- A meetup can be deleted only by whoever added it.
- A photo can be removed by whoever added it **or anyone who was at that meetup**, so
  people can take down photos of themselves.
- Write-ups: one per person per meetup, signed, only the writer can edit or delete it.
  A write-up is dated when it was **first written** (`created_at`, which saving never
  changes). If it was edited on a later day, a small "edited <date>" follows, so adding a
  memory months later doesn't make the whole write-up look new, but changes still show.

## Limits

- At least **two people** per meetup (checked in `timeline/actions.ts`).
- Title up to 120 characters; titles show in full on the timeline (they wrap).
- Up to **50 photos and videos** per meetup together (`meetup_photo_limit()`), each with a
  caption and an order; photos also have a focus point for the main photo's crop on the timeline.
- Videos up to **500 MB** each (`lib/videoLimits.ts`), about 3–5 minutes of phone video.
- Write-ups up to **200,000 characters** (`0022`). Text is tiny; the limit only guards
  against a huge accidental paste.

## The timeline

- To scale: months and years marked, scrolls sideways (wheel, ← →), full screen width.
- Meetups close in time sit side by side with bent stalks; they only stack as a last
  resort. Faint travel doodles fill long empty stretches.
- Bent stalks never cross or run on top of each other (#77): each one in a row bends a
  little nearer the line than the one before, spread over a band past the year stamps, and
  the year stamps sit on top of any stalk that does pass them.
- Each meetup shows its main photo in a 4:3 frame, cropped around its focus point.
  **Photos in their own shape** (#81) is a switch above the line that each person turns on
  or off for themselves (remembered on that device, nothing stored): with it on, each frame
  follows its photo, so a tall photo gets a taller card and a wide one a shorter card, but
  never more than **20%** taller or shorter than 4:3, so the line doesn't look odd. What
  still doesn't fit is cropped around the focus point as usual.
- On phones it's newest first, and Timeline is in the tab bar.
- Search. Meetups can be linked to postcards about them (arrived public cards only).
  **Several cards** (#95, `0032`): sometimes more than one card is sent about the same
  meetup, so the form has "+ Add another postcard" for one more pick each (a card picked
  once isn't offered again). The links are rows in `meetup_postcards`, and the database
  only lets a delivered, public card from your own group be linked. `meetups.postcard_id`
  keeps the first one, for a page still on the old version. The meetup page lists every
  linked card, and each card's page lists every meetup it's about.
- **Postcard stamp** (#95): a meetup with postcards about it shows a small dashed ✉ stamp
  next to who was there on its timeline card (with the number when there are several).
  Only arrived, public cards count, so it never hints at a card still in the post. It isn't
  a link of its own: the whole card opens the meetup page, which links to each postcard.
- **Who was there** (#66): everyone who has been at a meetup, as avatar chips (most
  meetups first; scrolls sideways on its own on phones). Tap people to show only the
  meetups they were **all** at, on the line, in the search and on the map; with two or
  more picked, a switch chooses **Anyone else too** or **Just them** (nobody else there).
  "Show everyone" clears it. Hidden when only two people have ever met up. The stats
  underneath stay the whole group's.
- **Write-ups to do** (#67): under the line, above the map (#82: the line is what you see
  first, without scrolling), the past meetups (started by today) you were
  tagged in and haven't written about yet, newest first, each linking to its write-ups.
  Only you see your own list (it's worked out from your write-ups, nothing is stored) and
  one leaves it as soon as you save a write-up. Meetups still to come never show. The Atlas
  shows the three newest between the leaderboard and the latest arrivals (#69). No inbox message or notification: it's a
  reminder you look at, not a nudge.

## Trips (`0023`)

A meetup can go through several places in order (Beijing → Xi'an → Shanghai). The
meetup's own city, country and coordinates stay the **first** place, so older meetups are
unchanged; `stops` holds the places after it. Cards, the timeline map and the places
stat count every stop.

**Flags (`0026`, #65).** A trip through several countries can pick which flags it shows
(one or several), in the edit form under the places: tap a country to turn its flag on or
off, at least one stays on. `flag_codes` holds the picked country codes; empty means
nobody picked, and it shows the first place's flag as before. Picked codes that are no
longer on the trip are ignored. The shown flags are also the countries the meetup counts
in the **Countries** stat, so a two-hour stop on the way neither stands for the trip nor
counts as a country visited (`meetupFlags` in `lib/meetups.ts`). The meetup page still
lists every stop with its flag. The form only sends `flag_codes` when there is something
to save, so meetups still save on a database that hasn't had `0026` yet.

**One meetup is one unbroken stretch together.** Travelling together counts, so a quick
meetup in Spain before flying on together, a trip round Asia, and a friend then staying a
few days at yours are all one meetup, with each place as a stop. If you split up and met
again later, that's a new meetup.

## Under the timeline

- Map of meetup places: a full pin where each meetup starts (a count when several share
  it); the later stops of a trip are **small numbered dots** on its dashed line, so one trip
  never looks like several meetups. Tapping a pin highlights its meetups' trips and fades
  the rest; the list says "Trip · N places". The heading counts meetups and places
  separately. Pins keep their size on phones. Pinch, buttons, Ctrl+scroll or
  the wheel zoom; a plain scroll past a zoomed-out map still scrolls the page.
- Stats: meetups, days together, places and countries, busiest year, by year, who comes
  most (shared ranks), travel buddies (every pair, the rest folded after six).

## Meetup page

Photos (main photo, full-screen viewer with zoom, swipe and arrow keys; drag to reorder,
hold-then-drag on phones), a trip map, and write-ups. Other people's write-ups start
**blurred like a spoiler** with a word count and a "Read …'s write-up" button; once read
it stays readable on that device (`localStorage`). Your own is never blurred.
Links in write-ups and captions work, bare or `[text](link)`, and so do `**bold**` and
`*italic*` (`components/Linkify.tsx`).
Dates use Day / Month / Year dropdowns, because the iPhone's own picker easily flips to
a month-and-year wheel.
On phones the page never grows wider than the screen: the row of thumbnails scrolls
sideways on its own, and "+ Add photos or videos" sits under it so it's always in reach.

## Videos (`0028`, #55)

Meetups only: postcards stay a photo of the front and back. A video is a row in
`meetup_photos` like a photo (`kind = 'video'`), so it has a caption, an order, counts in
the 50 and is seen, added and removed by the same people as photos.

- **Upload:** "+ Add" takes photos and videos together. A video goes up in **8 MB
  pieces** (`uploadMeetupVideo` in `lib/upload.ts` → `PUT /api/videos/<meetup>/<upload>`),
  because Cloudflare turns away anything over 100 MB in one request; a piece that fails is
  sent again (up to 5 tries, waiting longer each time), and one that arrived twice is only
  kept once. There's a progress bar, and leaving the page mid-upload asks first. Pieces
  wait in `MEDIA_ROOT/.uploads`, outside every bucket, so nothing can serve them; ones
  untouched for two days are deleted when the server starts.
- **Checked:** only someone in the meetup's group can send pieces, the whole video can't
  pass 500 MB, and it must start like an MP4/MOV or WebM file before it's converted.
- **Converted** on the server (`lib/videoJobs.ts`), one at a time: H.264 + AAC MP4, at
  most 1920 px on the long side, made to start playing before it's fully downloaded,
  plus a still image (`poster_path`). iPhone videos (HEVC) don't play on most Android
  phones or Windows otherwise. ffmpeg (in the Docker image) runs on two cores at low
  priority, so the server stays quick. The **original is deleted** afterwards; only the
  converted video and still are kept. A job survives a restart (`instrumentation.ts`
  picks it up again).
- **While converting** the tile shows a reel and "Getting the video ready…", and the page
  looks again every 8 seconds. If converting fails it says so, and it can be removed.
  Removing it (or deleting the meetup) mid-conversion is fine: the converter drops its
  files when it finds the row gone.
- **Playing:** in the gallery and the full-screen viewer, with sound and controls, on any
  phone. Videos are streamed from disk in parts (`Range`), which iPhones need.
- **Never the main photo:** the timeline shows the main photo as a picture, so a video
  can't be picked (the database checks too), and when the main photo is removed the next
  *photo* takes over. Focus points are for photos only.
