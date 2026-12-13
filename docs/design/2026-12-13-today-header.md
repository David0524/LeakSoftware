# Today: the stop in a blue header (2026-12-13)

Owner, 2026-12-13, with a sports app's player page as the reference: "Reconsider our mobile Today
page." Then: "Don't add new graphs or anything like that. Use the current values and apply them in
this style." "Keep the color to the light blue." On the tech's mockup
(`2026-12-13-today-restyle-tech.png`): "Looks good. Yes. Ensure the spacing is okay. Looks like there
may be a gap below the date. … The name feels a little superhero like. Determine the best way to
approach that. Also consider fonts. Also if we can change the horizontal name selector so it doesn't
take up vertical space, that would be great."

Built on all four platforms: the desktop website, the phone website, the iPhone app (Swift) and the
Android app (Expo). Nothing new is shown: every value is what Today's card and stop list show now.

## 1. Phones (phone website, iPhone, Android)

### The blue header

- One water-blue band (`color.brand.water`, `#1F6FAE`, the card's blue today) across the full
  width, from the top of the screen (behind the status bar and the navigation bar) down to 44 pt
  into the white card below it. Flat color, no gradient. While the page is at the top, the status
  bar and the bar's content are white; once the page scrolls, the bar turns to its frosted glass
  with its usual colors (the band scrolls away with the page).
- In the band, top to bottom:
  1. The navigation bar as today (the logo at the leading edge, in its reverse art: white pin,
     orange dot; the "+" on the right, white).
  2. The large title **Today** (34 pt, Barlow Semi Condensed ExtraBold, white), and on its row, at
     the trailing edge, the weather (15 pt), centered on the title's letters.
  3. Directly under the title (about 2 pt below its line), the date (15 pt, white at 92%), and
     on its row, at the trailing edge and level with it, **Whose Day** (section 3) for owners and
     admins with more than one tech. Techs: the date alone (owner, 2026-12-13: "the date,
     weather, and dropdown don't sit level"). The pill adds no height to the row: its capsule and
     tap area reach above and below it, so the date sits as close to the title with the pill as
     without (owner, 2026-12-13: "clean up some of the text spacing at the top").
  4. 16 pt below the date: the card's top line, "At the pool · Stop 2 of 4" (15 pt semibold,
     white at 92%, sentence case, not letter-spaced capitals).
  5. The customer's name: **one line of title case, the whole name** ("Rebecca Soto"), 30 pt
     Barlow Semi Condensed Bold, white, two lines at most (then cut off), opening the job on tap.
     Not split into first and last names, not capitals, not ExtraBold: that read as a superhero's
     name. 30 pt sits just under the 34 pt page title, so the page keeps one top level.
  6. The job type line, "Leak detection · 14 min drive" (15 pt, white at 92%), 2 pt under the
     name (the name is 2 pt under the top line).
  7. At the trailing edge, the figure: "0 of 25" (Barlow Semi Condensed Bold 28 pt, tabular
     numbers, white) on the same baseline as the name's first line, and its label "Checklist"
     (13 pt, white at 92%) on the same baseline as the type line. While the card shows another
     stop, **Back to Now** (white at 18% pill) takes the figure's place, centered across the name
     and type lines. At the largest text sizes, one column: the figure under the type line.
- Type: Barlow Semi Condensed for the title, the name and the figure only; everything else is the
  system font (San Francisco on Apple, Public Sans elsewhere), as the brand guide says.

### The white card

A `.card` (surface white, 22 pt corners, soft shadow, no outline), 16 pt from the screen's sides,
its top 44 pt over the band. Inside, 16 pt padding (18 pt sides), in today's order:

- Address (17 pt, plain text, pin symbol), with the not-on-map warning when it applies.
- Access note (15 pt, muted, key symbol). Cleanings due (15 pt; overdue in `status.fail`,
  semibold, instead of the white pill on blue). Customer notes (15 pt, muted, two lines).
- A hairline, then the Next line ("Then: Rachel Cline", 15 pt, muted with the name in body color;
  on the last stop "Then: Back to the shop", or "Then: Back home" when the day ends there, so the
  space beside the buttons isn't empty, owner 2026-12-13)
  with the round Message, Call and Directions buttons (44 pt, tinted: primary at 12% with the
  primary-blue symbol). Before leaving: Start Job (filled blue) left of the round buttons, as now.
- Do Later, the "Everything is checked" line and the buttons row as now: the moment's main button
  (Open Checklist, Start Job) **filled blue with white text**; Mark Complete **tinted** (primary at
  12%, primary text), filled blue once the checklist is done.
- The stop bar along the bottom, one segment per stop, 44 pt tap height: done `status.pass`, the
  stop the day is on water blue, the rest the separator gray. Browsing outlines the shown segment.
- The day-done line ("Today: 8 pools · 3 reports sent") goes on the card.
- Mark Complete's checkmark plays over the white card (white at 85%, primary-blue check).
- Swiping the card and the arrow keys still change the stop; the band's name, type and figure
  change with it.

### The stops

- Each stop is its own soft card (12 pt apart) instead of one block with hairlines: the "1 done"
  group, then each stop, then the drive home as a plain muted line under the last card. A card's
  rows are today's: number, time, name, drive chip and chevron on line 1; Now, status, lock and
  the access note on line 2; opened, the address, cleanings due, Complete, Do Later, Call and On My
  Way.

### When there's no card

No stops today (the next-day card), or while reordering (the card is put away): no band. The
title, date and Whose Day sit on the gray page as they do now.

## 2. Computers and tablets (website, 640 pt and wider)

The page header stays on the page as now (dark text). The card becomes the same two parts: a
rounded water-blue panel (22 pt corners) with the top line, name, type and figure in white, and the
white card over its lower 44 pt, 16 pt in from the panel's sides. The stops are separate cards, as
on phones. The right column (Team, Today's Map, Activity) is unchanged.

## 3. Whose Day without its own row

- The row of tech pills is gone. In its place, at the trailing edge of the date's row (flush with
  the content's right margin, whatever the name's length), one pill
  button: the tech's dot, "Me" or the tech's name, and a down chevron (white at 18% with white text
  on the band; the tinted fill on the gray page). It opens a menu (iOS pull-down menu; the website's
  menu; Android the same list as a menu) of the techs in the Schedule's order, by name, the shown
  one checked. The pill is 36 pt tall in a 44 pt tap area, at most 176 pt wide (the name truncates),
  and reads "Whose day: Jake Turner" to screen readers.
- With the pill naming whose day it is, the title is always "Today" (it was "Today · Jake Turner").
- Techs see their own day only: no pill.
- Computers with the Team list keep picking there (the pill is hidden, as the pills were).

## 4. Decisions this replaces

- 2026-10-21 "the day's stops touch in one block": now one card per stop (owner approved the
  mockup, 2026-12-13).
- 2026-10-20 the card "in its water blue": the band is the blue; the details and buttons sit on
  white.
