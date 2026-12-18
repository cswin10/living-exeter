# Playtest 2 (independent), 18 Dec 2026

Played in Chromium (software GL, 10 to 28 fps) against the dev server, `quality=medium`, weather always forced in the URL.
Desktop 1280x800 with real keyboard input; phone 390x844 with real touch events (joystick, pinch).
Sampled: day clear (`t=13`), dusk clear and dusk rain (`t=16.3`), night clear and night rain (`t=22`), day rain.
No page errors or console errors in any session. Screenshots are in this folder (40 files).

Base URL for every repro: `http://localhost:5173/?quality=medium&t=13&weather=clear&` plus the part given.
Yaw convention: 0 looks towards -z.

## What held up

- **Quay edge**: 12 pushes straight at the river along the whole Quay (x -118..76, z 443..589), two long diagonal
  scrapes along the edge, and four joystick pushes on the phone. The walker never entered water, never dropped, never left
  the paving. Bollards block and can be walked round.
- **Bridge decks, straight crossing**: all 15 decks crossed end to end with W held. The walker stood on the deck every
  time and was never in water. Footbridge railings hold when pushed square on (both sides, every footbridge).
- **Other people on decks**: figures walk on the Cricklepit deck and the leat footbridge at deck height
  (`bridge-cricklepit-deck-people-phone.jpg`).
- Under the **south** Exe bridge the bank path stays low (y 5.7 to 6.1) and passes under the deck correctly.

## Bugs

Severity: **high** = breaks the walk or the illusion badly; **medium** = visible and wrong; **low** = untidy.

