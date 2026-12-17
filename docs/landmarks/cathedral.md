# Exeter Cathedral (Cathedral Church of St Peter) — modelling fact sheet

Landmark id: `cathedral` · Model: `landmarks/cathedral.mjs` (model frame: +x = liturgical east, +z = south, origin on the
ground at the crossing between the two towers).

All dimensions are **estimates read off photographs** unless a source is named. Where the LiDAR extract
(`.cache/extract/lidar_buildings.json`, building at the origin) gives a number it is marked *(LiDAR)*.
Reference photos live in `.cache/ref/cathedral/NN.jpg` (git-ignored, never shipped); `[NN]` below refers to them.

## Sources

<!--SOURCES-->

Not used as evidence: `[12]` is a 1947 view that still shows St Mary Major church (since demolished) in front of the west
front — do **not** model that building. `[11]` (cloister garth doorway) and `[02]` (passage under the south flyers) are
close-ups only.

## What makes it unmistakable (ranked)

If only these five are right, a local will know it:

1. **Two massive square Norman towers standing as the transepts**, one each side of the middle of the building, with tiers
   of round-arched blind arcading on their upper half, battlements, and a small square turret with a slim spirelet on
   each corner. There is **no central tower and no spire**.
2. **One long unbroken lead roof** — nave and quire under a single continuous ridge, the towers rising either side of
   it at mid-length. Roof is pale silvery blue-grey sheet lead with vertical roll seams, not slate.
3. **The west front in three receding steps**: (a) the low, wide **Image Screen** — a wall of three tiers of carved
   figures in niches with a battlemented top and three doors; (b) behind and above it the nave wall with the **huge
   traceried west window** (a big rose wheel in its head) between two niched buttresses, with **sloping
   "shoulders"** of blind arcading running down over the aisle ends; (c) set back again, the **gable with a second
   traceried window** behind an embattled parapet.
4. **A forest of crocketed pinnacles and flying buttresses** along both sides: every bay has a deep buttress with a
   pinnacle, a flyer over the aisle roof, and a second small pinnacle at the clerestory parapet. Both parapets are
   battlemented.
5. **Stone colour**: pale, slightly warm grey-cream limestone on the Gothic parts (creamier on the west front), and a
   visibly greyer, rougher, patchwork rubble on the lower half of the towers.

## Massing (primitives)

| Part | Shape | Approx. size (m) | Notes |
|---|---|---|---|
| Main vessel (nave + quire) | long box + steep gable prism | ≈ 100–102 long × 12–13.5 wide; wall top ≈ 22–23, ridge ≈ 30–31 | **7 bays west of the towers, 7 bays east** `[14]`,`[10]`. Roof pitch ≈ 50–55°. |
| Aisles (both sides) | lean-to boxes | ≈ 5.5–6 wide; wall + parapet top ≈ 12 | embattled parapet; shallow lead lean-to roof behind it, mostly hidden from the ground `[10]`,`[17]` |
| North & south towers | square prisms | ≈ 13–14 square; battlement top ≈ 40–42 *(LiDAR hmax 41.9)*; turrets + spirelets a further ≈ 6–8 | outer faces ≈ 25 m from the centre line. Height ÷ width ≈ 3 `[08]`,`[10]` |
| Transept links | short cross-gables | ≈ 13 long (N–S) each | pitched lead roof from the main roof to each tower's inner face, eaves at clerestory height `[16]` |
| Image Screen | low thick wall | ≈ 25–29 wide × ≈ 3 deep × ≈ 10–10.7 high incl. battlements | spans nave **and** both aisles. Width is the least certain number — see check list |
| West gable | triangle set back ≈ 1.5–2 behind an embattled parapet | parapet ≈ 24–25 high; apex ≈ 31–32 | flanked by square embattled turrets with crocketed pinnacles, tips ≈ 30 `[04]`,`[05]` |
| North porch | flat-topped 2-storey box | ≈ 7–7.5 wide × ≈ 3.5–4 projection × ≈ 11–12 high | in the **3rd bay west of the north tower** `[10]` |
| NW chapel (St Edmund) | box | ≈ 6 wide (E–W) × ≈ 3 projection × aisle height | projects north from the westernmost nave bay, flush-ish with the screen end `[10]`,`[04]` |
| East end | steps down in three | quire gable ≈ 31 → retrochoir/ambulatory ≈ 10–11 → Lady Chapel ≈ 11–12 to parapet | `[15]`,`[06]`,`[01]` |
| Lady Chapel | box, 3 bays | ≈ 10 wide × ≈ 18–21 long | embattled parapet, corner pinnacles, large east window `[15]` |
| Chapter House | gabled box south of the south tower | not verified from photos (no usable reference found) | keep as is, low priority |

