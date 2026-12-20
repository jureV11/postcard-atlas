# Postcards

Who can see a card at each step is in [../privacy.md](../privacy.md). This file is about
what each person can do.

## A card's life

1. **Logged by the sender** (`/postcards/new`, or the stamp button in the phone tab bar):
   where and when it was posted, who it's for, which of their addresses, a message and a
   note (up to 2,000 characters since `0025`, #61). `?to=<member id>` opens the form with that friend picked ("Log one →" in
   cards owed). Logging throws confetti with the origin country's flag.
2. **In the post** (`in_transit`): a secret from everyone but the sender. The sender can
   take it back (delete) only while it's in the post.
3. **Arrived**: the recipient uses "A postcard arrived!" (`/postcards/arrived`), matches it
   by sender and country, photographs front and back, and gives the arrival date, or ticks
   "I don't know when it arrived". The sender gets "Your postcard arrived".
4. **Public**: once the sender's other cards from that city are in (the city rule, see
   [privacy.md](../privacy.md)), everyone sees it on the map and in stats, and the group gets "New postcard on the map".

## Rules

- **Photos are the recipient's job**: they hold the card (`0005`). They add front and back
  while marking it arrived, and can replace them later. Exception: the **sender** may add photos to a *lost* card, since it never
  reached anyone (`0018`). Lost cards' photos show in black and white.
- **Editing** (`0007`): the sender can change where, when, message and note any time, and
  who it's for only while it's in the post. The recipient can change the arrival date and
  message, or undo "arrived" if they matched the wrong card: it goes back to being a
  mystery and its photos are detached (they belonged to the other card).
- **Lost in the post** (`0015`): only the sender can mark a card lost, or log an old one as
  "It never arrived". They give a "Gave up on" date (today by default, or one tap for
  100 days after sending; not before it was sent, not in the future) and can change it
  later. A lost card goes public under the same city rule and shows as a route that stops
  part-way: a bird sinking at sea, or puzzled with a "?" over land. Lost cards **don't
  count in stats**. If it turns up, the recipient's usual arrival flow still finds it, or
  the sender can undo.
- **Hand delivered** (`0019`): the sender ticks it when the card was given in person. It's
  still a surprise until logged as arrived, but it's left out of time-in-the-post stats and
  shows "by hand" instead of a postmark. The sender's date is then the day it was
  **written**, and the recipient's arrival date is the day it was **handed over** (#62): the
  sender often logs it before giving it, and the recipient may log it days later, so the
  arrival form says the date doesn't have to be today. The card page shows "Written" and
  "Handed over". The arrival form can't say it was by hand before it's revealed, because
  the match only returns the card's date.
- **Sent from a different country** (`0035`): the sender ticks it when the card is from one
  place but was posted in another (often back home). The "from" place stays where the card
  is from, so the map, countries, nicheness and km don't change, and the date is the day it
  was posted. Its km and days count in every total, average and achievement, but it can't be
  the fastest or slowest card: the km and days aren't the same journey.
  The recipient still matches it by the country the card is from. It can't be combined with
  hand delivered, and it can be ticked on cards that already arrived.
- **Arrival date unknown** (`0016`): the card counts as delivered everywhere, but is left
  out of anything about timing (average days, fastest/slowest, replay, charts). No date is
  made up.
- A card is linked to the **address it was sent to** (`recipient_address_id`), so the route
  stays right after the recipient moves. See [groups.md](groups.md).

## Reactions and comments (`0024`)

- On cards that are out of the post (arrived or lost) and that you can see.
- Six fixed reactions: ❤️ 😍 😂 🤯 🔥 👏, each once per person; tap again to remove.
  Reactions notify nobody.
- Comments: 1–2,000 characters, links, `**bold**` and `*italic*` work, edit or delete your own.
- A new comment goes to the inbox and phones of the card's sender, its recipient and
  earlier commenters, only those still in the group who can see the card, and never to
  the person writing.
- While a card has arrived but isn't public yet, the page warns that comments
  will be visible to everyone once it is.
- Code: `lib/postcardChat.ts`, `app/(app)/(narrow)/postcards/[id]/PostcardChat.tsx` and
  `chat-actions.ts`.

## Ratings: the card mountain (`0029`, `0030`, `0031`)

