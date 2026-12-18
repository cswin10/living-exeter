# Gandy Street — street character sheet

Landmark id: `gandy-street`. This is a **street character** sheet, not a single building. Sizes are estimates from
photographs. Reference photos: `.cache/ref/gandy-street/NN.jpg` (git-ignored).

## Sources

<!--SOURCES-->

Photos show real shop names and brand signs. **Do not copy any of them** — tenants change and the project rule is
plain place-name signs only, no logos. Use blank or abstract hanging signs.

## Massing / section

- A **narrow, gently curving pedestrian lane**: ≈ **4–5 m wall to wall** for most of its length (two people and a
  bicycle fill it), pinching and widening slightly; it kinks so you never see the whole street at once.
- Buildings both sides are **3 storeys (≈ 9–11 m to eaves)**, some 2½ with an attic; plots are narrow, **≈ 4.5–7 m
  frontage each**, so the facade changes every few steps. Height ÷ street width ≈ 2 : 1 — it feels like a canyon with
  a strip of sky.
- Roofs: slate, pitched parallel to the street, mostly hidden behind eaves/parapets; brick chimneys visible on the
  skyline. A few facades have deep white bracketed cornices.
- No pavements: surface runs wall to wall.

## Facades

- **Ground floor**: continuous **painted timber shopfronts** — each a different strong colour: deep navy/teal blue,
  mustard yellow, black, dark green, cream. Typical unit: stall-riser ≈ 0.5 m, big display window(s), recessed door,
  fascia board ≈ 0.5 m with a small cornice. One long frontage on the west side is an **arcade of round-headed
  windows between pilasters with big scroll brackets, all painted dark blue** `[05]`.
- **Upper floors**: mostly **red-brown brick** (Flemish bond, some darker headers) with **white-painted sash
  windows** (2 over 2 or 6 over 6 panes) under flat brick arches; several are **white/cream stucco** with moulded
  window surrounds and cornices; windows 2–3 per floor per plot.
- Some doorways have white-painted classical surrounds (pilasters + flat hood).
- One or two facades keep grey granite/limestone ashlar piers at ground level with black carved console brackets `[01]`.

## Street furniture and dressing

- **Projecting hanging signs** on black iron brackets at first-floor level, every unit (round, square and
  rectangular boards) — the single strongest silhouette element. Keep them, blank or with abstract marks.
- **Black wall-mounted lanterns** (four-sided, "Victorian" style on a scrolled bracket) at ≈ 3.5–4 m, every ≈ 15–20 m.
- **Bunting / festoon lights zig-zagging across the street** between upper floors (pink/pale triangular bunting in
  summer; strings of bulbs in winter).
- **Hanging baskets** and window boxes with flowers; a few small planters at shop thresholds.
- A-boards outside shops. No kerbs, no bollards along the lane; a "pedestrian zone" sign at the end.

## Paving `[01]`,`[04]`,`[03]`

- **Grey stone setts (small cobble-like blocks) wall to wall**, laid in rows across the street, with a **smoother
  central strip of larger rectangular setts/slabs ≈ 1.5 m wide** running down the middle and cast-iron drain grates
  along it. Colour mid grey with warmer brown-grey patches; glossy and dark when wet.

## Colours

| Element | Hex |
|---|---|
| Brick | `#9a4f3c` (range `#8a4636`–`#b0614a`) |
| Stucco | `#ece6d6`, `#f3f0e6` |
| Sash frames, cornices | `#f4f2ec` |
| Shopfront navy/teal | `#1f3f55` |
| Shopfront mustard | `#e0b62e` |
| Shopfront black | `#1f1f21` |
| Setts | `#8d8a86`; wet `#5f5d5c` |
| Lantern / brackets | `#1b1b1c` |
| Bunting | `#f2b8b0`, `#f6e7d8` |
| Shop-window glow at dusk | `#ffd9a0` |

## Five most recognisable features (ranked)

1. **Narrowness** with 3-storey walls and a ribbon of sky.
2. **Boldly coloured shopfronts** (navy, mustard, black) under red brick.
3. **Rows of hanging signs** and **bunting/festoon lights** overhead.
4. **Grey sett paving** wall to wall with a central smoother strip.
5. **Black lanterns** and hanging baskets; warm lit shop windows at dusk `[03]`.

## Orientation clues

- Runs roughly parallel to and north-west of the High Street, between it and Queen Street/the museum end; it is
  entered through narrow gaps. Take exact geometry and connections from OSM.
- The lane widens a little at its northern end near the arts centre side (not photographed here — do not invent
  detail).

## Things NOT to get wrong

- Not a medieval timber-framed lane: it is **Georgian/Victorian brick and stucco**.
- Not a wide shopping street: if a car would fit comfortably, it is too wide.
- No real shop names, brands or logos.
- Keep roofs dark grey slate, not red tile.

## How it is modelled (loop 2)

Preset `gandy` in `tools/lib/street-character.mjs`: plots 4.5–7 m; about two thirds red-brown brick and one third
cream/white stucco over a painted shopfront in navy, teal, mustard, black, dark green or cream; white sash windows;
grey setts with the smoother central strip; one blank hanging sign per plot; black wall lanterns about every 17 m;
festoon bulb strings zig-zagging across. Which plot gets which colours is random but fixed, not a survey. Not modelled:
the round-arched blue arcade `[05]`, ashlar piers, hanging baskets, bunting, A-boards, drain grates.
