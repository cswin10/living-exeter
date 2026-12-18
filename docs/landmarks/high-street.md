# High Street — street character sheet

Landmark id: `high-street`. A **street character** sheet (not one building), written from the reference photographs in
`.cache/ref/high-street/NN.jpg` (git-ignored; titles in `titles.json`). Sizes are estimates by eye. Photos 10–11 show
Cathedral Close and are used for that street's preset only. The presets live in `tools/lib/street-character.mjs`.

Photos show real shop names and brands. **None are copied**: shopfronts and signs stay blank.

## Two characters

The street runs south-west to north-east. It has two clearly different halves.

### West end — Fore Street junction to about Bedford Street (Guildhall, Broadgate, St Petrock's) `[01]`–`[05]`,`[09]`

- **Narrow, tall fronts**, each plot different: about **5–9 m wide, 3–4 storeys**, so the frontage changes every few steps.
- **Timber-framed gabled houses** stand among them `[01]`,`[04]`,`[05]`: black framing with white infill (close vertical
  studs, rails at each floor), long bands of small-paned leaded windows, upper floors jettied out, a steep gable to the
  street. One has painted (green/red) carved woodwork and slate-hung gable `[05]` — not modelled.
- **Stucco fronts**, white or cream, plain, with sash windows `[02]`,`[09]`.
- **Red brick fronts with white sashes** and pale stone dressings; one has a hipped slate roof and a big cornice `[04]`.
  At the Queen Street corner there is ornate red brick and terracotta with shaped gables `[03]` — not modelled.
- Ground floors are **shopfronts throughout**; several are dark (black or dark green) timber fronts `[01]`,`[09]`.
- A few projecting hanging signs `[01]`; not one per shop as in Gandy Street.

### East end — Bedford Street to Paris Street/Sidwell Street (rebuilt after the 1942 bombing) `[06]`,`[07]`,`[08]`

- **Long, plain ranges** — one frontage can run 20–40 m — of **buff-brown brick** or **pale Portland-type stone**,
  **3 storeys over shops**, flat roofs behind a parapet.
- **Regular grid of wide rectangular windows** in pale stone surrounds; first-floor windows larger than second-floor.
- A **continuous pale band / canopy** over the shopfronts; shopfronts are flat, wide and plain `[06]`,`[07]`.
- Wide paved carriageway with street trees and tall lamp columns `[06]`.
- The modern shopping centre opening off the south side (glass roof, red sandstone cladding) `[08]` is not modelled.

## Colours (estimates from the photos)

| Element | Hex |
|---|---|
| Timber framing / infill | `#2a2623` / `#f1ede2` |
| Stucco | `#f3f0e6`, `#ece6d6` |
| Old red brick | `#a8563f` |
| Post-war brick | `#b89f80` (buff-brown) |
| Portland-type stone | `#e6e1d3` |
| Dark shopfronts | `#1f1f21`, `#2f5745` |

## How it is modelled

- West: preset `high-west` — plots 5.5–9 m; fronts drawn from stucco (white, cream, a little yellow), red brick, pale stone
  and about one in eleven timber-framed with a street gable. East: preset `high-east` — plots 16–28 m of post-war brick or
  stone with wide regular windows and a pale band over the shops.
- Which plot gets which front is **random but fixed** (seeded by the building). It is the right mix, **not a survey**:
  the real timber houses (nos. 40–42 and 225–227) are not at their true positions. The Guildhall is a separate landmark model.

## Unsure

- **Where the two halves meet.** The table splits at world x = 27 (the Bedford Street junction). The real change is
  ragged and differs between the two sides of the street; this was not checked against a map of the war damage.
- **Proportions of each front type** in the west half: judged from six photographs, which favour the picturesque buildings.
- Brick colour of the post-war ranges varies between photos (lighting); a single buff-brown was chosen.
- Paving: the photos show flat grey-buff paving and asphalt, no setts; left as the default ground.
- Cathedral Yard's preset rests on only three photos (the hotel and one aerial view); treat it as a first sketch.