Number of storeys does not apply; think "aisle (12 m) / clerestory (23 m) / ridge (30 m) / tower (41 m) / turret tips (≈ 48 m)".

## Elevations, part by part

### West front `[04]`,`[05]`

Heights as fractions of ground→gable apex (≈ 31.5 m): screen top ≈ 0.32, great-window apex ≈ 0.68, embattled
parapet in front of the gable ≈ 0.78, turret battlements ≈ 0.87.

- **Image Screen** (0 → ≈ 10.5 m): plain plinth ≈ 1.2 m; then a low tier of small half-figures (angels) ≈ 1.5 m;
  then **two tall tiers of figures** (seated kings/knights below, standing saints above), each ≈ 3 m, every figure in
  its own narrow canopied niche (≈ 0.9 m centres — roughly 30+ niches across each upper tier); pierced
  **battlemented parapet** on top. Three doors: a **central portal** ≈ 3 m wide × 5.5 m high in a deep arch, and a
  **small door each side** (≈ 1.7 × 3.4 m) under the aisles. The screen is divided by four slim buttress piers; the
  two either side of the central portal carry on upward (next bullet).
- **Nave wall** (≈ 10.5 → 24 m): the **great west window**: ≈ 9–9.5 m wide, apex ≈ 21.5 m, sill hidden just behind
  the screen parapet. **Nine lights** (eight mullions); the head is filled by one large **wheel/rose** (≈ 5.5 m
  diameter — a ring of ~12 petal shapes round a central star) with smaller circles in the corners. Either side of
  it a **buttress faced with two stacked statue niches** and ending in a crocketed pinnacle at ≈ 17–18 m.
- **Shoulders**: from the nave-corner turrets a wall runs **down and outward at ≈ 40°** over each aisle end to a corner
  pinnacle at ≈ 14 m. Its face is a **blind arcade of tall, thin, gabled niches that get shorter as the slope
  descends** (≈ 6–7 per side) under a raking battlemented coping. Below the slope, mostly hidden by the screen, each
  aisle has a pointed west window.
- **Upper stage** (≈ 24 → 31.5 m): a **horizontal battlemented parapet** runs across at ≈ 24–25 m between the two
  corner turrets. The **gable is set back** behind it and contains a **wide traceried window shaped like a
  rounded triangle / broad pointed arch** (≈ 5.5 m wide × 4.5 m high, a wheel of circles). Apex carries a small niche
  with a figure and a cross/finial. Corner turrets: square (≈ 2 m), with their own little battlements and a crocketed
  pinnacle.
- North of the screen: the low embattled **St Edmund's chapel** block with a 2-light pointed west window `[04]`.

### North side, seen from Cathedral Green `[10]` (east is LEFT in this view)

- **Nave**: 7 bays. Each bay: aisle window ≈ 4.2–4.5 m wide × ≈ 6.5–7 m high (4–5 lights, a different big geometric
  tracery pattern of circles in every head), sill ≈ 3 m up; above it a clerestory window nearly as wide, ≈ 5.5 m
  high. **Windows almost fill the bay** — only ≈ 1.5 m of wall + buttress between them.
- Buttresses on this side project ≈ 2.5–3 m, stepped twice, pinnacle rising from ≈ 13 m to ≈ 18 m; a flyer from
  each to the clerestory; small pinnacle on the clerestory parapet over each.
- **Both parapets battlemented**, with a carved string course below.
- **North porch**: two storeys, flat embattled top level with the aisle parapet. Front = **three steep crocketed
  gables side by side** — a central doorway arch and a narrower blind/niche arch each side — with two small
  square-headed 2-light windows above. It reads as an ornate cream box, not as a gabled porch.
