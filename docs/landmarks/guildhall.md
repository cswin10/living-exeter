# Exeter Guildhall, High Street — modelling fact sheet

Landmark id: `guildhall`. Sizes are photo estimates; take plot width and depth from OSM. Reference photos:
`.cache/ref/guildhall/NN.jpg` (git-ignored).

## Sources

<!--SOURCES-->

`[05]` is an old monochrome photograph (same portico, darker unpainted stone) — used only to confirm the shape.

## Massing

- The recognisable part is the **portico**: a two-storey stone frontispiece that **projects ≈ 4 m out over the
  pavement**, so pedestrians walk underneath it between its columns. ≈ **9.5–10.5 m wide × ≈ 4 m deep × ≈ 11–12 m to
  the top of the balustrade** (estimate from figures in the photos).
- Behind it the hall itself is a long gabled medieval hall running back from the street (not visible from the
  High Street; use the OSM footprint with a plain slate gable roof ≈ 12 m ridge).
- Above the portico: a **small hipped roof with two triangular gablets** facing the street (grey slate/boarded
  fronts), set behind the balustrade. **Two white flagpoles** rake outward from the roof.
- It sits **flush in the continuous street frontage**, with taller buildings either side.

## Facade, storey by storey `[01]`,`[02]`,`[03]`

1. **Ground storey — open arcade**: **four stout round granite columns** on big square bases (each ≈ 0.6 m diameter,
   ≈ 2.8 m shaft) carry **three round arches across the front**; **one arch on each side** (return) spans the
   pavement. Under the arcade, set back: the hall's street wall with a big round-arched doorway and dark double
   door in the centre, black iron railings between the outer columns and the wall, hanging flower baskets in the
   arches.
2. **Frieze / bracket zone (very heavy)**: above each column a large **scrolled console bracket** carries a
   projecting block; between them a deep strap-work frieze. This overhanging, encrusted band is ≈ 2 m deep and is
   what makes the portico look top-heavy.
3. **Upper storey**: **three large mullion-and-transom windows** (each 4 lights wide × 2 high, small leaded panes),
   one per bay. Between and outside them **four pairs of slim fluted columns with Corinthian capitals** on tall
   pedestals. Side returns have one similar window each.
4. **Top**: bold cornice, then a **balustrade** of turned balusters with a solid pedestal over each column pair.

## Materials and colours

| Element | Description | Hex |
|---|---|---|
| Upper stonework | pale limestone, limewashed/cream, grubby in the recesses | `#e6dfcf`; shadow `#b9b1a0` |
| Ground-floor columns | speckled grey granite, unpainted | `#9d9a93` |
| Windows | dark glass, cream stone mullions | `#3e4348` |
| Door | dark brown oak | `#4b3626` |
| Roof gablets | grey slate / weatherboard | `#8b8f92` |
| Railings | black | `#1d1d1f` |
| Flagpoles | white | `#f1f1ee` |

## Five most recognisable features (ranked)

1. **Portico standing on columns over the pavement** — you walk through it.
2. **Round arches on fat grey granite columns** at street level.
3. **Paired slender columns and big gridded windows** above.
4. **Chunky scrolled brackets** and the top **balustrade**.
5. Cream stone against plainer painted neighbours, with two flagpoles.

## Orientation clues

- On the **north-west side of the High Street**, facing south-east, roughly midway along the old (upper-middle)
  part of the street.
- **Left as you face it**: a 4-storey white-painted building with a black-painted pub front at ground floor
  (the pub's name is on OSM; a narrow passage runs between). **Right**: a narrow shop building, then a cream
  Italianate stone building with a grand cornice.
- The carriageway in front is a bus/pedestrian street with wide slab pavements.

## Things NOT to get wrong

- The portico must **overhang the pavement on columns** — not a flat facade with applied columns.
- Arches are **round**, not pointed. Style is Elizabethan classical, not Gothic.
- Do not make it tall: it is **lower than its neighbours** (2 storeys vs their 4).
- Colour is cream/off-white, not red Heavitree stone.

## As modelled (`landmarks/guildhall.mjs`)

- Portico 9.8 m wide × 3.65 m deep (the OSM outline shows exactly this step forward of the neighbours);
  balustrade top 11.4 m, gablets to ≈ 13 m. Hall behind: plain box 25 m deep with a slate gable roof.
- Strap-work, capitals and the carved brackets are reduced to stepped blocks and a half-round scroll.
- Under the arcade: doorway, two windows and railings as in `[03]`; no notice boards, no lettering.
