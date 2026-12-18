# Fields are iOS grouped rows (2026-12-18)

Owner: "These text boxes don't feel very iOS/Swift. Across the site." Shown three ways (outlined boxes today, A grouped rows, B filled fields), the owner chose **A, grouped rows**, like iPhone Calendar's New Event. It applies at every width, on the website, the mobile website, the iPhone app and the Android app.

## The look
- Fields sit in **inset grouped cards**: a white card (`surface`, 12 pt corners) on the gray page, 16 pt in from the card's left edge, hairline separators (`separator`, 0.5 pt) between rows that start where the text starts. No outlined boxes anywhere.
- **A row:** the label on the left (body, 17 pt, `text`), the value filling the rest, at least 44 pt tall.
  - Typed text: no box; the row is the field. The placeholder is `placeholder` gray.
  - Numbers (hours, prices, gallons, days): at the row's end, tabular.
  - Date and time pickers: a gray pill (`fill`, 8 pt corners) at the row's end, showing "Dec 18, 2026" / "9:00 AM".
  - A choice (menu/select): the chosen value at the row's end in `textMuted`, followed by an up/down chevron (SF Symbol `chevron.up.chevron.down`).
  - A long label (more than ~18 characters) goes above its value inside the row.
  - Longer text (notes): the label above, the text below, in one row at least 96 pt tall.
  - Switches: the label on the left, the switch on the right (already so).
- Hints and errors sit under the value inside the row, 15 pt, `textMuted` / `fail`.
- Fields that belong together share **one card** (Tech, Date, Start, Hours). Section names go above a card as small uppercase gray headers where the screen has several cards.
- Segmented controls, buttons and chips don't change.
- A loose input that isn't part of a form (search, a filter box, an inline amount in a list) is an iOS search-field style **filled gray field** (`fill`, 10 pt corners), no outline.
- Forms on wide screens use the same rows; keep cards to a readable width (a form column, not the full page).

This replaces the house rule "control outlines `color.controlBorder`" for text fields. Outlines stay only where something must read as a tappable box with no card around it.

## Website
`apps/web/src/components/ui.tsx`: `FieldGroup` (the card), `GroupedField`, `GroupedSelect`, `GroupedTextArea`, `GroupedSwitch` (rows). `Field`, `Select`, `TextArea` outside a group are one-row cards. `INPUT` is the filled loose field.