| # | Bug | Where (x,z) | Repro (append to base URL) | Severity | Screenshot |
|---|-----|-------------|----------------------------|----------|------------|
| 1 | **Fall through the gap between road deck and footway deck on both Exe Bridges.** There is a walkable slot about 0.5 m wide between the two decks. Walking diagonally across the road deck drops the walker 2.3 m to river level (y 5.70), where they stand on the water under the bridge and cannot go forward. Walking backwards pops them 2.3 m back up onto the deck. On the south bridge you can then walk about on the water under the deck. Reproduced with keyboard and with the phone joystick. | North: falls at (-580.2,414.2). South: falls at (-454.1,533.6) | `pos=-578.2,441&yaw=0.379`, hold W (+Shift). South: `pos=-440,495&yaw=3.16`, hold W | high | `bug01-exe-bridge-north-fell-between-decks-desktop.jpg`, `bug01-exe-bridge-north-fell-between-decks-phone.jpg` |
| 2 | **Bank path under the north Exe bridge runs into a solid wall, then the walker pops up onto the road.** The riverside cycleway is mapped to pass under the bridge end. The bridge end is drawn as a solid slab; walking the path lifts the walker from y 6.3 to 7.8 onto the carriageway, carries them across it, and drops them to 5.7 on the far side. | (-569,400) to (-580,396) | `pos=-559.5,404.4&yaw=1.19`, hold W | high | `bug02-exe-north-bank-path-meets-solid-wall.jpg` |
| 3 | **Abrupt drops at bridge ends.** Decks sit 1.5 to 2 m below the ground at their ends, so the walker is dropped or lifted over 1 to 4 m of travel. Worst: canal basin footbridge, 1.6 m in about 1.2 m. Cricklepit west end: 8.7 to 6.6 in 7 m, then the deck climbs 2.3 m to the east bank (the real bridge is level). Exe north road deck: 9.9 to 8.4 in 4 m; Exe south: 9.8 to 7.9 in 5 m. | (180,869); (-172,497); (-580,458); (-431,478) | `pos=183.7,867.1&yaw=2.24`, hold W | medium | `bridge-cricklepit-west-approach-slabs.jpg`, `bridge-exe-south-end-untidy-approach.jpg` |
| 4 | **Invisible blocker on the Quay edge.** Walking downstream along the edge at a shallow angle, the walker stops dead and stays stuck (0.1 m of movement in 3 s, 18 s in the first run). Nothing is drawn there. The collision map shows short wall pieces in open paving. | (-67.5,466.5) | `pos=-82,458.7&yaw=-2.61`, hold W+Shift | medium | `bug04-quay-invisible-blocker-stuck.jpg` |
| 5 | **A brick tower block is fused to the Cathedral.** An orange-brick block about ten storeys high with generic windows stands against the south side of the Cathedral, visible from Palace Gate, South Street and the city view. Probably a leftover generated building under the landmark model. | about (-15,25) | `pos=-30,85&yaw=-0.27` | high | `bug05-cathedral-brick-tower-block.jpg`, `street-palace-gate-brick-tower-by-cathedral.jpg` |
| 6 | **Water drawn on top of the paving** at the upstream end of the Quay (a flat blue triangle at the walker's feet), and patches of leat water showing through the ground beside the leat footbridge. | (-114,443); (-125,433) | `pos=-112,440&yaw=2.43`; `pos=-122.5,431.6&yaw=2.22` | medium | `bug06-quay-upstream-water-triangle-on-paving.jpg`, `bridge-leat-footbridge-water-patches.jpg` |
| 7 | **Tall blank grey slab walls around the Cathedral Green and in Cathedral Close.** Standing by Mol's, a featureless grey wall above eye level fills the view. A second paper-thin slab cuts diagonally across the paving further along the Close. | (-5,-78); (55,-30) | `pos=-5,-78&yaw=0.51`; `pos=62,-32&yaw=0.9` | high | `street-cathedral-close-mols-blank-wall.jpg` |
| 8 | **A huge curved 8-storey block** faces the north Exe bridge. I know of no such building there; it dominates every view from the bridge. Needs checking against the source data. | about (-570,335) | `pos=-579,448&yaw=-0.12` | medium | `exe-bridges-north-drum-building.jpg` |
| 9 | **Street nameplate lying at ground level, tilted**, at the east end of Miller's Crossing. | (-673,-27) | `pos=-673.2,-26.6&yaw=1.37` | low | `bridge-millers-crossing-plank-and-sign-on-ground.jpg` |
| 10 | **Trees and a lamp post standing in the carriageway.** Trees in the roadway on South Street and Fore Street; a lamp post in the middle of the Gandy Street junction. | (-95,125); (-275,95); (-80,-222) | `pos=-104,117&yaw=-2.46` | medium | `street-south-trees-in-road.jpg`, `street-gandy-south-dusk-rain-lamp-in-road.jpg` |
| 11 | **Passers-by walk straight through the camera.** A figure fills the screen, then clips through. Seen on the Quay and on Cricklepit Bridge, day and rain. | (-26,477); (-145,520) | `pos=-25.9,476.8&yaw=-2.23`, wait | medium | `quay-edge-passerby-through-camera-phone.jpg`, `quay-edge-rain-desktop.jpg` |
| 12 | **Phone: the control hint sits on top of the status line**, so neither reads. In the city view it still says "Left thumb walks", which is wrong there. | HUD | any phone-size page | low | `street-gandy-night-rain-phone-hint-overlap.jpg`, `city-night-centre-phone-hint-overlaps-status.jpg` |
| 13 | **Pushing square into a footbridge railing slides the walker along the deck** (15 to 20 m in about 4 s at `speed=3`). | Cricklepit (-145,520) | `speed=3&pos=-145.2,519.7&yaw=-0.69`, hold W | low | none |
| 14 | **Street-name signs on tall thin posts** stand in the paving and at the water's edge ("THE QUAY", "WEIRFIELD PATH" side by side on the quay edge; "HIGH STREET", "CATHEDRAL YARD", "SOUTHERNHAY WEST"). Exeter's nameplates are on walls. | (74,584); (-150,-5); (215,-100) | `pos=74,584&yaw=-2.17&zoom=0.14` | low | `quay-wall-end-downstream-signs.jpg` |
| 15 | **No ferry and no ferry landing.** Nothing on either bank marks the Butts Ferry crossing; there is no ferry way in the data. | Quay, about (-40,470) | `pos=-83,503&yaw=-0.60` | low | `quay-wall-from-far-bank-desktop.jpg` |

Not reproduced: an apparent fall off the lock footbridge at (396,899). That deck is mapped as a ramp down to water level
(y 2.9), so the low reading is the ramp, not a fall. The ramp does end at the waterline, which looks odd.

## The ten weakest things

Judged on two questions: does it look like Exeter, and is it beautiful? Worst first.

1. **The Cathedral precinct is wrong where it matters most.** A brick tower block is welded to the Cathedral (bug 5), and
   the Green and Close are fenced by tall blank grey slabs (bug 7). The real place is open lawn, low walls, cobbles and
   the west front. This is the first place anyone from Exeter will look, and it fails both questions.
2. **The Exe Bridges are broken to walk and dull to look at.** You fall between the decks (bug 1), the bank path hits a
   wall (bug 2), and each bridge is a featureless concrete plank with untidy box parapets at the ends. From the city view
   they are bare slabs with no piers, no shadow and no railings showing.
3. **Every bridge is the same plank.** Cricklepit is a suspension bridge and Miller's Crossing is a cable-stayed bridge
   with a tall mast; both are drawn as a flat deck with the same dark railing, Cricklepit on a 2.3 m slope. Nobody would
   recognise either. Approaches are stacked slabs with pieces hanging over the water.
4. **The ground is one pale wash everywhere.** Road, pavement and square are the same tone, separated by a wobbly
   hand-drawn line. High Street reads as a wide empty grey road rather than a paved shopping street; on a phone the lower
   half of the screen is blank ground. Only Gandy Street has a surface with character.
5. **Night looks like snow.** At `t=22` the ground is bright blue-white and the lamps light nothing: a small halo at the
   lamp head, no pool on the paving. In the city view the lamps are pin-pricks and the Cathedral is unlit. Lit windows
   are the only thing that works.
6. **Shopfronts are flat coloured boards with blank glass.** Gandy Street has the right narrowness, hanging signs and
   festoon lights, but every front is a tall flat panel with empty panes, the hanging signs are blank, and at night
   every shop window is the same flat beige rectangle. No names, no depth, no doors you believe in.
7. **High Street and South Street are generic.** Apart from the Guildhall and one timber-framed front, the fronts are
   repeated boxes in three colours. There is an unexplained windowless brick pier at the west end of High Street
   (`street-high-west-day-desktop.jpg`), and trees stand in the road (bug 10).
8. **Rain is thin.** A few long grey streaks close to the camera, no wet sheen on the ground, no change to the river;
   from the city view rain shows only as dark blotches on the paving. At dusk the rain falls from a pink sunset sky.
9. **The Quay is the best area but still short of the real one.** The wall, bollards, Transit Shed canopy and
   warehouses read well from the far bank. Against that: plain paving instead of setts, no boats, no ferry, no steps or
   rings, signposts planted at the water's edge, water drawn over the paving at the upstream end (bug 6), and an
   invisible blocker on the edge (bug 4).
10. **City view trees and edges.** Winter trees are sparse black scribbles that read as ink blots on the lawns; large
    flat grey roofs dominate the centre; the model ends in a hard square edge on blank paper. Towards the sun the
    daytime sky burns out to white (`bridge-exe-south-deck-washed-out-phone.jpg`).

## Could not test

- **Frame rate and feel on real hardware.** Everything ran on software GL; nothing here says how it performs on a phone.
- **Z-fighting and shimmer.** I judged from stills. None is visible in them, but flicker needs motion on a real GPU.
- **Sound.** Not tested.
- **High quality setting.** Not tested (too slow here); all findings are at `quality=medium`.
- **Trew's Weir suspension bridge** (515,1010). It sits on the map edge and is not built as a deck; the walker crosses on
  flat "paving" with no bridge drawn. I did not investigate further.
- **Bridges at the far north-west** (-1060..-1164, -990..-1009) were crossed and held, but I took no close look at them.
- **Other weather presets** (storm, fog, snow, wind) and other seasons. Trees were bare throughout (December).
- **Southernhay West, Palace Gate, Fore Street at night or in rain.** Seen by day only.
