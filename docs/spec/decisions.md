# Decisions

Choices that shaped the app, newest first, with the reason. Add a line whenever a pull
request makes a choice someone might later wonder about. Issue numbers are GitHub issues.

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | A card posted from another country than it's from keeps its place, km and days, but can't be the fastest or slowest (`0035`) | You can't always post a card on the trip, but it's still from there, and it did travel the distance: first with the sender, then by post. Only the speed would be wrong |
| 2026-12-19 | Group achievements go to everyone's inbox and phone (`0034`); ones earned before that are remembered silently | Nobody noticed when the group crossed one. Announcing all the old ones at once would be a flood of old news |
| 2026-12-19 | "Days in the post" on the leaderboard is the total for all arrived cards, with the average underneath | The group wanted to see how long the cards have travelled together. Only arrived, public cards count, so it can't hint at one on its way |
| 2026-12-18 | Arrived cards only wait for the sender's other cards from the same city (within 10 days), not the whole trip (`0033`) | One slow card from another city kept arrived cards off the map. The trade-off: the first card to arrive can give away a trip while cards from its other cities are still in the post. The 10 days stay, so a new card doesn't hide old ones from the same city |
| 2026-12-15 | With a "With:" pair picked, the map hides the other cards and houses instead of fading them (#92); with one person picked they still fade | Faded routes and other people's houses made the story between two friends confusing. With one person, the rest still gives useful context |
| 2026-12-15 | Territories don't get the "tiny country" circle on the flat map (#93) | The circle made a territory look like a country of its own |
| 2026-12-04 | Timeline cards show a ✉ stamp for linked postcards, not a separate link (#95) | You can see which meetups have a card without opening them; a second tap target that small inside a tappable card is easy to miss or hit by accident on a phone |
| 2026-12-04 | A meetup can link several postcards, in a new `meetup_postcards` table (`0032`, #95); `meetups.postcard_id` stays and keeps the first | Sometimes several cards are sent about one meetup. Migrations only add, so the old column can't go, and keeping it filled means the site works while the new version rolls out |
| 2026-12-04 | The stamp becomes a bonus of up to +0.5 on top of the average of looks and originality, instead of a third of the score with 0 for hand-delivered (`0031`) | The group wasn't sold on the stamp: as a full third it could sink a great card, and a hand-delivered card scored below the ugliest stamp. Dropping it would lose something, so it still counts and still rewards posting, but can only add |
| 2026-12-04 | No questions next to the rating sliders, just the names | "Have you seen a card like this before?" read backwards (yes meant a low score), and any hint nudges people to judge one particular thing |
| 2026-12-04 | The map's person filter gets a second "With:" pick for the cards between two people (#89) | To see the postcard story between two friends on its own |
| 2026-12-04 | Ratings can be changed until a card's score is out, then they're locked (tie-break votes too) | Changing a rating after the score shows would move it and give away who changed it |
| 2026-12-04 | Ratings in half points with a slider; cards on the same score go to a "which is better?" vote of the whole group | Whole numbers gave too many ties and too little room; with five voters a head-to-head can't end level |
| 2026-12-04 | Lost cards aren't rated, for now | Talked over: they'd have photos (cards are photographed before posting), but it was left for later |
| 2026-12-04 | More room above the taped map on tablet and desktop (#87) | The washi tape ran into the row of names |
| 2026-12-04 | The same card sent to several people is marked as twins by its sender and rated once | A few cards were sent in copies before ratings existed; rating each copy would put one card on the mountain twice |
| 2026-12-04 | The card mountain: cards rated 1–5 on looks, originality and the stamp; a hand-delivered card scores 0 on the stamp | Talked over in the group: judge the card itself, not the message or the trip. Every card on the same criteria, and a 0 for no stamp encourages posting. "Quality" was dropped because nobody can measure it from a photo, and "I want it" because it overlapped with looks |
| 2026-12-04 | Nobody sees anyone's rating, and a card's score only shows once everyone has rated it; you can't rate your own | So nobody can tell who gave what, copies the group's score or votes up their own card |
| 2026-12-03 | Profile maps are drawn only when they're nearly on screen | The second map (#78) made profiles noticeably slower to open; each map draws every country |
| 2026-12-03 | Tapping a postcard opens it up close with zoom; turning it over is its own button (#84) | Reading the back of a card needs zoom on a phone, and one tap can't do both |
| 2026-12-03 | City search keeps the town and drops a same-named airfield or peak (#83) | They showed as two identical rows; nobody sends a postcard from an airfield |
| 2026-12-03 | Timeline photos in their own shape is a per-person switch, and a frame changes by at most 20% (#81) | Talked over in the group: some want tall photos tall, but frames that differ more than that look goofy. Per device, so no database change |
| 2026-12-03 | "Write-ups to do" moved under the timeline, above the map (#82) | The line is the point of the page and should be visible without scrolling |
| 2026-12-03 | More room between the timeline and its nearest cards (60 px, was 44) (#77) | Bent stalks need a band of their own past the year stamps, or they run through the years and on top of each other |
| 2026-11-27 | Animate postcard photo flips with horizontal scaling | Both sides can be shown without depending on the browser's 3D back-face rendering |
| 2026-11-24 | Videos on meetups only, up to 500 MB, converted on the server to H.264 MP4 (max 1080p) with the original deleted (#55) | iPhone HEVC doesn't play on most Android phones or Windows; converting keeps every video playable and Alex's disk small. Postcards stay front-and-back photos |
| 2026-11-24 | Videos upload in 8 MB pieces that are retried on their own | Cloudflare refuses over 100 MB per request, and phones on mobile data drop connections |
| 2026-11-24 | A video can't be the main photo | The timeline shows the main photo as a picture |
| 2026-11-24 | Atlas runs as the atlas account with rootless Podman and the Docker Compose provider | The collaborator can rebuild and manage Atlas without host Docker or sudo access. User systemd services provide boot startup and health checks |
| 2026-11-22 | Trips pick their flags by hand, and only those countries count in the Countries stat (#65) | Stops have no dates, so the app can't tell where most time was spent; picking is quicker than typing days per stop, and a stopover shouldn't count as a country visited |
| 2026-11-22 | The timeline filter by people shows meetups they were all at, with a "Just them" switch (#66) | Both questions come up: everything two friends did together, and the trips with only them |
| 2026-11-22 | "Write-ups to do" is a list on the timeline and Atlas, not an inbox message (#67) | A reminder to come back to, without a notification for every past meetup |
| 2026-11-21 | Trip stops after the first are small numbered dots on the meetup map, not full pins | Every stop looked like its own meetup |
| 2026-11-21 | A meetup is one unbroken stretch together, travelling included; each place is a stop | So everyone logs trips the same way, and the map shows them as one |
| 2026-11-21 | Hand-delivered cards: the sender gives the date written, the recipient the date handed over (#62) | The sender often logs it before handing it over, and the recipient may log it later |
| 2026-11-21 | Postcard notes up to 2,000 characters, as a text box (#61) | 500 was too short |
| 2026-11-21 | `**bold**` and `*italic*` wherever links already work, plus postcard messages and notes (#56) | Asked for by the group; stars only count when they hug the words, so maths stays as typed |
| 2026-11-20 | Write-ups show the date first written, plus "edited <date>" when changed on a later day | Adding something months later made the whole write-up look new; hiding edits completely would let a write-up change unseen after others read it |
| 2026-11-15 | Run Postcard Atlas with local PostgreSQL, filesystem media and Cloudflare Access identity | Preserve the existing database rules and user IDs while moving persistence onto the home server and removing app passwords |
| 2026-11-10 | The app layout is clipped sideways, and pinching the globe only moves the globe (#44) | On phones, pinching the globe zoomed the page, and anything too wide let it zoom out past the screen, so the header only covered part of the top |
| 2026-11-10 | `docs/spec/` is read first by every agent and updated in every pull request | Agents kept re-deriving why the code is the way it is, and could break old rules nobody mentioned |
| 2026-11-07 | The year in review opens on last year all through January | In January the year that just ended is the one people want to look back on |
| 2026-11-07 | Nicheness v4: "far from an airport" replaced by "out on an island" (km out to sea); weights tourism 35, distance 25 (log), population 20, island 20 | Being on an island usually means an airport nearby, so airport distance scored Vanuatu as *not* niche. Distance was overweighted |
| 2026-11-07 | Removed the "Lost at sea" achievement | Rewarding a lost card made no sense |
| 2026-11-07 | Reactions and comments follow exactly the card's own visibility, and only once it's out of the post | Anything looser would leak cards in transit |
| 2026-11-07 | "Cards owed" only counts what you can already see | Counting a friend's card on its way to you would spoil it |
| 2026-11-04 | Meetup dates use Day / Month / Year dropdowns (#35) | The iPhone's own picker easily flips to month-and-year only |
| 2026-11-04 | Redirects use relative paths (#51) | Behind the live proxy, absolute ones sent people to `0.0.0.0:3000` |
| 2026-11-04 | Other people's write-ups start blurred (#50) | Like a spoiler: read them when you choose to |
| 2026-11-04 | Trip stops stored after the meetup's own place (`stops`) | Every existing meetup stays exactly as it was |
| 2026-11-04 | Write-ups up to 200,000 characters (#47) | 4,000 was too short for long trips; text is tiny |
| 2026-11-04 | A meetup needs at least two people (#43) | A meetup with only yourself isn't a meetup *(guessed; see #43)* |
| 2026-11-03 | Up to 50 photos per meetup (#31), with captions, order and crop point | 10 was too few for real trips |
| 2026-11-02 | Inbox, written by database triggers | Messages can't be skipped by a page that forgets to send them |
| 2026-11-02 | Private postcards are owner-only and never on the map or in stats (#23) | They're to or from people outside the group |
| 2026-11-02 | A meetup photo can be removed by anyone who was there | People can take down photos of themselves |
| 2026-10-31 | Leaderboard chart by year, not month | Twelve monthly bars with a card or two looked empty |
| 2026-10-31 | Sign out from the avatar menu | It needed profile → edit → scroll; now two taps |
| 2026-10-31 | Globe uses one simplified 50 m map (Europe kept detailed, islets under 500 km² outside Europe dropped) | Countries built in ~0.8 s instead of ~12 s |
| 2026-10-29 | Hand delivered cards count, but not in time-in-the-post stats (#10) | They never spent time in the post |
| 2026-10-29 | Map defaults: plain map, routes, names and dots on (applied to everyone once by bumping the saved-setting keys) | A calmer, more readable map |
| 2026-10-29 | Nicheness v3: dropped Wikipedia views | They made places near big cities look obscure |
| 2026-10-22 | The sender may add photos to a lost card | It never reached the recipient, who normally takes the photos |
| 2026-10-22 | Old addresses and their countries only show for the person picked | They crowded the map |
| 2026-10-18 | Phone notifications never mention a card in the post; subscriptions unreadable except by the server | Surprises, and phone addresses must never reach other browsers |
| 2026-10-18 | "I don't know when it arrived" instead of a made-up date (#4) | Never guess data; such cards stay out of timing stats |
| 2026-10-18 | CI runs typecheck, the client-helper check and a build on every pull request | Server code calling helpers from `"use client"` files crashed the live site twice |
| 2026-10-16 | Lost postcards: sender marks them, they go public under the trip rule, don't count in stats | A lost card is no longer a surprise, but it wasn't delivered |
| 2026-10-16 | Address limit lives in one function, `address_limit()` (now 5) | Changing it is a one-line migration |
| 2026-10-16 | Addresses are free text, with the town picked separately for the map | Written as on a postcard; fixing the text never moves the map |
| 2026-10-15 | Addresses that cards went to are retired, not deleted, and only correctable within 25 km | Deleting or moving them would rewrite the history of those cards |
| 2026-10-15 | The replay always runs on the flat map | Routes grow far more smoothly there |
| 2026-10-15 | Nicheness depends only on the town; missing data is never guessed | Several cards from one country shouldn't cost anything, and made-up numbers mislead |
| 2026-10-15 | Routes in the origin country's flag colours | *(reason not written down)* |
| 2026-10-14 | Leaving a group keeps your cards as a "former member"; rejoining restores them | Removing a member used to delete other people's cards too |
| 2026-10-14 | Every card links to the address it was sent to | Moving house mustn't redraw old routes |
| 2026-10-14 (first version) | Trip rule: a sender's cards posted within 10 days of each other are revealed together, when the last arrives | Otherwise the first card to arrive spoils the rest of the trip |
| 2026-10-14 (first version) | Matching an arrived card needs both sender and country | Picking only a name could reveal the wrong card |
| 2026-10-14 (first version) | Only the recipient photographs a card | They're the one holding it |
| 2026-10-14 (first version) | Migrations only add, and are safe to run twice | The live database holds real data and migrations are run by hand |