- **North tower north face** (crop `v/10t.jpg`), bottom to top (heights ±1.5 m):
  - 0 → ≈ 17 m: plain coursed rubble with flat clasping pilasters at the corners and a few tiny slit/round-headed
    openings. A **large Perpendicular window** breaks into it: sill ≈ 11 m, apex ≈ 20 m, ≈ 5.4 m wide, with a tiny
    embattled gallery under the sill. Its head pushes up through the first string course into the arcade above.
  - ≈ 17 → 23 m: tall blind arcade, ≈ 6 round arches per face.
  - ≈ 23 → 24.5 m: band of small interlaced/zig-zag arches.
  - ≈ 24.5 → 31 m: second tall blind arcade, ≈ 6 arches; the middle two contain small round-headed windows.
  - ≈ 31 → 33.5 m: low arcade of ≈ 10–12 very small arches.
  - ≈ 33.5 → 38 m: belfry — ≈ 6 arches, **three of them open with dark louvres**, alternating with blind ones.
  - ≈ 38 → 41 m: corbel table and battlements (≈ 6 merlons per face).
  - Corner turrets: square ≈ 3 m, panelled, rising ≈ 4.5 m above the battlements with their own mini-battlements,
    then a **slim** conical lead/stone spirelet ≈ 3 m with a gilded weather-vane. The NW/NE stair turret is a
    little fatter and taller than the others.
- **South tower** `[09]`,`[15]`: same size and silhouette, but (top down) belfry stage with 3 louvred openings among
  ≈ 7 arches → tall arcade with two small windows → **a band of big roundels (circles)** → another arcade. Its four
  turrets are slimmer with taller, sharper spirelets. Stone is yellower/buff with pale ashlar shafts.

### South side `[07]`,`[18]`

- Same bay rhythm, but the **nave buttresses are much deeper** (≈ 5.5–6 m projection, ≈ 1.2 m thick): each is a wall
  stepped back three times with a steep little gabled coping at each step, a tall crocketed pinnacle on the outer
  end and another on the inner, and a **pointed archway through its foot** (a path runs along the wall through all
  of them `[02]`). Flyers spring from them to the clerestory.
- Ground here is the cloister garth lawn with picnic benches; the south tower and Chapter House close its east side.

### East end `[15]`,`[06]`,`[01]`

- Quire gable: large east window below (9 lights, hidden from most ground views by the lower east parts) and a
  **circular rose window in the gable** above it; a stone cross on the apex; square embattled turrets with
  crocketed pinnacles at both corners. Ridge cresting (small fleurons) along the main roof.
- Below/east of it the ambulatory chapels and retrochoir step down with embattled parapets and many pinnacles; the
  **Lady Chapel** is the lowest, easternmost box: embattled parapet, a pinnacled buttress at each corner and
  between its three bays, big traceried east window.

### Roof `[16]`,`[17]`

- Sheet lead in long vertical strips with raised rolls every ≈ 0.6–0.7 m, small triangular "snow-guard" tabs in a
  row below the ridge, fine cresting on the ridge.
- At the crossing, a **pitched lead roof runs N–S from the main roof to each tower** (its ridge meets the main ridge);
  the main ridge itself is unbroken.

## Materials and colours

| Element | Description | Hex (approx.) |
|---|---|---|
| Gothic walls (aisles, clerestory, buttresses) | weathered limestone/sandstone ashlar and rubble, warm grey-cream, patchy | `#cfc5ad` mid, `#b8ae97` shade, `#e2d9c2` sunlit |
| West front & image screen | creamier, more golden in sun; figures slightly lighter than the niches behind them | `#d9cfb5`; niches/recesses `#a89e88` |
| Towers, lower half | greyer coursed rubble with darker patches | `#bdb5a1`, patches `#a19986` |
| Towers, arcaded upper half (esp. south) | buff/yellow with pale shafts | `#cdbf9c`, shafts `#e4dcc6` |
| Lead roofs | silvery blue-grey, streaked; a few brownish strips | `#a3adb3`, dark seams `#7e8a92` |
| Glass | dark blue-grey by day (stained glass reads nearly black from outside) | `#4c5866`; lit at night warm `#f0c070` |
| Doors | dark oak, almost black-brown | `#4a3a2e` |
| Louvres / deep voids | near-black grey | `#3f4046` |
| Weather-vanes | gilt | `#d9b24c` |
| Moss/lichen on copings (north side, flyer tops) | green-grey | `#8f9a6e` |

