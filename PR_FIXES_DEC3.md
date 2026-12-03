No migration needed: no database changes.

## Fixes: timeline, profiles, postcards, city search

- **Profile passport wording (#79):** says "a stamp for every country you've sent a postcard from (once it's arrived)" instead of "arrived from", which is what it actually counts.
- **Received map on profiles (#78):** a second map under "Where you've sent from": "Where your cards came from". A card's origin only shows once it's revealed; the database already hides it before.
- **Timeline stalks (#77):** bent stalks no longer run on top of each other (they collapsed onto one level after four in a row) or through the year stamps. There's more room between the line and the nearest cards (60 px, was 44) so the bends get their own band, each run is spread over it, and year stamps sit on top of any stalk that passes.
- **Write-ups to do (#82):** moved under the timeline line, above the map, so the line is what you see first.
- **Photos in their own shape (#81):** a switch above the timeline each person turns on or off for themselves (remembered on the device). On: each frame follows its photo, tall ones taller, wide ones shorter, but never more than 20% off 4:3; the rest is cropped around the focus point as before. Off: the usual 4:3.
- **Address label (#80):** "postcards sent here" now says "has had postcards, so it can't be deleted", with the rest in a tooltip, so it's clear why only some addresses show it.
- **Places listed twice (#83):** the geocoder returns some towns together with their airfield or heliport of the same name and canton (Winterthur, Thun, Zermatt). Only the town is kept now; two real places that still look the same (the two Wils in the Canton of Zurich) show their district.
- **Postcard zoom (#84):** tapping a postcard opens it full screen with tap-to-zoom like the meetup photos (drag or move the mouse to look around). Turning it over is its own "↻ Turn over" button, under the card and in the full-screen view.
- Spec: `timeline.md`, `groups.md`, `postcards.md`, `decisions.md`.

## Tested
- `npm run typecheck`, `npm run check:client`, `npm run build` all pass.
- Checked the geocoder's answers for Swiss towns to find the duplicates.
- Not yet checked in a browser or on a phone (the local stack can't run here).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