- Everyone rates the group's cards from **1 to 5 in half points**, with a slider, on three
  things about the card itself: **looks**, **originality** and the **stamp**. Higher is
  always better. The sliders have no questions or hints next to them, so nobody is nudged
  towards one way of judging. A hand-delivered card has no stamp, so no stamp slider.
- Only cards that have **arrived and are public**; never your own card. Lost cards aren't
  rated (for now). You can change your rating or take it back **until the card's score is
  out**; then it's locked (`postcard_rating_locked`), so a moving score can't give away who
  changed what. Tie-break votes likewise lock once everyone has voted.
- **Nobody ever sees anyone else's rating**, and a card's score only shows once
  **everyone who can rate it has** (everyone still in the group except its sender), so
  nobody can tell who gave what or copy the group. Until then the card shows "rated by
  3 of 4". The database enforces this: you can only read your own ratings, and the
  averages come from `postcard_rating_board()`, which holds them back until then.
- A card's score (`0031`) is the average of everyone's **looks** and **originality**
  ratings, plus a **stamp bonus** on top: the stamp's average rating turns into +0 (rated
  1) up to **+0.5** (rated 5), in a straight line between. The stamp can only add, never
  pull a card down, and still rewards posting; a hand-delivered card gets no bonus. The
  best score is **5.5**, shown to one decimal.
- **Twins:** if someone sent the same card to several people, its sender marks the copies
  "Same card as …" on the card page (`postcards.same_as`). They count as one: only the
  original is rated (rating from a copy's page rates the original), the mountain shows it
  once ("sent 2 times"). Both must have arrived and be public. No chains: an original
  can't be a copy, and a card with copies can't become one.
- The postcard page has the rating box under the message. The **card mountain**
  (`/leaderboard/mountain`) shows the best six as a mountain (1, 2 and 3 cards from the
  summit down), the rest in a list, all time or by the year it was posted, a
  "Still to rate" pile and a "Waiting for the others" pile.
- **Tie-breaks** (`0030`): two cards with the same score (as shown, one decimal) go to a
  vote: everyone still in the group, senders included, picks the better one on the
  mountain page, and the winner goes above. Votes are secret like ratings: you only read
  your own, and a pair's tally (`postcard_duel_board()`) only comes out once everyone has
  voted. With three or more cards on one score, each pair is a vote and the most wins go
  first. Until a vote is done, the card more people rated, then the older one, goes first.
  The votes are at the top of the mountain page, and everyone gets an inbox message
  when a tie-break starts; a card's sender gets one when it's been fully rated
  (see [inbox.md](inbox.md)).
- Code: `lib/ratings.ts`, `app/(app)/(narrow)/postcards/[id]/PostcardRating.tsx`,
  `TwinPicker.tsx` and `rating-actions.ts`, `app/(app)/(narrow)/leaderboard/mountain/`
  (`page.tsx`, `DuelVote.tsx`, `actions.ts`).

## Private postcards (`0020`, #23)

Cards someone sent to, or got from, people outside the group: photos, message, dates,
place, notes. Only their owner can see them: never on the map or in stats. Reached from
the avatar menu and from the log and arrived pages (`/private`).

## Postcards page (`/postcards`)

Group stats as the back of a postcard (average days in the post as a postmark,
fastest and slowest as luggage tags), postcards grouped by month with date stamps,
newest or oldest first, search by town, country, person, month or message (accents
ignored, only over cards you can already see), a "Lost in the post" row.
Each postcard page shows the country outline with the town marked, the flip-over photos,
the nicheness breakdown, the rating box, reactions and comments. The message and note show links,
`**bold**` and `*italic*`; short previews (the wall, the map panel, the inbox) drop the stars.

Click, tap, or use Enter or Space on the card to see it **up close** (#84): full screen,
like the meetup photo viewer, tap a spot to zoom in there, drag (or move the mouse) to
look around, tap again to zoom out; Esc, ✕ or a tap beside the card closes it. When both
photos are available, a separate **↻ Turn over** button (under the card, and in the full
screen view) turns it over; the full screen view opens on whichever side is showing. The
other photo appears immediately when reduced motion is enabled. A single photo is shown
without a Turn over button.

Picking a town (`components/CitySearch.tsx`, Open-Meteo geocoding) lists each place once
(#83): when a town comes back together with its airfield, heliport or a peak of the same
name and region (Winterthur, Thun, Zermatt), only the town is kept. Two real places that
still look the same (two villages called Wil in one canton) also show their district.