The project palette's `stone` (`#e3dccb`) is a reasonable sunlit tone for the ink-and-wash look but paler than
reality; use `stone_dark`/a greyer tint for the tower bases so the Norman work reads as older than the Gothic.

## Orientation clues

- West front faces **Cathedral Yard / Broadgate** (paved forecourt, setts and slabs). North side faces **Cathedral
  Green** (lawns, diagonal paths, the white seated **statue of Richard Hooker** on a plinth inside low railings,
  roughly north of the nave) with **Cathedral Yard/Cathedral Close's row of houses, Mol's and St Martin's** across
  the lawn to the north `[13]`.
- South side is enclosed: cloister garth, Chapter House, Bishop's Palace gardens. East end faces gardens and the
  city wall beyond.
- From the north-east the Lady Chapel and east gable are seen above trees `[06]`.

## Things NOT to get wrong

- No central tower, no spire, no western towers. The towers are in the **middle of the long sides**.
- The towers are **Norman** (round arches, blind arcades) — do not give them Gothic pointed belfry windows — while
  everything else is Decorated Gothic (pointed, traceried).
- The roof is **lead grey**, not slate-blue, not copper-green, not tiled red.
- The image screen is **low** (a third of the front's height) and has a **flat battlemented top**; the great window
  stands *behind and above* it, not within it.
- The two towers are similar, not identical (north: interlace band + small arcade; south: roundel band, sharper spirelets).
- Do not model St Mary Major church or any building on the forecourt — it is open paving.
- No scaffolding (several photos show temporary scaffolding at the west end).

## Check of our current model (`landmarks/cathedral.mjs`)

Most important first. "Photo" = evidence image number.

1. **East arm is two bays too long.** The model has 7 nave bays (x = −47…−11) but **9** quire bays (x = 11…59) and puts
   the east gable at `XE = 62`. Aerial `[14]` shows the high roof extending the same distance either side of the
   towers (≈ 233 px west vs ≈ 222 px east of the tower), and the east arm reads as 7 bays. **Set `XE ≈ 50`** (7 bays of
   6 m from x = 8), and move the ambulatory + Lady Chapel west by the same 12 m (Lady Chapel east wall ≈ x = 78).
   The `meta.footprint` ring must be shortened to match. Confidence: high on the bay count/symmetry, medium on
   the exact metres — **confirm against the OSM footprint** when `.cache/osm` is populated (the LiDAR footprint is
   stair-stepped and merges neighbours, so it was not usable for this).
2. **Transept roofs are missing.** Between each tower and the main vessel the aisle is replaced by a full-height
   transept bay with its own pitched lead roof running N–S into the main roof `[16]`. In the model the low aisle
   box and lean-to run straight past the towers. Add, for each side, a wall box x ∈ [−6.7, 6.7], z from `CW` to the
   tower's inner face, up to `yC`, plus a `gableZ` lead roof (ridge ≈ `yR − 0.5`). The towers' inner faces are then
   correctly buried.
3. **West gable stage is wrong.** Add a horizontal **battlemented parapet at ≈ 24–25 m** across the nave front between
   the turrets, set the gable back ≈ 1.5–2 m behind it, and replace the small lancet (`win(…, 24.2, …, 2.6, 3.4)`)
   with a **wide traceried gable window ≈ 5.5 × 4.5 m**. Corner turrets should end in a small battlemented cap
   *then* the pinnacle `[04]`,`[05]`.
4. **Great west window**: make it **9 lights (8 mullions)**, ≈ 9–9.5 m wide (model 8.4 m, 7 mullions), and enlarge the
   wheel in the head to ≈ 5.5 m diameter (model ring r ≈ 2.0–2.35 → use r ≈ 2.7 with ~12 spokes/petals, not 8). Add the
   two **niched buttresses with pinnacles** flanking it, rising from the screen's inner piers to ≈ 17–18 m.
5. **North porch: wrong bay and wrong shape.** Model: centred x = −29 (4th bay from the tower) with a gabled lead
   roof. Photo `[10]`: it sits under the **3rd** clerestory window west of the tower → **x ≈ −23**; it is a
   **flat-topped, battlemented two-storey block ≈ 11–12 m high** whose front is three steep crocketed gables
   (door + two niches). Remove the `gableZ` roof; update the footprint notch (currently x ∈ [−32.7, −25.3]). Confirm
   x against OSM.
6. **Tower transept windows are ≈ 6 m too low.** Model: `win(0, 5, …, 5.4, 8.4)` → 5–13.4 m. Photo `[10]`: sill ≈ 11 m,
   apex ≈ 20 m, breaking through the first string course. Use `win(0, 11, …, 5.4, 9)`.
7. **Tower stage layout.** Model: arcades start at 14.9 m in four equal tiers (7/7/5/3 arches). Real (north tower):
   plain to ≈ 17 m, then tall arcade (≈ 6 arches) / narrow decorative band / tall arcade with two small windows /
   low arcade of ≈ 10–12 tiny arches / belfry with **three louvred openings alternating with blind arches** /
   battlements. South tower: swap the decorative band for a **row of ≈ 6–7 roundels** and drop the tiny arcade.
   Differentiating the two towers is a cheap, strong recognisability win.
8. **Tower turrets and caps.** Keep the height (turret tip ≈ 48 m is about right), but: corner shafts below the parapet
   should be shallow flat pilasters (project ≈ 0.3 m, not a 3 m box standing 0.6 m proud all the way up); above the
   parapet a square panelled turret ≈ 3 m with mini-battlements; the spirelet must be **slim** (base radius ≈ 1.0–1.2 m,
   model 1.75 m) with a gold vane. Delete the 4-sided lead pyramid on the tower top (`ConeGeometry(TH*1.1, 2.6, 4)`):
   nothing rises above the battlements between the turrets except a flagpole on the north tower.
9. **Parapets and windows of the side elevations.** Aisle and clerestory parapets are **battlemented** (model: plain
   bands). Windows are much wider than modelled: aisle ≈ 4.4 × 6.8 m (model 3.3 × 5.8), clerestory ≈ 4.4 × 5.5 m
   (model 3.6 × 5.8), 4–5 lights with a big circle in the head. Raise the aisle parapet top to ≈ 12 m (model 11.4).
10. **South nave buttresses are too shallow.** Model: every buttress projects 3.1 m both sides. South side `[07]`,`[18]`:
    ≈ 5.5–6 m, triple-stepped with gabled copings and a walk-through arch at the base, two pinnacles each. North
    side ≈ 2.5–3 m is fine.
11. **East gable** needs a **circular rose window in the gable** above the east window, a cross on the apex, and
    battlemented turret caps `[01]`,`[15]`. The Lady Chapel should show an **embattled parapet with corner pinnacles**
    as its dominant top line rather than a prominent steep gable roof.
12. **Missing St Edmund's chapel** at the north-west corner (box ≈ 6 × 3 m, aisle height, embattled, 2-light window
    west and a large window north) `[04]`,`[10]`.
13. **Image screen detail**: fine in height and door layout. Improve by (a) making the lowest tier clearly smaller
    than the two main figure tiers, (b) using ≈ 0.9 m niche spacing, (c) letting only the two inner piers continue
    upward (item 4) — the outer corner piers stay low. Width: photos suggest the screen may be ≈ 27–29 m wide rather
    than 25.2 m (perspective makes this uncertain by ±2 m); check against OSM before changing.
14. **Colour**: tint the towers' lower half greyer/darker than the Gothic body; make the west front the creamiest
    element; keep lead as is (`lead #a9b6bd` is close; real ≈ `#a3adb3`).
15. **Roof texture**: vertical seam lines on the lead and a faint cresting line on the ridge would sell "lead" in the
    ink style at almost no cost.
16. Not checked (no usable photo): Chapter House size/roof, cloister range, exact chapel layout round the east arm.
