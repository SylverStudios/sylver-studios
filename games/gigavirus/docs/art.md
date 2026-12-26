# Gigavirus art (passes 1 and 2)

Generated with Retro Diffusion (RD) through its MCP server, then cleaned and hand-edited locally: pass 1 (The Dish, Classic strain, first icons) in Capy thread KING-14, pass 2 (The Vein, The Cortex, the Phage, Spore and Prion strains, the remaining mutation and Gene Bank icons, the amoeba re-do and palette-cycle loops) in SLOP-14. The game loads only what `manifest.json` lists; every file here is a transparent PNG at its exact native size, except the opaque `bg.*.base` tiles and the `ui.panel` and `ui.button` 9-slices.

## Conventions

- `manifest.json` is a JSON array of art entries in the design doc section 12 format: `key`, `file`, `type`, `frameWidth`, `frameHeight`, `frames`, `fps`, `loop`, `bodyRadius`, and the optional `originX`/`originY` and `slice`. `file` is relative to this `art/` directory. Stills are `image` entries (`frames` 1, `fps` 0, `loop` false). The 28 `sheet` entries are palette-cycle loops: single-row horizontal strips of 8 frames, played at 6 fps and looping (see Palette-cycle loops).
- `bodyRadius` is present only on player tiers, creatures, bosses and boss parts. It is the radius, in native pixels, of the circle with the same area as the solid body: the opaque mask after a morphological opening that strips spike tips, cilia, flagella and thin pseudopod ends (opening radius 0-6 px by sprite size), largest component, holes filled. Bodies are centred on the canvas within 2 px except where the entry carries the solid-body centre as `originX` / `originY` (native pixels from the top-left): `player.prion.t2` (24.2 / 26.4), `player.prion.t3` (48.5 / 53.0), `player.prion.t4` (63.8 / 68.9), `mob.dish.rotifer` (74.5 / 63.7), `mob.cortex.microglia` (38.7 / 32.4), `boss.macrophage` (122.9 / 130.7).
- Sprites face right where a facing exists (bacillus, vibrio, paramecium, rotifer, microglia, Warden, Macrophage maw). No glow, coloured outline or drop shadow is baked in; the engine adds edibility outlines and bloom.
- 9-slice insets are in each entry's `slice` field: `ui.panel` 12 px and `ui.button` 8 px on every side.
- Icons are 32x32 with 16 colours or fewer (except `icon.mut.capsid`, shipped as generated). Several icons touch the canvas edge: apex, cilia, flagella, mitosis, storm, titan (pass 1) and chain, parasite, symbiosis, reinforced, medium, quick, reroll (pass 2).

## Palette-cycle loops

Each sheet is its shipped still with colour changes only: every frame steps pixels up or down the sprite's own colour ramp. Alpha is byte-identical across all 8 frames, so the engine outline (built from the union of frames) and the measured `bodyRadius` are exactly the still's on every frame. Every frame uses only colours already in the still, except `boss.warden`, whose flare frames restore its original lightning colours over the dimmed rest state. The loop is seamless (frame 8 flows into frame 1), and frame 0 is a complete rest frame for static uses (title drifters, pause and summary icons). Creatures start on a random frame, so a crowd does not pulse in step.

| key                        | loop                                                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `player.classic.t1`        | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the spikes and the outer rim   |
| `player.classic.t2`        | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the spikes and the outer rim   |
| `player.classic.t3`        | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the spikes and the outer rim   |
| `player.classic.t4`        | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the spikes and the outer rim   |
| `player.phage.t1`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the spikes and the outer rim   |
| `player.phage.t2`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the spikes and the outer rim   |
| `player.phage.t3`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the spikes and the outer rim   |
| `player.phage.t4`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the spikes and the outer rim   |
| `player.spore.t1`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the outer rim and plates       |
| `player.spore.t2`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the outer rim and plates       |
| `player.spore.t3`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the outer rim and plates       |
| `player.spore.t4`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the outer rim and plates       |
| `player.prion.t1`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the outer rim and plates       |
| `player.prion.t2`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the outer rim and plates       |
| `player.prion.t3`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the outer rim and plates       |
| `player.prion.t4`          | core breathes one step on a fixed disc (0.3 of the body radius, half-dithered on the in-between frames); a shimmer travels around the outer rim and plates       |
| `mob.dish.mote`            | centre twinkle                                                                                                                                                   |
| `mob.vein.antibody`        | a shimmer sweeps the lilac shaft; the amber ends stay fixed                                                                                                      |
| `mob.cortex.interneuron`   | core pulse plus a glimmer on the cyan tip knobs                                                                                                                  |
| `mob.cortex.microglia`     | a shimmer band sweeps along the body                                                                                                                             |
| `mob.cortex.neuron`        | inner soma glow (0.55 of the radius, one step)                                                                                                                   |
| `mob.cortex.spark`         | two glints orbit the hot core; the dark slash and rim never change                                                                                               |
| `mob.cortex.transmitter`   | a glint orbits the four beads                                                                                                                                    |
| `boss.colony`              | dark pits and bright rind bumps glimmer on independent phases                                                                                                    |
| `boss.colony.nodule`       | centre pulse, up to 3 steps, distinct from the rind's random glimmer                                                                                             |
| `boss.macrophage`          | amber granules glimmer, each on its own phase                                                                                                                    |
| `boss.macrophage.lysosome` | honey core pulse, 2 steps; original amber shell recoloured with the pinch and Macrophage membrane palettes; mask and glint unchanged                             |
| `boss.warden`              | back lightning rests one step dim; a flare band restores the original lightning colours and travels from the hood to the tentacles once per loop; the eye pulses |

## Style recipe for later passes

- Model and style: RD Lite `rd_lite__scifi` for sprites, UI and icons ($0.05 per image at any size). RD Core `rd_core__scifi` for canvases under 32 px (mote, coccus, capsid pip; $0.10 per image). `rd_lite__painterly` for the background, `rd_lite__typography` for the logo, `rd_lite__ui_panel` for the UI kit.
- Reference images: `player.classic.t3.png` is the style anchor for every creature, boss and player tier. `icon.mut.capsid.png` is the reference for round emblems (chemotaxis, aura, dormant, storm) and the HUD pieces; leave the reference off for icons whose shape matters (a round reference turned a whip-tail prompt into a ring).
- Prompt shape: subject first with named hex colours, then `seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side`, a coverage hint (`fills about 80% of the canvas`), and a flat background with `remove_bg=true`. Use `on a plain white background` for saturated subjects and `on a plain flat mid-grey background` for pale ones (mote, amoeba, rotifer).
- Icons: `a game mutation icon: <one emblem>, bold simple emblem with a strong silhouette, small palette of <hue> tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow`, one distinct dominant hue per icon.
- Retro Craft (`rd_craft__texture`, `rd_craft__item`) was tested and dropped: its textures failed the seam check and were far too bright, and its icons came out soft (250-400 colours at 32 px).
- Pass 2 ran on the RD Starter plan. Each new strain has its own t3 anchor (`player.phage.t3`, `player.spore.t3`, `player.prion.t3`) as the reference for its other tiers; stage creatures keep `player.classic.t3` as the style anchor. Backgrounds were remapped onto a fixed 6-colour stage ramp after a half-roll cross-fade for the wrap.
- RD animation jobs were tested and dropped (player idle flattened the core and moved the silhouette; the Macrophage idle closed the maw and lost colours). Idle motion is engine-procedural plus the palette-cycle loops above.

## Assets

`Cost` is the price of the generation call that produced the take (calls return 1-4 takes; a shared call is listed on each asset it fed). Pass-2 calls were billed to the RD Starter plan, so their rows show `plan` with the call's list price.

| key                        | file                           | size       | bodyRadius | style                 | seed          | reference                 | cost              | post-processing                                                                                                                                                                                                                                                                      | prompt                                                                                              |
| -------------------------- | ------------------------------ | ---------- | ---------- | --------------------- | ------------- | ------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `player.classic.t1`        | `player.classic.t1.png`        | 32x32 x8   | 10.2       | `rd_lite__scifi`      | 1411 (take 0) | anchor t3                 | $0.10             | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_t1__rd_lite__scifi__s1411](#player_t1__rd_lite__scifi__s1411)                               |
| `player.classic.t2`        | `player.classic.t2.png`        | 48x48 x8   | 15.2       | `rd_lite__scifi`      | 1412 (take 1) | anchor t3                 | $0.10             | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_t2__rd_lite__scifi__s1412](#player_t2__rd_lite__scifi__s1412)                               |
| `player.classic.t3`        | `player.classic.t3.png`        | 96x96 x8   | 32.4       | `rd_lite__scifi`      | 1402 (take 0) | none (this is the anchor) | $0.10             | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_t3__rd_lite__scifi__s1402](#player_t3__rd_lite__scifi__s1402)                               |
| `player.classic.t4`        | `player.classic.t4.png`        | 128x128 x8 | 44.2       | `rd_lite__scifi`      | 1414 (take 1) | anchor t3                 | $0.10             | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_t4__rd_lite__scifi__s1414](#player_t4__rd_lite__scifi__s1414)                               |
| `player.phage.t1`          | `player.phage.t1.png`          | 32x32 x8   | 9.2        | `rd_lite__scifi`      | 2410 (take 1) | phage t3 anchor           | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_phage_t1__rd_lite__scifi__s2410](#player_phage_t1__rd_lite__scifi__s2410)                   |
| `player.phage.t2`          | `player.phage.t2.png`          | 48x48 x8   | 12.4       | `rd_lite__scifi`      | 2411 (take 1) | phage t3 anchor           | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_phage_t2__rd_lite__scifi__s2411](#player_phage_t2__rd_lite__scifi__s2411)                   |
| `player.phage.t3`          | `player.phage.t3.png`          | 96x96 x8   | 24.6       | `rd_lite__scifi`      | 2404 (take 0) | none                      | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_phage_t3__rd_lite__scifi__s2404](#player_phage_t3__rd_lite__scifi__s2404)                   |
| `player.phage.t4`          | `player.phage.t4.png`          | 128x128 x8 | 33.3       | `rd_lite__scifi`      | 2412 (take 1) | phage t3 anchor           | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_phage_t4__rd_lite__scifi__s2412](#player_phage_t4__rd_lite__scifi__s2412)                   |
| `player.spore.t1`          | `player.spore.t1.png`          | 32x32 x8   | 14.0       | `rd_lite__scifi`      | 2413 (take 0) | spore t3 anchor           | plan ($0.10 list) | review: core lifted (dark ring around it recoloured warm orange, surrounding indigo lifted to violet); palette-cycle sheet (see Palette-cycle loops)                                                                                                                                 | [player_spore_t1__rd_lite__scifi__s2413](#player_spore_t1__rd_lite__scifi__s2413)                   |
| `player.spore.t2`          | `player.spore.t2.png`          | 48x48 x8   | 20.4       | `rd_lite__scifi`      | 2414 (take 0) | spore t3 anchor           | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_spore_t2__rd_lite__scifi__s2414](#player_spore_t2__rd_lite__scifi__s2414)                   |
| `player.spore.t3`          | `player.spore.t3.png`          | 96x96 x8   | 41.4       | `rd_lite__scifi`      | 2402 (take 0) | none                      | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_spore_t3__rd_lite__scifi__s2402](#player_spore_t3__rd_lite__scifi__s2402)                   |
| `player.spore.t4`          | `player.spore.t4.png`          | 128x128 x8 | 55.0       | `rd_lite__scifi`      | 2415 (take 0) | spore t3 anchor           | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_spore_t4__rd_lite__scifi__s2415](#player_spore_t4__rd_lite__scifi__s2415)                   |
| `player.prion.t1`          | `player.prion.t1.png`          | 32x32 x8   | 10.9       | `rd_lite__scifi`      | 2416 (take 0) | prion t3 anchor           | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [player_prion_t1__rd_lite__scifi__s2416](#player_prion_t1__rd_lite__scifi__s2416)                   |
| `player.prion.t2`          | `player.prion.t2.png`          | 48x48 x8   | 16.7       | `rd_lite__scifi`      | 2417 (take 0) | prion t3 anchor           | plan ($0.10 list) | solid-body centre given by originX 24.2 / originY 26.4; palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                | [player_prion_t2__rd_lite__scifi__s2417](#player_prion_t2__rd_lite__scifi__s2417)                   |
| `player.prion.t3`          | `player.prion.t3.png`          | 96x96 x8   | 32.9       | `rd_lite__scifi`      | 2403 (take 0) | none                      | plan ($0.10 list) | solid-body centre given by originX 48.5 / originY 53.0; palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                | [player_prion_t3__rd_lite__scifi__s2403](#player_prion_t3__rd_lite__scifi__s2403)                   |
| `player.prion.t4`          | `player.prion.t4.png`          | 128x128 x8 | 45.5       | `rd_lite__scifi`      | 2418 (take 0) | prion t3 anchor           | plan ($0.10 list) | solid-body centre given by originX 63.8 / originY 68.9; palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                | [player_prion_t4__rd_lite__scifi__s2418](#player_prion_t4__rd_lite__scifi__s2418)                   |
| `mob.dish.amoeba`          | `mob.dish.amoeba.png`          | 96x96      | 35.8       | `rd_lite__scifi`      | 2315 (take 0) | none                      | plan ($0.20 list) | replaces the pass-1 amoeba (read as a fried egg)                                                                                                                                                                                                                                     | [mob_amoeba__rd_lite__scifi__s2315](#mob_amoeba__rd_lite__scifi__s2315)                             |
| `mob.dish.bacillus`        | `mob.dish.bacillus.png`        | 32x32      | 8.0        | `rd_lite__scifi`      | 1455 (take 0) | anchor t3                 | $0.10             | centre seam column repainted from its neighbour; shifted 3 px left and 1 px up; flagellum tip trimmed to keep a 2 px margin; pass 2 review: perimeter darkened to amber-brown inside the outline (A8640E top, 6E360A bottom) so the gold separates from the danger outline           | [mob_bacillus__rd_lite__scifi__s1455](#mob_bacillus__rd_lite__scifi__s1455)                         |
| `mob.dish.coccus`          | `mob.dish.coccus.png`          | 24x24      | 9.8        | `rd_core__scifi`      | 1421 (take 0) | anchor t3                 | $0.20             | -                                                                                                                                                                                                                                                                                    | [mob_coccus__rd_core__scifi__s1421](#mob_coccus__rd_core__scifi__s1421)                             |
| `mob.dish.mote`            | `mob.dish.mote.png`            | 16x16 x8   | 5.1        | `rd_core__scifi`      | 1451 (take 0) | anchor t3                 | $0.20             | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [mob_mote__rd_core__scifi__s1451](#mob_mote__rd_core__scifi__s1451)                                 |
| `mob.dish.paramecium`      | `mob.dish.paramecium.png`      | 64x64      | 21.9       | `rd_lite__scifi`      | 1423 (take 0) | anchor t3                 | $0.10             | pass 2 review: outer teal band and cilia darkened (value x0.68) so the body separates from the aqua edible outline                                                                                                                                                                   | [mob_paramecium__rd_lite__scifi__s1423](#mob_paramecium__rd_lite__scifi__s1423)                     |
| `mob.dish.rotifer`         | `mob.dish.rotifer.png`         | 128x128    | 34.4       | `rd_lite__scifi`      | 1453 (take 0) | anchor t3                 | $0.10             | shifted 5 px left; the solid body's centre is still 10.5 px right of the canvas centre (mouth end is heavier), so the entry carries `originX` 74.5 / `originY` 63.7                                                                                                                  | [mob_rotifer__rd_lite__scifi__s1453](#mob_rotifer__rd_lite__scifi__s1453)                           |
| `mob.dish.vibrio`          | `mob.dish.vibrio.png`          | 48x48      | 12.0       | `rd_lite__scifi`      | 1452 (take 0) | anchor t3                 | $0.10             | -                                                                                                                                                                                                                                                                                    | [mob_vibrio__rd_lite__scifi__s1452](#mob_vibrio__rd_lite__scifi__s1452)                             |
| `mob.vein.antibody`        | `mob.vein.antibody.png`        | 16x16 x8   | 6.0        | `rd_core__scifi`      | 2108 (take 1) | anchor t3                 | plan ($0.20 list) | two stem columns deleted (16 to 14 px wide) and recentred for a 1 px margin; review: both arm tips and the stem end recoloured amber (FFD45A to 8A4206), a warning that holds through the dark outline phase; palette-cycle sheet (see Palette-cycle loops)                          | [mob_vein_antibody__rd_core__scifi__s2108](#mob_vein_antibody__rd_core__scifi__s2108)               |
| `mob.vein.bcell`           | `mob.vein.bcell.png`           | 96x96      | 37.7       | `rd_lite__scifi`      | 2106 (take 0) | anchor t3                 | plan ($0.10 list) | five enclosed 1-3 px gaps between bristles filled with the darkest neighbour; review: about 30 fine needles replaced by 14 evenly spaced tapered bristles 2 px at the base; one 2 px gap at a bristle base filled; bodyRadius 37.5 to 37.7                                           | [mob_vein_bcell__rd_lite__scifi__s2106](#mob_vein_bcell__rd_lite__scifi__s2106)                     |
| `mob.vein.clot`            | `mob.vein.clot.png`            | 24x24      | 8.8        | `rd_core__scifi`      | 2103 (take 0) | anchor t3                 | plan ($0.20 list) | two 1 px enclosed holes filled with the darkest neighbour; review: redrawn by hand as three lobes with one broad red highlight on the upper-left lobe and a pale fibrin strand (8 colours); bodyRadius kept at 8.8                                                                   | [mob_vein_clot__rd_core__scifi__s2103](#mob_vein_clot__rd_core__scifi__s2103)                       |
| `mob.vein.lymphocyte`      | `mob.vein.lymphocyte.png`      | 48x48      | 18.8       | `rd_lite__scifi`      | 2104 (take 0) | anchor t3                 | plan ($0.10 list) | -                                                                                                                                                                                                                                                                                    | [mob_vein_lymphocyte__rd_lite__scifi__s2104](#mob_vein_lymphocyte__rd_lite__scifi__s2104)           |
| `mob.vein.monocyte`        | `mob.vein.monocyte.png`        | 128x128    | 47.7       | `rd_lite__scifi`      | 2107 (take 1) | anchor t3                 | plan ($0.10 list) | kidney notch carved into the oval nucleus by hand: hilum refilled with the neighbouring cytoplasm colour, nucleus edge and halo re-outlined                                                                                                                                          | [mob_vein_monocyte__rd_lite__scifi__s2107](#mob_vein_monocyte__rd_lite__scifi__s2107)               |
| `mob.vein.neutrophil`      | `mob.vein.neutrophil.png`      | 64x64      | 24.9       | `rd_lite__scifi`      | 2105 (take 1) | anchor t3                 | plan ($0.10 list) | -                                                                                                                                                                                                                                                                                    | [mob_vein_neutrophil__rd_lite__scifi__s2105](#mob_vein_neutrophil__rd_lite__scifi__s2105)           |
| `mob.vein.platelet`        | `mob.vein.platelet.png`        | 16x16      | 6.5        | `rd_core__scifi`      | 2102 (take 1) | anchor t3                 | plan ($0.20 list) | one interior column deleted (15 to 14 px wide) and recentred for a 1 px margin                                                                                                                                                                                                       | [mob_vein_platelet__rd_core__scifi__s2102](#mob_vein_platelet__rd_core__scifi__s2102)               |
| `mob.vein.redcell`         | `mob.vein.redcell.png`         | 32x32      | 12.8       | `rd_lite__scifi`      | 2101 (take 0) | anchor t3                 | plan ($0.10 list) | -                                                                                                                                                                                                                                                                                    | [mob_vein_redcell__rd_lite__scifi__s2101](#mob_vein_redcell__rd_lite__scifi__s2101)                 |
| `mob.cortex.astrocyte`     | `mob.cortex.astrocyte.png`     | 48x48      | 12.9       | `rd_lite__scifi`      | 2304 (take 0) | anchor t3                 | plan ($0.10 list) | 1 px border cleared (arm tips touched the canvas edge); review: pink core recoloured pale lavender (away from the Classic core); web spokes lifted about 45% in value                                                                                                                | [mob_cortex_astrocyte__rd_lite__scifi__s2304](#mob_cortex_astrocyte__rd_lite__scifi__s2304)         |
| `mob.cortex.glia`          | `mob.cortex.glia.png`          | 32x32      | 11.9       | `rd_lite__scifi`      | 2303 (take 0) | anchor t3                 | plan ($0.10 list) | hue +14 deg (teal 186 to teal-blue 200) to stay clear of the aqua edible outline; review: outer facets (beyond 7.5 px from the centre) darkened                                                                                                                                      | [mob_cortex_glia__rd_lite__scifi__s2303](#mob_cortex_glia__rd_lite__scifi__s2303)                   |
| `mob.cortex.interneuron`   | `mob.cortex.interneuron.png`   | 96x96 x8   | 30.3       | `rd_lite__scifi`      | 2306 (take 0) | anchor t3                 | plan ($0.10 list) | the 11 spike groups without a cyan knob removed (the take read as a virion), body re-outlined where they attached; core hue +16 deg (aqua to cyan); palette-cycle sheet (see Palette-cycle loops)                                                                                    | [mob_cortex_interneuron__rd_lite__scifi__s2306](#mob_cortex_interneuron__rd_lite__scifi__s2306)     |
| `mob.cortex.microglia`     | `mob.cortex.microglia.png`     | 64x64 x8   | 15.4       | `rd_lite__scifi`      | 2313 (take 1) | none                      | plan ($0.10 list) | cyan spike pixels hue +25 deg toward electric blue; solid-body centre given by originX 38.7 / originY 32.4; palette-cycle sheet (see Palette-cycle loops)                                                                                                                            | [mob_cortex_microglia__rd_lite__scifi__s2313](#mob_cortex_microglia__rd_lite__scifi__s2313)         |
| `mob.cortex.neuron`        | `mob.cortex.neuron.png`        | 128x128 x8 | 39.5       | `rd_lite__scifi`      | 2307 (take 0) | anchor t3                 | plan ($0.10 list) | turquoise nucleus hue +22 deg to cyan; review: soma value lowered 12-30% with three-band spherical shading lit from the upper left; terminals and cyan nucleus kept; palette-cycle sheet (see Palette-cycle loops)                                                                   | [mob_cortex_neuron__rd_lite__scifi__s2307](#mob_cortex_neuron__rd_lite__scifi__s2307)               |
| `mob.cortex.spark`         | `mob.cortex.spark.png`         | 16x16 x8   | 6.3        | `rd_core__scifi`      | 2308 (take 0) | anchor t3                 | plan ($0.20 list) | 1 px border cleared (points touched the canvas edge); review: recoloured to a hot ramp (dark brown rim, red-orange spike tips, hot-yellow core) with a 6 px dark slash through the core so it no longer reads as the cyan transmitter; palette-cycle sheet (see Palette-cycle loops) | [mob_cortex_spark__rd_core__scifi__s2308](#mob_cortex_spark__rd_core__scifi__s2308)                 |
| `mob.cortex.transmitter`   | `mob.cortex.transmitter.png`   | 16x16 x8   | 5.0        | `rd_core__scifi`      | 2301 (take 1) | anchor t3                 | plan ($0.20 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [mob_cortex_transmitter__rd_core__scifi__s2301](#mob_cortex_transmitter__rd_core__scifi__s2301)     |
| `mob.cortex.vesicle`       | `mob.cortex.vesicle.png`       | 24x24      | 9.0        | `rd_core__scifi`      | 2302 (take 1) | anchor t3                 | plan ($0.20 list) | 11 px highlight hole punched by background removal filled with the lightest neighbour                                                                                                                                                                                                | [mob_cortex_vesicle__rd_core__scifi__s2302](#mob_cortex_vesicle__rd_core__scifi__s2302)             |
| `boss.colony`              | `boss.colony.png`              | 256x256 x8 | 97.8       | `rd_lite__scifi`      | 1456 (take 1) | anchor t3                 | $0.10             | hue shifted +10..+32 deg with a low-frequency noise field for olive/bile-green mottling; quantised to 64 colours; shifted 4 px up; palette-cycle sheet (see Palette-cycle loops)                                                                                                     | [boss_colony__rd_lite__scifi__s1456](#boss_colony__rd_lite__scifi__s1456)                           |
| `boss.colony.nodule`       | `boss.colony.nodule.png`       | 48x48 x8   | 14.6       | `rd_lite__scifi`      | 1457 (take 1) | anchor t3                 | $0.10             | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [boss_colony_nodule__rd_lite__scifi__s1457](#boss_colony_nodule__rd_lite__scifi__s1457)             |
| `boss.macrophage`          | `boss.macrophage.png`          | 256x256 x8 | 96.6       | `rd_lite__scifi`      | 2110 (take 2) | anchor t3                 | plan ($0.20 list) | solid-body centre given by originX 122.9 / originY 130.7; review: upper rim (outer 12 px above the body centre) lifted one value step off the plasma; palette-cycle sheet (see Palette-cycle loops)                                                                                  | [boss_macrophage__rd_lite__scifi__s2110](#boss_macrophage__rd_lite__scifi__s2110)                   |
| `boss.macrophage.lysosome` | `boss.macrophage.lysosome.png` | 32x32 x8   | 11.9       | `rd_lite__scifi`      | 2109 (take 0) | anchor t3                 | plan ($0.10 list) | palette-cycle sheet (see Palette-cycle loops)                                                                                                                                                                                                                                        | [boss_macrophage_lysosome__rd_lite__scifi__s2109](#boss_macrophage_lysosome__rd_lite__scifi__s2109) |
| `boss.warden`              | `boss.warden.png`              | 256x256 x8 | 92.2       | `rd_lite__scifi`      | 2309 (take 0) | anchor t3                 | plan ($0.20 list) | review: back lightning lowered one value step (x0.80 cores, x0.88 halo) so live arcs beat it; the loop flares it back; palette-cycle sheet (see Palette-cycle loops)                                                                                                                 | [boss_warden__rd_lite__scifi__s2309](#boss_warden__rd_lite__scifi__s2309)                           |
| `bg.dish.base`             | `bg.dish.base.png`             | 128x128    |            | `rd_lite__painterly`  | 1461 (take 0) | none                      | $0.10             | RD seam_tiling edit ($0.12, seam_width 24, seed 1467) to remove the framed border and wrap seams; 2 px wrap softening; luminance remapped onto the 6-colour Dish ramp 061A1C, 081F20, 0A2424, 0C2B2A, 0F3331, 123A38 (about 87% of pixels in the two darkest steps)                  | [bg_dish_base128__rd_lite__painterly__s1461](#bg_dish_base128__rd_lite__painterly__s1461)           |
| `bg.dish.particulate`      | `bg.dish.particulate.png`      | 32x32      |            | `rd_lite__scifi`      | 1462 (take 0) | none                      | $0.10             | -                                                                                                                                                                                                                                                                                    | [bg_dish_particulate__rd_lite__scifi__s1462](#bg_dish_particulate__rd_lite__scifi__s1462)           |
| `bg.vein.base`             | `bg.vein.base.png`             | 128x128    |            | `rd_lite__painterly`  | 2111 (take 1) | none                      | plan ($0.10 list) | half-roll cross-fade for a seamless wrap; luminance remapped by percentile onto the 6-colour Vein ramp 1A0508, 20060A, 27070C, 2D090E, 340A10, 3A0B12                                                                                                                                | [bg_vein_base128__rd_lite__painterly__s2111](#bg_vein_base128__rd_lite__painterly__s2111)           |
| `bg.vein.particulate`      | `bg.vein.particulate.png`      | 32x32      |            | `rd_lite__scifi`      | 2112 (take 1) | none                      | plan ($0.10 list) | -                                                                                                                                                                                                                                                                                    | [bg_vein_particulate__rd_lite__scifi__s2112](#bg_vein_particulate__rd_lite__scifi__s2112)           |
| `bg.cortex.base`           | `bg.cortex.base.png`           | 128x128    |            | `rd_lite__painterly`  | 2310 (take 1) | none                      | plan ($0.10 list) | half-roll cross-fade for a seamless wrap; luminance remapped by percentile onto the 6-colour Cortex ramp 0A0620, 0D0826, 110A2D, 140C33, 180E3A, 1B1040                                                                                                                              | [bg_cortex_base128__rd_lite__painterly__s2310](#bg_cortex_base128__rd_lite__painterly__s2310)       |
| `bg.cortex.particulate`    | `bg.cortex.particulate.png`    | 32x32      |            | `rd_lite__scifi`      | 2311 (take 0) | none                      | plan ($0.10 list) | -                                                                                                                                                                                                                                                                                    | [bg_cortex_particulate__rd_lite__scifi__s2311](#bg_cortex_particulate__rd_lite__scifi__s2311)       |
| `ui.button`                | `ui.button.png`                | 38x16      |            | `rd_lite__ui_panel`   | 1464 (take 1) | none                      | $0.10             | lit half of the kit's pill toggle mirrored into a full pill; centre columns flattened; 9-slice insets 8 px                                                                                                                                                                           | [ui_kit__rd_lite__ui_panel__s1464](#ui_kit__rd_lite__ui_panel__s1464)                               |
| `ui.capsid.empty`          | `ui.capsid.empty.png`          | 16x16      |            | `rd_core__scifi`      | 1465 (take 0) | icon.mut.capsid           | $0.20             | derived locally from ui.capsid.full: interior remapped to a dark violet ramp, outline kept                                                                                                                                                                                           | [ui_capsid_full__rd_core__scifi__s1465](#ui_capsid_full__rd_core__scifi__s1465)                     |
| `ui.capsid.full`           | `ui.capsid.full.png`           | 16x16      |            | `rd_core__scifi`      | 1465 (take 0) | icon.mut.capsid           | $0.20             | -                                                                                                                                                                                                                                                                                    | [ui_capsid_full__rd_core__scifi__s1465](#ui_capsid_full__rd_core__scifi__s1465)                     |
| `ui.logo`                  | `ui.logo.png`                  | 252x54     |            | `rd_lite__typography` | 1463 (take 1) | none                      | $0.10             | cropped to content plus 2 px                                                                                                                                                                                                                                                         | [ui_logo__rd_lite__typography__s1463](#ui_logo__rd_lite__typography__s1463)                         |
| `ui.lunge`                 | `ui.lunge.png`                 | 64x64      |            | `rd_lite__scifi`      | 1466 (take 0) | icon.mut.capsid           | $0.10             | -                                                                                                                                                                                                                                                                                    | [ui_lunge__rd_lite__scifi__s1466](#ui_lunge__rd_lite__scifi__s1466)                                 |
| `ui.panel`                 | `ui.panel.png`                 | 36x36      |            | `rd_lite__ui_panel`   | 1464 (take 1) | none                      | $0.10             | square panel cut from the kit and rebuilt as a 36x36 9-slice: 12 px corners, edges from the panel's mid row/column, flat centre                                                                                                                                                      | [ui_kit__rd_lite__ui_panel__s1464](#ui_kit__rd_lite__ui_panel__s1464)                               |
| `icon.mut.adrenaline`      | `icon.mut.adrenaline.png`      | 32x32      |            | `rd_lite__scifi`      | 1494 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_adrenaline__rd_lite__scifi__s1494](#icon_adrenaline__rd_lite__scifi__s1494)                   |
| `icon.mut.apex`            | `icon.mut.apex.png`            | 32x32      |            | `rd_lite__scifi`      | 1488 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_apex__rd_lite__scifi__s1488](#icon_apex__rd_lite__scifi__s1488)                               |
| `icon.mut.aura`            | `icon.mut.aura.png`            | 32x32      |            | `rd_lite__scifi`      | 1481 (take 0) | icon.mut.capsid           | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_aura__rd_lite__scifi__s1481](#icon_aura__rd_lite__scifi__s1481)                               |
| `icon.mut.capsid`          | `icon.mut.capsid.png`          | 32x32      |            | `rd_lite__scifi`      | 1444 (take 0) | icon.mut.capsid           | $0.10             | as generated (Captain-approved quality target)                                                                                                                                                                                                                                       | [icon_capsid__rd_lite__scifi__s1444](#icon_capsid__rd_lite__scifi__s1444)                           |
| `icon.mut.chain`           | `icon.mut.chain.png`           | 32x32      |            | `rd_lite__scifi`      | 2440 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither); review: two escaping bright dots added at the upper left (existing colours)                                                                                                                                                | [icon_chain__rd_lite__scifi__s2440](#icon_chain__rd_lite__scifi__s2440)                             |
| `icon.mut.chemotaxis`      | `icon.mut.chemotaxis.png`      | 32x32      |            | `rd_lite__scifi`      | 1477 (take 0) | icon.mut.capsid           | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_chemotaxis__rd_lite__scifi__s1477](#icon_chemotaxis__rd_lite__scifi__s1477)                   |
| `icon.mut.cilia`           | `icon.mut.cilia.png`           | 32x32      |            | `rd_lite__scifi`      | 1474 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither); white background remnant under the strip removed                                                                                                                                                                           | [icon_cilia__rd_lite__scifi__s1474](#icon_cilia__rd_lite__scifi__s1474)                             |
| `icon.mut.dormant`         | `icon.mut.dormant.png`         | 32x32      |            | `rd_lite__scifi`      | 1487 (take 0) | icon.mut.capsid           | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_dormant__rd_lite__scifi__s1487](#icon_dormant__rd_lite__scifi__s1487)                         |
| `icon.mut.enzymes`         | `icon.mut.enzymes.png`         | 32x32      |            | `rd_lite__scifi`      | 1475 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_enzymes__rd_lite__scifi__s1475](#icon_enzymes__rd_lite__scifi__s1475)                         |
| `icon.mut.flagella`        | `icon.mut.flagella.png`        | 32x32      |            | `rd_lite__scifi`      | 1473 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_flagella__rd_lite__scifi__s1473](#icon_flagella__rd_lite__scifi__s1473)                       |
| `icon.mut.gigantism`       | `icon.mut.gigantism.png`       | 32x32      |            | `rd_lite__scifi`      | 1486 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gigantism__rd_lite__scifi__s1486](#icon_gigantism__rd_lite__scifi__s1486)                     |
| `icon.mut.hunger`          | `icon.mut.hunger.png`          | 32x32      |            | `rd_lite__scifi`      | 2426 (take 1) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_hunger__rd_lite__scifi__s2426](#icon_hunger__rd_lite__scifi__s2426)                           |
| `icon.mut.hypermutation`   | `icon.mut.hypermutation.png`   | 32x32      |            | `rd_lite__scifi`      | 2423 (take 1) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_hypermutation__rd_lite__scifi__s2423](#icon_hypermutation__rd_lite__scifi__s2423)             |
| `icon.mut.lysis`           | `icon.mut.lysis.png`           | 32x32      |            | `rd_lite__scifi`      | 1480 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_lysis__rd_lite__scifi__s1480](#icon_lysis__rd_lite__scifi__s1480)                             |
| `icon.mut.metabolism`      | `icon.mut.metabolism.png`      | 32x32      |            | `rd_lite__scifi`      | 1478 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_metabolism__rd_lite__scifi__s1478](#icon_metabolism__rd_lite__scifi__s1478)                   |
| `icon.mut.mitosis`         | `icon.mut.mitosis.png`         | 32x32      |            | `rd_lite__scifi`      | 1491 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_mitosis__rd_lite__scifi__s1491](#icon_mitosis__rd_lite__scifi__s1491)                         |
| `icon.mut.molt`            | `icon.mut.molt.png`            | 32x32      |            | `rd_lite__scifi`      | 1483 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_molt__rd_lite__scifi__s1483](#icon_molt__rd_lite__scifi__s1483)                               |
| `icon.mut.overdrive`       | `icon.mut.overdrive.png`       | 32x32      |            | `rd_lite__scifi`      | 2424 (take 1) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_overdrive__rd_lite__scifi__s2424](#icon_overdrive__rd_lite__scifi__s2424)                     |
| `icon.mut.parasite`        | `icon.mut.parasite.png`        | 32x32      |            | `rd_lite__scifi`      | 2421 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_parasite__rd_lite__scifi__s2421](#icon_parasite__rd_lite__scifi__s2421)                       |
| `icon.mut.receptor`        | `icon.mut.receptor.png`        | 32x32      |            | `rd_lite__scifi`      | 1479 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_receptor__rd_lite__scifi__s1479](#icon_receptor__rd_lite__scifi__s1479)                       |
| `icon.mut.regen`           | `icon.mut.regen.png`           | 32x32      |            | `rd_lite__scifi`      | 1482 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_regen__rd_lite__scifi__s1482](#icon_regen__rd_lite__scifi__s1482)                             |
| `icon.mut.second_wind`     | `icon.mut.second_wind.png`     | 32x32      |            | `rd_lite__scifi`      | 1484 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither); baked white outer outline removed and the missing dark self-outline completed                                                                                                                                              | [icon_second_wind__rd_lite__scifi__s1484](#icon_second_wind__rd_lite__scifi__s1484)                 |
| `icon.mut.sense`           | `icon.mut.sense.png`           | 32x32      |            | `rd_lite__scifi`      | 1493 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_sense__rd_lite__scifi__s1493](#icon_sense__rd_lite__scifi__s1493)                             |
| `icon.mut.singularity`     | `icon.mut.singularity.png`     | 32x32      |            | `rd_lite__scifi`      | 2422 (take 1) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_singularity__rd_lite__scifi__s2422](#icon_singularity__rd_lite__scifi__s2422)                 |
| `icon.mut.spores`          | `icon.mut.spores.png`          | 32x32      |            | `rd_lite__scifi`      | 1472 (take 0) | icon.mut.capsid           | $0.05             | quantised to 16 colours or fewer (median cut, no dither); pass 2 review: values lifted (x1.45) for small slots                                                                                                                                                                       | [icon_spores__rd_lite__scifi__s1472](#icon_spores__rd_lite__scifi__s1472)                           |
| `icon.mut.storm`           | `icon.mut.storm.png`           | 32x32      |            | `rd_lite__scifi`      | 1489 (take 0) | icon.mut.capsid           | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_storm__rd_lite__scifi__s1489](#icon_storm__rd_lite__scifi__s1489)                             |
| `icon.mut.swarm`           | `icon.mut.swarm.png`           | 32x32      |            | `rd_lite__scifi`      | 2425 (take 1) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_swarm__rd_lite__scifi__s2425](#icon_swarm__rd_lite__scifi__s2425)                             |
| `icon.mut.symbiosis`       | `icon.mut.symbiosis.png`       | 32x32      |            | `rd_lite__scifi`      | 2427 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_symbiosis__rd_lite__scifi__s2427](#icon_symbiosis__rd_lite__scifi__s2427)                     |
| `icon.mut.titan`           | `icon.mut.titan.png`           | 32x32      |            | `rd_lite__scifi`      | 1490 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither); pass 2 review: values lifted (x1.3) for small slots                                                                                                                                                                        | [icon_titan__rd_lite__scifi__s1490](#icon_titan__rd_lite__scifi__s1490)                             |
| `icon.mut.twitch`          | `icon.mut.twitch.png`          | 32x32      |            | `rd_lite__scifi`      | 1476 (take 0) | none                      | $0.05             | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_twitch__rd_lite__scifi__s1476](#icon_twitch__rd_lite__scifi__s1476)                           |
| `icon.gene.agility`        | `icon.gene.agility.png`        | 32x32      |            | `rd_lite__scifi`      | 23811 take 0  | none                      | plan ($0.05 list) | as generated; 6 opaque colours                                                                                                                                                                                                                                                       | [icon_gene_agility__rd_lite__scifi__s23811](#icon_gene_agility__rd_lite__scifi__s23811)             |
| `icon.gene.banish`         | `icon.gene.banish.png`         | 32x32      |            | `rd_lite__scifi`      | 2433 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gene_banish__rd_lite__scifi__s2433](#icon_gene_banish__rd_lite__scifi__s2433)                 |
| `icon.gene.headstart`      | `icon.gene.headstart.png`      | 32x32      |            | `rd_lite__scifi`      | 2441 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gene_headstart__rd_lite__scifi__s2441](#icon_gene_headstart__rd_lite__scifi__s2441)           |
| `icon.gene.medium`         | `icon.gene.medium.png`         | 32x32      |            | `rd_lite__scifi`      | 2429 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gene_medium__rd_lite__scifi__s2429](#icon_gene_medium__rd_lite__scifi__s2429)                 |
| `icon.gene.primed`         | `icon.gene.primed.png`         | 32x32      |            | `rd_lite__scifi`      | 2435 (take 1) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gene_primed__rd_lite__scifi__s2435](#icon_gene_primed__rd_lite__scifi__s2435)                 |
| `icon.gene.quick`          | `icon.gene.quick.png`          | 32x32      |            | `rd_lite__scifi`      | 2430 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gene_quick__rd_lite__scifi__s2430](#icon_gene_quick__rd_lite__scifi__s2430)                   |
| `icon.gene.reinforced`     | `icon.gene.reinforced.png`     | 32x32      |            | `rd_lite__scifi`      | 2428 (take 1) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gene_reinforced__rd_lite__scifi__s2428](#icon_gene_reinforced__rd_lite__scifi__s2428)         |
| `icon.gene.repair`         | `icon.gene.repair.png`         | 32x32      |            | `rd_lite__scifi`      | 23821 take 0  | none                      | plan ($0.05 list) | as generated; 15 opaque colours                                                                                                                                                                                                                                                      | [icon_gene_repair__rd_lite__scifi__s23821](#icon_gene_repair__rd_lite__scifi__s23821)               |
| `icon.gene.reroll`         | `icon.gene.reroll.png`         | 32x32      |            | `rd_lite__scifi`      | 2432 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gene_reroll__rd_lite__scifi__s2432](#icon_gene_reroll__rd_lite__scifi__s2432)                 |
| `icon.gene.splicer`        | `icon.gene.splicer.png`        | 32x32      |            | `rd_lite__scifi`      | 2436 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither); review: scissors lightened (5D5F64 to B4B8C2)                                                                                                                                                                              | [icon_gene_splicer__rd_lite__scifi__s2436](#icon_gene_splicer__rd_lite__scifi__s2436)               |
| `icon.gene.wider`          | `icon.gene.wider.png`          | 32x32      |            | `rd_lite__scifi`      | 2434 (take 0) | none                      | plan ($0.10 list) | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                                             | [icon_gene_wider__rd_lite__scifi__s2434](#icon_gene_wider__rd_lite__scifi__s2434)                   |

## Prompts

Exact prompts and parameters of the calls that produced shipped takes. All used `remove_bg=true` except the background.

### player_t1__rd_lite__scifi__s1411

`rd_lite__scifi`, 32x32, 2 take(s), seed 1411, remove_bg true, $0.10, request `a6f74aea-42eb-48da-8398-1cc0f2b1f9c1`

> a tiny round virus particle: a simple vivid magenta-violet (#E03CFF) sphere with a pale pink core, ringed with eight short stubby spike proteins, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, on a plain white background, no shadow, the whole virus including spikes fills about 85% of the canvas

### player_t2__rd_lite__scifi__s1412

`rd_lite__scifi`, 48x48, 2 take(s), seed 1412, remove_bg true, $0.10, request `3ea2587e-8e45-45de-a747-8c671b8dc610`

> a small round virus particle: a vivid magenta-violet (#E03CFF) spherical capsid with a pale pink core, ringed with twelve short spike proteins with rounded knob tips, a few small surface bumps, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, on a plain white background, no shadow, the whole virus including spikes fills about 85% of the canvas

### player_t3__rd_lite__scifi__s1402

`rd_lite__scifi`, 96x96, 2 take(s), seed 1402, remove_bg true, $0.10, request `d927122e-cc05-425b-9497-60662618ed05`

> a round spherical virus particle seen from directly above through a microscope: a vivid magenta-violet (#E03CFF) spherical capsid with a pale pink core in its center, crowned all around its rim with evenly spaced short spike proteins with rounded knob tips, soft top-left rim light, thin dark purple self-outline, friendly-creepy, centered, the whole virus including spikes fills about 80% of the canvas with empty margins on every side, on a plain white background, no shadow

### player_t4__rd_lite__scifi__s1414

`rd_lite__scifi`, 128x128, 2 take(s), seed 1414, remove_bg true, $0.10, request `685849eb-b492-4644-b23b-e423dac7a0e9`

> a large round virus particle: a vivid magenta-violet (#E03CFF) spherical capsid with a bright pale pink core, crowned all around its rim with many evenly spaced spike proteins with rounded knob tips, a detailed surface of hexagonal capsid facets and small receptor knobs, deep violet shading on the lower right, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, on a plain white background, no shadow, the whole virus including spikes fills about 92% of the canvas

### mob_mote__rd_core__scifi__s1451

`rd_core__scifi`, 16x16, 2 take(s), seed 1451, remove_bg true, $0.20, request `3e92d70a-3def-4057-8b86-c84c444565c6`

> a tiny inert nutrient speck: a small round pale lime-white (#E8FFC8) granule with a faint lime-green shade on its lower right and a tiny bright highlight at the top-left, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 65% of the canvas, on a plain flat mid-grey background, no shadow

### mob_coccus__rd_core__scifi__s1421

`rd_core__scifi`, 24x24, 2 take(s), seed 1421, remove_bg true, $0.20, request `0304e045-7b3b-4d18-87d5-1e50a2db65f3`

> a small round coccus bacterium: a smooth glossy lime-green (#9BE84A) sphere with darker green shading on the lower right and a pale yellow-green highlight at the top-left, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, on a plain white background, no shadow, the sphere fills about 70% of the canvas

### mob_bacillus__rd_lite__scifi__s1455

`rd_lite__scifi`, 32x32, 2 take(s), seed 1455, remove_bg true, $0.10, request `787d2540-ca2c-4fec-b817-e6e074426bc7`

> a rod-shaped bacillus bacterium lying horizontally, facing right: a single smooth one-piece capsule rod with rounded ends in golden amber (#E0A030), deeper amber shading along its lower edge and a pale highlight along the top, one thin whip-like flagellum trailing from its left end, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the rod spans about 70% of the canvas width, on a plain white background, no shadow

### mob_vibrio__rd_lite__scifi__s1452

`rd_lite__scifi`, 48x48, 2 take(s), seed 1452, remove_bg true, $0.10, request `7aa86047-1c03-4aa8-b2b4-b0fd543c100c`

> a vibrio bacterium facing right: a curved comma-shaped body in sky-blue (#5AB8FF) with deeper blue shading along its inner curve and a pale highlight along the top, a short thin whip tail trailing from its left end, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the body spans about 75% of the canvas width, on a plain white background, no shadow

### mob_paramecium__rd_lite__scifi__s1423

`rd_lite__scifi`, 64x64, 2 take(s), seed 1423, remove_bg true, $0.10, request `1d9597c7-240d-48ff-a090-0d4e025153a1`

> a slipper-shaped paramecium protozoan facing right: a translucent sea-green (#4FD6A0) oval body fringed all around with fine short cilia, a curved oral groove on its side, a darker green nucleus and two small star-shaped contractile vacuoles inside, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, on a plain white background, no shadow, the body spans about 85% of the canvas width

### mob_amoeba__rd_lite__scifi__s1454

`rd_lite__scifi`, 96x96, 2 take(s), seed 1454, remove_bg true, $0.10, request `febc5dfc-7411-4b93-a8bb-9c53c11cebf9`

> a large menacing amoeba: milky translucent cream and pale grey-blue jelly (#E8E2D0, #B8C4D0) with a granular interior, an irregular asymmetric outline with four uneven pseudopods of different lengths, the longest pseudopod reaching forward to the right, a large round amber-brown nucleus, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the amoeba fills about 80% of the canvas, on a plain flat mid-grey background, no shadow

### mob_rotifer__rd_lite__scifi__s1453

`rd_lite__scifi`, 128x128, 2 take(s), seed 1453, remove_bg true, $0.10, request `05a43dbf-6e2a-4548-af94-81baee433899`

> a large rotifer animalcule facing right: a cobalt and indigo (#3A4FD8) trumpet-shaped translucent body that widens toward a round mouth on the right, a pale lavender-white crown of cilia ringing the wide mouth, a segmented tapering foot at the left end, darker inner organs visible inside, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the body spans about 85% of the canvas width, on a plain flat mid-grey background, no shadow

### boss_colony__rd_lite__scifi__s1456

`rd_lite__scifi`, 256x256, 2 take(s), seed 1456, remove_bg true, $0.10, request `519fd76b-d928-4822-8e38-8ca10f62b70d`

> a huge menacing bacterial biofilm colony: a lumpy mottled mass of olive and bile-green (#7A8A2A, #9BB83A) slime with darker sunken pits scattered across its surface, a thick irregular rounded silhouette, wet glossy highlights, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the colony fills about 88% of the canvas, on a plain white background, no shadow

### boss_colony_nodule__rd_lite__scifi__s1457

`rd_lite__scifi`, 48x48, 2 take(s), seed 1457, remove_bg true, $0.10, request `9582a238-75c3-4537-8874-af2c836595f0`

> a single bulging amber cyst nodule: a round swollen amber-orange (#E09A2A) blister with a glossy membrane, a darker amber core and a bright highlight at the top-left, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 75% of the canvas, on a plain white background, no shadow

### bg_dish_base128__rd_lite__painterly__s1461

`rd_lite__painterly`, 128x128, 2 take(s), seed 1461, remove_bg false, $0.10, request `57883074-64c4-4682-b28c-926a43fcbf74`

> a flat top-down texture of dark teal agar gel seen through a microscope, filling the whole image edge to edge: soft organic cloudy mottling with gentle low-contrast swirls and faint wispy veins in deep teal-black and dark teal (#061A1C, #0C2B2A, #123A38), evenly spread across the surface, quiet and subtle, no objects

### bg_dish_particulate__rd_lite__scifi__s1462

`rd_lite__scifi`, 32x32, 2 take(s), seed 1462, remove_bg true, $0.10, request `b1922043-ea8b-4027-b6cc-039b9f413a9a`

> a single soft out-of-focus floating particle seen through a microscope: a small round hazy pale teal-white (#9FE8D8) blob with a soft dithered falloff toward its edge, centered, filling about 50% of the canvas, on a plain flat black background

### ui_logo__rd_lite__typography__s1463

`rd_lite__typography`, 256x96, 2 take(s), seed 1463, remove_bg true, $0.10, request `5f024698-41e9-4847-a17e-046c54599c0b`

> the word GIGAVIRUS in bold chunky rounded capital letters, vivid magenta-violet (#E03CFF) with pale pink highlights on top and deep violet shading below, thin dark purple outline, small round knobbed spike proteins sprouting from the top edges of the letters, centered on one line, on a plain white background

### ui_kit__rd_lite__ui_panel__s1464

`rd_lite__ui_panel`, 256x256, 2 take(s), seed 1464, remove_bg true, $0.10, request `c260dddc-6d28-4541-b9df-f92c605727e5`

> a microscope sci-fi game UI kit: deep teal-black glass panels with rounded corners and a bevelled magenta-violet (#E03CFF) frame with pale pink top-left highlights, pill-shaped magenta-violet buttons, thin dark self-outline, clean and readable, on a plain white background

### ui_capsid_full__rd_core__scifi__s1465

`rd_core__scifi`, 16x16, 2 take(s), seed 1465, remove_bg true, $0.20, request `f1285dd0-225d-4415-b14a-d2f6c934e4a1`

> a small health pip: a solid magenta-violet (#E03CFF) hexagonal shell gem with a pale pink highlight at the top-left and deep violet shading at the lower right, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### ui_lunge__rd_lite__scifi__s1466

`rd_lite__scifi`, 64x64, 2 take(s), seed 1466, remove_bg true, $0.10, request `b308bacd-9274-4e51-859d-b7565534626e`

> a round touch-screen action button for a dash attack: a circular deep violet button face with a bold pale pink double chevron arrow pointing right, a bevelled magenta-violet (#E03CFF) rim with glossy top-left rim light, thin dark self-outline, centered, filling about 90% of the canvas, on a plain white background, no shadow

### icon_flagella__rd_lite__scifi__s1473

`rd_lite__scifi`, 32x32, 1 take(s), seed 1473, remove_bg true, $0.05, request `11923aef-2f74-4489-a986-9911f3e9b242`

> a game mutation icon: one single long whip-like flagellum lash curling in an S-shaped wave from the lower left to the upper right, thick at its root and tapering to a fine curled tip, bold simple emblem with a strong silhouette, small palette of hot pink (#FF4FA0) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_cilia__rd_lite__scifi__s1474

`rd_lite__scifi`, 32x32, 1 take(s), seed 1474, remove_bg true, $0.05, request `0b066e2a-1865-4c52-a041-73741e96eb28`

> a game mutation icon: a curved strip of cell membrane with a row of seven short wavy hair-like cilia standing up from it, bold simple emblem with a strong silhouette, small palette of mint green (#6FF0A0) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_enzymes__rd_lite__scifi__s1475

`rd_lite__scifi`, 32x32, 1 take(s), seed 1475, remove_bg true, $0.05, request `c7ccca6a-305b-444e-9d9f-b2362e5f0675`

> a game mutation icon: a glossy orange digestive droplet biting into a pale chunk of food, the chunk dissolving with bite marks, bold simple emblem with a strong silhouette, small palette of bright orange (#FF9A2E) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_capsid__rd_lite__scifi__s1444

`rd_lite__scifi`, 32x32, 2 take(s), seed 1444, remove_bg true, $0.10, request `9855f064-3d4b-41d6-9e73-846ff1d7a809`

> a game mutation icon: a round magenta-violet virus encased in a thick armored shell of pale violet hexagonal plates, sturdy and protective, bold simple silhouette, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_twitch__rd_lite__scifi__s1476

`rd_lite__scifi`, 32x32, 1 take(s), seed 1476, remove_bg true, $0.05, request `d6c5a5fd-b497-4167-b670-d718b947090d`

> a game mutation icon: a single zigzag lightning bolt made of twisted muscle fiber, bold simple emblem with a strong silhouette, small palette of electric yellow (#FFE53A) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_chemotaxis__rd_lite__scifi__s1477

`rd_lite__scifi`, 32x32, 1 take(s), seed 1477, remove_bg true, $0.05, request `b6a3779e-1602-4241-a5af-bb7b7789bd75`

> a game mutation icon: three concentric rings drawn toward a bright center dot, four small arrowheads pointing inward, bold simple emblem with a strong silhouette, small palette of cyan (#3FD0FF) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_metabolism__rd_lite__scifi__s1478

`rd_lite__scifi`, 32x32, 1 take(s), seed 1478, remove_bg true, $0.05, request `a72f2edd-624c-4ca1-a0e3-1127805c8a63`

> a game mutation icon: a round stopwatch with a lightning-bolt shaped hand and a small button on top, bold simple emblem with a strong silhouette, small palette of sky blue (#5AA8FF) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_receptor__rd_lite__scifi__s1479

`rd_lite__scifi`, 32x32, 1 take(s), seed 1479, remove_bg true, $0.05, request `4ef109f5-499e-461d-bf8a-4039db2b844a`

> a game mutation icon: a wide open Y-shaped receptor antenna with two broad curved prongs spreading apart like a catching claw, bold simple emblem with a strong silhouette, small palette of royal blue (#4A6BFF) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_lysis__rd_lite__scifi__s1480

`rd_lite__scifi`, 32x32, 1 take(s), seed 1480, remove_bg true, $0.05, request `8a5f2568-20eb-427f-9e8c-c9b91c7e0635`

> a game mutation icon: a pair of curved sharp fangs biting down, a small bite chunk breaking off, bold simple emblem with a strong silhouette, small palette of crimson (#E0284A) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_aura__rd_lite__scifi__s1481

`rd_lite__scifi`, 32x32, 1 take(s), seed 1481, remove_bg true, $0.05, request `06acdc7c-5de5-463d-8646-688e49f8d30a`

> a game mutation icon: a ring of swirling toxic haze clouds around an empty center, wisps of poison vapor, bold simple emblem with a strong silhouette, small palette of acid chartreuse (#C8F030) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_spores__rd_lite__scifi__s1472

`rd_lite__scifi`, 32x32, 1 take(s), seed 1472, remove_bg true, $0.05, request `a16df7c3-cdf2-4cee-957b-89de3c4951c6`

> a game mutation icon: three glossy round emerald-green spores arranged in a triangle along a thin circular orbit ring, bold simple emblem with a strong silhouette, small palette of emerald green (#30C870) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_regen__rd_lite__scifi__s1482

`rd_lite__scifi`, 32x32, 1 take(s), seed 1482, remove_bg true, $0.05, request `65ca1080-996e-47fd-8eba-3109ed094e71`

> a game mutation icon: a plump plus-shaped healing cell with a bright highlight, small sprouting buds on its arms, bold simple emblem with a strong silhouette, small palette of rose pink (#FF6F8F) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_molt__rd_lite__scifi__s1483

`rd_lite__scifi`, 32x32, 1 take(s), seed 1483, remove_bg true, $0.05, request `6252c554-1f17-499a-a42a-deb56d839e59`

> a game mutation icon: a cracked shell shard bursting apart with a circular shockwave ring, bold simple emblem with a strong silhouette, small palette of icy white-blue (#BFE8FF) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain flat mid-grey background, no shadow

### icon_second_wind__rd_lite__scifi__s1484

`rd_lite__scifi`, 32x32, 1 take(s), seed 1484, remove_bg true, $0.05, request `7366eed8-2d38-437b-90e3-58c3eef9e372`

> a game mutation icon: two bold stacked forward chevrons pointing right, a dash charge symbol, bold simple emblem with a strong silhouette, small palette of silver-white (#E8F0F8) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain flat mid-grey background, no shadow

### icon_sense__rd_lite__scifi__s1493

`rd_lite__scifi`, 32x32, 1 take(s), seed 1493, remove_bg true, $0.05, request `db715f6d-7823-4843-88eb-b0d307fba41c`

> a game mutation icon: a sharp predator eye with a slit pupil and a pointed arrow tip at its right corner, bold simple emblem with a strong silhouette, small palette of golden amber (#FFB040) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_adrenaline__rd_lite__scifi__s1494

`rd_lite__scifi`, 32x32, 1 take(s), seed 1494, remove_bg true, $0.05, request `2b5a4c26-43a3-4c43-8d9c-6b98e016b4b9`

> a game mutation icon: an hourglass with a pounding heart inside it, bold simple emblem with a strong silhouette, small palette of teal blue (#40B8D0) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_mitosis__rd_lite__scifi__s1491

`rd_lite__scifi`, 32x32, 1 take(s), seed 1491, remove_bg true, $0.05, request `d606b932-5c97-487e-a3b3-70d4d91accea`

> a game mutation icon: two round cells joined at a narrow pinched waist like a figure eight, splitting apart side by side, one nucleus in each half, bold simple emblem with a strong silhouette, small palette of peach (#FFB08A) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gigantism__rd_lite__scifi__s1486

`rd_lite__scifi`, 32x32, 1 take(s), seed 1486, remove_bg true, $0.05, request `23f62ce8-c8bd-4f51-87f8-a85999046cbd`

> a game mutation icon: a huge swollen bulging cell with a bold upward arrow on it, bold simple emblem with a strong silhouette, small palette of burnt orange (#E06A1E) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_dormant__rd_lite__scifi__s1487

`rd_lite__scifi`, 32x32, 1 take(s), seed 1487, remove_bg true, $0.05, request `e3cbf2cf-6481-42c6-b1e5-75a751fb64cd`

> a game mutation icon: a sealed armored spore pod, an oval capsule wrapped in riveted bands, locked tight, bold simple emblem with a strong silhouette, small palette of bronze (#C08040) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_apex__rd_lite__scifi__s1488

`rd_lite__scifi`, 32x32, 1 take(s), seed 1488, remove_bg true, $0.05, request `077666e1-a327-4cd9-9655-0dbc99426753`

> a game mutation icon: a spiked crown sitting on top of a fanged open maw, bold simple emblem with a strong silhouette, small palette of gold (#FFC83A) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_storm__rd_lite__scifi__s1489

`rd_lite__scifi`, 32x32, 1 take(s), seed 1489, remove_bg true, $0.05, request `f7d98741-09c9-4ec8-b273-3f62b9ea6f29`

> a game mutation icon: a radiant nova starburst with eight sharp rays bursting from a bright core, bold simple emblem with a strong silhouette, small palette of violet and white (#B070FF) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_titan__rd_lite__scifi__s1490

`rd_lite__scifi`, 32x32, 1 take(s), seed 1490, remove_bg true, $0.05, request `86a31c64-5cd5-49c3-8a90-42dbf7382033`

> a game mutation icon: a massive heavy round shield made of thick layered membrane plates with a bold rim, bold simple emblem with a strong silhouette, small palette of steel grey-blue (#7890A8) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### mob_vein_platelet__rd_core__scifi__s2102

`rd_core__scifi`, 16x16, 2 take(s), seed 2102, remove_bg true, reference anchor t3, billed to the Starter plan, request `078e60d3-ca0c-4f77-a326-3567f17b67ab`

> a tiny inert blood platelet: a small flat oval disc in pale straw beige (#E8D8A8) with a faint granular centre and a tiny bright highlight at the top-left, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 65% of the canvas, on a plain flat mid-grey background, no shadow

### mob_vein_clot__rd_core__scifi__s2103

`rd_core__scifi`, 24x24, 2 take(s), seed 2103, remove_bg true, reference anchor t3, billed to the Starter plan, request `6e66e0e2-1e30-401f-bae2-7a214be69271`

> a small micro blood clot: a compact dark wine-red (#6A1028) knotted clump of tangled fibrin strands with two trapped crimson cells, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 70% of the canvas, on a plain white background, no shadow

### mob_vein_redcell__rd_lite__scifi__s2101

`rd_lite__scifi`, 32x32, 2 take(s), seed 2101, remove_bg true, reference anchor t3, billed to the Starter plan, request `9a84fca0-d6dd-46b0-8dcb-0c3a1f68bc96`

> a single red blood cell: a saturated crimson (#D8203A) biconcave disc, round with a thick raised rim and a shallow darker dimple in its centre, glossy highlight on the upper-left rim, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the disc fills about 75% of the canvas, on a plain white background, no shadow

### mob_vein_lymphocyte__rd_lite__scifi__s2104

`rd_lite__scifi`, 48x48, 2 take(s), seed 2104, remove_bg true, reference anchor t3, billed to the Starter plan, request `5abae811-bc0e-4178-9425-37ed31ac70c9`

> a lymphocyte white blood cell: a round cell with a thin cream-white (#F0E6D2) cytoplasm rim around a large round deep violet (#5A2A7A) nucleus that fills most of the cell, faint granular texture on the nucleus, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 75% of the canvas, on a plain flat mid-grey background, no shadow

### mob_vein_neutrophil__rd_lite__scifi__s2105

`rd_lite__scifi`, 64x64, 2 take(s), seed 2105, remove_bg true, reference anchor t3, billed to the Starter plan, request `e8809fc6-bd2f-48a5-b89a-9f9264572f37`

> a neutrophil white blood cell: a round slightly irregular pale pink (#F0B8C8) granular cell with a multi-lobed purple (#7A2A8A) nucleus made of three connected round lobes, fine speckled granules in the cytoplasm, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 80% of the canvas, on a plain white background, no shadow

### mob_vein_bcell__rd_lite__scifi__s2106

`rd_lite__scifi`, 96x96, 2 take(s), seed 2106, remove_bg true, reference anchor t3, billed to the Starter plan, request `6f26b508-8033-4202-8d38-e9e3a0794230`

> a B lymphocyte cell: a large round pale ivory cream (#EDE6D6) cell with cool grey-beige shading, covered all around its rim with fine short hair-like surface bristles, a round dark rose-brown nucleus slightly off-centre, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 80% of the canvas, on a plain flat mid-grey background, no shadow

### mob_vein_monocyte__rd_lite__scifi__s2107

`rd_lite__scifi`, 128x128, 2 take(s), seed 2107, remove_bg true, reference anchor t3, billed to the Starter plan, request `9f264ee3-11f6-4a80-bc73-a1b908da1df9`

> a large monocyte white blood cell: a big rounded slightly irregular dusty-rose (#C89098) cell with a large kidney-shaped dark plum nucleus, a few pale vacuoles scattered in the cytoplasm, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 85% of the canvas, on a plain white background, no shadow

### mob_vein_antibody__rd_core__scifi__s2108

`rd_core__scifi`, 16x16, 2 take(s), seed 2108, remove_bg true, reference anchor t3, billed to the Starter plan, request `ac93de8b-d4b0-4c4d-92d2-8bc1c090181f`

> a single Y-shaped antibody protein lying sideways: a bold pale violet-white (#E8DCFF) Y with its stem pointing left and its two short rounded arms opening to the right, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 75% of the canvas, on a plain flat mid-grey background, no shadow

### boss_macrophage__rd_lite__scifi__s2110

`rd_lite__scifi`, 256x256, 4 take(s), seed 2110, remove_bg true, reference anchor t3, billed to the Starter plan, request `a0c074e0-ddc5-47bc-bdf4-3abd8d934f66`

> a huge menacing macrophage immune cell facing right: a ragged irregular dark-red (#8A1A22) engulfing cell with lumpy pseudopod edges, a wide open dark maw cut deep into its right side, a large kidney-shaped dark plum nucleus, bright amber (#FFB030) granules and half-digested debris scattered inside, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 88% of the canvas, on a plain white background, no shadow

### boss_macrophage_lysosome__rd_lite__scifi__s2109

`rd_lite__scifi`, 32x32, 2 take(s), seed 2109, remove_bg true, reference anchor t3, billed to the Starter plan, request `eca3d8f7-4940-45f8-92f4-c40e2c67f1c6`

> a single bright lysosome vesicle: a round glossy amber-orange (#FF9A20) bubble with a hot yellow-orange centre and a bright highlight at the top-left, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 75% of the canvas, on a plain white background, no shadow

### bg_vein_base128__rd_lite__painterly__s2111

`rd_lite__painterly`, 128x128, 2 take(s), seed 2111, remove_bg false, reference none, billed to the Starter plan, request `59fe0816-5493-4a2f-8523-837ea84c73d3`

> a flat top-down texture of dark maroon blood plasma seen through a microscope, filling the whole image edge to edge: soft organic flowing streaks and gentle low-contrast currents in deep maroon-black and dark crimson (#1A0508, #2A0810, #3A0B12), evenly spread across the surface, quiet and subtle, no objects

### bg_vein_particulate__rd_lite__scifi__s2112

`rd_lite__scifi`, 32x32, 2 take(s), seed 2112, remove_bg true, reference none, billed to the Starter plan, request `fead1b96-7b61-4803-8e17-53d20927a6f5`

> a single soft out-of-focus floating particle in blood plasma: a small round hazy pale rose-amber (#E8A890) blob with a soft dithered falloff toward its edge, centered, filling about 50% of the canvas, on a plain flat mid-grey background, no shadow

### mob_cortex_transmitter__rd_core__scifi__s2301

`rd_core__scifi`, 16x16, 2 take(s), seed 2301, remove_bg true, reference anchor t3, billed to the Starter plan, request `d9515947-5d7f-4aee-9242-397dc279116f`

> a tiny neurotransmitter packet: a tight cluster of three small round pale cyan-white (#D8FBFF) molecules with soft pale blue (#9FD8FF) shading, simple and bright, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 65% of the canvas, on a plain flat mid-grey background, no shadow

### mob_cortex_vesicle__rd_core__scifi__s2302

`rd_core__scifi`, 24x24, 2 take(s), seed 2302, remove_bg true, reference anchor t3, billed to the Starter plan, request `8f240b41-25d7-440d-8a02-523fa4738b07`

> a small synaptic vesicle: a round translucent blue (#6C8CFF) bubble with a bright white highlight on its upper-left rim and a few tiny pale lavender (#C9B8FF) dots floating inside, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 70% of the canvas, on a plain flat mid-grey background, no shadow

### mob_cortex_glia__rd_lite__scifi__s2303

`rd_lite__scifi`, 32x32, 2 take(s), seed 2303, remove_bg true, reference anchor t3, billed to the Starter plan, request `3622c1c1-3e6b-4e32-af93-1934fe1a0b94`

> a small glial cell facing right: a compact teal-blue (#2E8FC8) five-pointed star-shaped cell with short blunt points, one point a little longer trailing to the left, a small bright pale cyan (#9FF0FF) nucleus toward the front right, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 75% of the canvas, on a plain white background, no shadow

### mob_cortex_astrocyte__rd_lite__scifi__s2304

`rd_lite__scifi`, 48x48, 2 take(s), seed 2304, remove_bg true, reference anchor t3, billed to the Starter plan, request `d211f880-67b0-4627-a086-e6a16a65f375`

> an astrocyte brain cell: a small round violet (#8A6CF0) cell body with six long thin tapering arms radiating evenly outward like a star, each arm ending in a tiny knob, a small hot-pink (#FF6FC0) nucleus in the centre, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 85% of the canvas, on a plain white background, no shadow

### mob_cortex_microglia__rd_lite__scifi__s2313

`rd_lite__scifi`, 64x64, 2 take(s), seed 2313, remove_bg true, reference none, billed to the Starter plan, request `f8495fc5-1489-42eb-a36c-77bd97b33978`

> a fast hunting microglia cell facing right, shaped like a swept-back arrowhead or comet: a smooth rounded electric-blue (#3A7BFF) head on the right with a dark navy (#1A2A6A) nucleus, its body tapering to the left into many long sharp jagged spiky processes trailing backward like a ragged mane, aggressive and predatory, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 80% of the canvas, on a plain white background, no shadow

### mob_cortex_interneuron__rd_lite__scifi__s2306

`rd_lite__scifi`, 96x96, 2 take(s), seed 2306, remove_bg true, reference anchor t3, billed to the Starter plan, request `e382f72d-1a69-4ba4-af8f-66556cbb16be`

> an interneuron brain cell: a round deep indigo (#4A3BBF) cell body with a bright cyan (#7FF6FF) round core in its centre, five short stubby dendrites around its rim each ending in a small cyan knob, faint thin cyan lines running from the core to the knobs, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the cell fills about 80% of the canvas, on a plain white background, no shadow

### mob_cortex_neuron__rd_lite__scifi__s2307

`rd_lite__scifi`, 128x128, 2 take(s), seed 2307, remove_bg true, reference anchor t3, billed to the Starter plan, request `d12e7870-d1d1-4217-b615-79bd670b0d25`

> a large neuron brain cell: a big perfectly round pale violet (#CFC4FF) soma filling the middle of the canvas, about two thirds of its width, a small cyan (#8FF8FF) nucleus at the exact centre, six short thin dendrite stubs evenly spaced around the rim of the soma, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, on a plain flat mid-grey background, no shadow

### mob_cortex_spark__rd_core__scifi__s2308

`rd_core__scifi`, 16x16, 2 take(s), seed 2308, remove_bg true, reference anchor t3, billed to the Starter plan, request `24533c2e-da6d-46e4-9b85-a64f7b149cc9`

> a small crackling electric spark: a jagged four-pointed star-burst of cyan-white (#9FF8FF) lightning with a bright white centre and sharp zigzag points, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, filling about 70% of the canvas, on a plain flat mid-grey background, no shadow

### boss_warden__rd_lite__scifi__s2309

`rd_lite__scifi`, 256x256, 4 take(s), seed 2309, remove_bg true, reference anchor t3, billed to the Starter plan, request `506edeb8-d714-4051-a601-b3fd01cdf227`

> a huge menacing hooded microglia-prime boss facing right: a deep indigo (#3A2A9F) cell body shaped like a hood or cowl, a fringe of many long curved tentacle-like processes sweeping back to the left with crimson (#D0204A) tips, a single large pale (#E8F4FF) eye near the front right, branching cyan-white lightning veins running across its body, the most imposing creature in the brain, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the creature fills about 88% of the canvas, on a plain white background, no shadow

### bg_cortex_base128__rd_lite__painterly__s2310

`rd_lite__painterly`, 128x128, 2 take(s), seed 2310, remove_bg false, reference none, billed to the Starter plan, request `2aba02d6-d6c9-4b7f-8b61-5d0a047b5e22`

> a flat top-down texture of dark indigo-black brain tissue seen through a microscope, filling the whole image edge to edge: a faint fine web of thin branching neural fibres and soft cloudy patches in deep indigo-black and dark violet (#0A0620, #120A30, #1B1040), evenly spread across the surface, quiet and subtle, no objects

### bg_cortex_particulate__rd_lite__scifi__s2311

`rd_lite__scifi`, 32x32, 2 take(s), seed 2311, remove_bg true, reference none, billed to the Starter plan, request `7a0b52e6-3786-494a-9306-9cbc763bc59d`

> a single soft out-of-focus floating particle in brain fluid: a small round hazy pale lavender (#B7A6FF) blob with a soft dithered falloff toward its edge, centered, filling about 50% of the canvas, on a plain flat mid-grey background, no shadow

### mob_amoeba__rd_lite__scifi__s2315

`rd_lite__scifi`, 96x96, 4 take(s), seed 2315, remove_bg true, reference none, billed to the Starter plan, request `14162d58-e6a2-477c-b834-0b94ba38aae8`

> a large menacing amoeba: a lopsided irregular blob of milky translucent cream jelly (#E8E2D0) with pale grey-blue shading (#B8C4D0) and a granular interior, its outline lumpy and asymmetric with three or four thick rounded lobes of different sizes bulging out, the biggest lobe reaching forward to the right, a small blue-grey (#7C8CA8) nucleus set off-centre toward the back-left, several small round food vacuoles with olive-brown (#8A7A40) contents scattered through the cytoplasm, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the amoeba fills about 80% of the canvas, on a plain flat mid-grey background, no shadow

### player_phage_t1__rd_lite__scifi__s2410

`rd_lite__scifi`, 32x32, 2 take(s), seed 2410, remove_bg true, reference phage t3 anchor, billed to the Starter plan, request `803b7908-826b-4c65-8520-e3fd72b47cde`

> a tiny bacteriophage virus particle seen from directly above: a simple cobalt-blue (#2F6BFF) angular octagonal capsid head with a few light (#8FB8FF) and dark (#1A3CC8) facets and a pale blue-white centre, four short bent tail fibers, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole virus including fibers fills about 85% of the canvas, on a plain white background, no shadow

### player_phage_t2__rd_lite__scifi__s2411

`rd_lite__scifi`, 48x48, 2 take(s), seed 2411, remove_bg true, reference phage t3 anchor, billed to the Starter plan, request `782ae070-b4d5-489c-a52c-9abbb32ee10c`

> a small bacteriophage virus particle seen from directly above: a cobalt-blue (#2F6BFF) angular octagonal capsid head with crisp light (#8FB8FF) and dark (#1A3CC8) facets meeting at a pale blue-white centre, six short bent tail fibers, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole virus including fibers fills about 85% of the canvas, on a plain white background, no shadow

### player_phage_t3__rd_lite__scifi__s2404

`rd_lite__scifi`, 96x96, 2 take(s), seed 2404, remove_bg true, reference none, billed to the Starter plan, request `c85f299f-28d6-48fc-8e5f-561ad335caf7`

> a bacteriophage virus particle seen from directly above: its cobalt-blue (#2F6BFF) icosahedral capsid head has a sharp-cornered hexagonal outline with straight edges, divided into crisp triangular light (#8FB8FF) and dark (#1A3CC8) facets that meet at a pale blue-white centre, six short thin tail fibers, one bent fiber sticking out from each corner of the hexagon like little legs, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole virus including fibers fills about 80% of the canvas, on a plain white background, no shadow

### player_phage_t4__rd_lite__scifi__s2412

`rd_lite__scifi`, 128x128, 2 take(s), seed 2412, remove_bg true, reference phage t3 anchor, billed to the Starter plan, request `ad7bb153-fb7a-4279-b886-4b01097dedbc`

> a large bacteriophage virus particle seen from directly above: a cobalt-blue (#2F6BFF) angular octagonal icosahedral capsid head made of many crisp triangular light (#8FB8FF) and dark (#1A3CC8) facets meeting at a pale blue-white centre, small receptor studs along its edges, eight jointed bent tail fibers around its rim, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole virus including fibers fills about 80% of the canvas, on a plain white background, no shadow

### player_spore_t1__rd_lite__scifi__s2413

`rd_lite__scifi`, 32x32, 2 take(s), seed 2413, remove_bg true, reference spore t3 anchor, billed to the Starter plan, request `7de9523a-0733-4d34-a63d-ab82e2983399`

> a tiny armored viral spore seen from directly above: a round heavy deep purple (#5A36C8) spore with a few thick curved lavender (#B8A0F0) armor plates in a spiral and a small warm cream (#FFF1D6) core, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole spore fills about 85% of the canvas, on a plain white background, no shadow

### player_spore_t2__rd_lite__scifi__s2414

`rd_lite__scifi`, 48x48, 2 take(s), seed 2414, remove_bg true, reference spore t3 anchor, billed to the Starter plan, request `6d150c36-31ae-4ed7-ad0b-1e7104e78b50`

> a small armored viral spore seen from directly above: a round heavy deep purple (#5A36C8) spore covered in six thick overlapping curved lavender (#B8A0F0) armor plates arranged in a spiral, a small warm cream (#FFF1D6) core at the centre, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole spore fills about 85% of the canvas, on a plain white background, no shadow

### player_spore_t3__rd_lite__scifi__s2402

`rd_lite__scifi`, 96x96, 2 take(s), seed 2402, remove_bg true, reference none, billed to the Starter plan, request `d2204fba-4915-4b7a-bee1-da33b324882f`

> an armored viral spore seen from directly above: a round heavy deep purple (#5A36C8) spore covered in thick overlapping curved lavender (#B8A0F0) armor plates arranged in a spiral like a closed bud, a small warm cream (#FFF1D6) core at the centre, chunky and rounded, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the spore fills about 80% of the canvas, on a plain white background, no shadow

### player_spore_t4__rd_lite__scifi__s2415

`rd_lite__scifi`, 128x128, 2 take(s), seed 2415, remove_bg true, reference spore t3 anchor, billed to the Starter plan, request `f49e2a41-d748-4eaa-86ed-94b84bc0841a`

> a large armored viral spore seen from directly above: a round heavy deep purple (#5A36C8) spore covered in many thick overlapping curved lavender (#B8A0F0) armor plates arranged in a spiral like a closed bud, riveted plate edges and fine cracks, a small warm cream (#FFF1D6) core at the centre, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole spore fills about 80% of the canvas, on a plain white background, no shadow

### player_prion_t1__rd_lite__scifi__s2416

`rd_lite__scifi`, 32x32, 2 take(s), seed 2416, remove_bg true, reference prion t3 anchor, billed to the Starter plan, request `5055eeb4-6400-4d52-86a2-de5bc1477120`

> a tiny misfolded prion protein seen from directly above: a pale ivory (#F4F0FF) ribbon curled into a simple three-lobed knot with soft pink (#FFB0E0) edges and a small dark plum hollow at its centre, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole knot fills about 85% of the canvas, on a plain flat mid-grey background, no shadow

### player_prion_t2__rd_lite__scifi__s2417

`rd_lite__scifi`, 48x48, 2 take(s), seed 2417, remove_bg true, reference prion t3 anchor, billed to the Starter plan, request `544579ba-a850-4e51-9532-dacbfc1e4185`

> a small misfolded prion protein seen from directly above: a pale ivory (#F4F0FF) twisted protein ribbon knotted into a three-lobed curl with glossy folds, soft pink (#FFB0E0) edges and a small dark plum (#3A1A40) hollow at its centre, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole knot fills about 85% of the canvas, on a plain flat mid-grey background, no shadow

### player_prion_t3__rd_lite__scifi__s2403

`rd_lite__scifi`, 96x96, 2 take(s), seed 2403, remove_bg true, reference none, billed to the Starter plan, request `0652db93-3534-45e5-b506-518ae415da7d`

> a misfolded prion protein seen from directly above: a pale ivory (#F4F0FF) twisted protein ribbon knotted into a tight three-lobed curl, its folded edges tinged soft pink (#FFB0E0), a small dark plum (#3A1A40) hollow at the centre of the knot, smooth glossy folds, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the knot fills about 80% of the canvas, on a plain flat mid-grey background, no shadow

### player_prion_t4__rd_lite__scifi__s2418

`rd_lite__scifi`, 128x128, 2 take(s), seed 2418, remove_bg true, reference prion t3 anchor, billed to the Starter plan, request `3299cfdb-b839-43a7-8204-53a30fe15be0`

> a large misfolded prion protein seen from directly above: a pale ivory (#F4F0FF) twisted protein ribbon knotted into an intricate three-lobed curl with extra twisting folds and fine glossy highlights, soft pink (#FFB0E0) edges, a dark plum (#3A1A40) hollow at the centre of the knot, seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side, the whole knot fills about 80% of the canvas, on a plain flat mid-grey background, no shadow

### icon_chain__rd_lite__scifi__s2440

`rd_lite__scifi`, 32x32, 2 take(s), seed 2440, remove_bg true, reference none, billed to the Starter plan, request `4f119ce7-beef-4af9-92ad-08f8ee41d33f`

> a game mutation icon: a round cell cracked open down the middle like a split egg, with three small round spiked virus particles shooting outward from the crack in three directions, each trailing a short curved streak, bold simple emblem with a strong silhouette, small palette of scarlet red (#E0303A) and cream tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_parasite__rd_lite__scifi__s2421

`rd_lite__scifi`, 32x32, 2 take(s), seed 2421, remove_bg true, reference none, billed to the Starter plan, request `80086736-997d-4d59-a259-b041349669b4`

> a game mutation icon: a hooked tick-like parasite clamped onto the curved edge of a big cell, draining it through a short thin tube, bold simple emblem with a strong silhouette, small palette of olive green (#7A8A2A) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_singularity__rd_lite__scifi__s2422

`rd_lite__scifi`, 32x32, 2 take(s), seed 2422, remove_bg true, reference none, billed to the Starter plan, request `13a4eb7c-6600-42f7-960e-73f314960533`

> a game mutation icon: a swirling black hole vortex spiral with small specks being pulled into its dark centre, bold simple emblem with a strong silhouette, small palette of deep indigo (#3A2A9F) and pale violet tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_hypermutation__rd_lite__scifi__s2423

`rd_lite__scifi`, 32x32, 2 take(s), seed 2423, remove_bg true, reference none, billed to the Starter plan, request `6c829697-3994-482f-af27-94b83ecfd864`

> a game mutation icon: a twisted double helix strand that bursts into several branching extra strands at its top, bold simple emblem with a strong silhouette, small palette of fuchsia (#D040C0) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_overdrive__rd_lite__scifi__s2424

`rd_lite__scifi`, 32x32, 2 take(s), seed 2424, remove_bg true, reference none, billed to the Starter plan, request `7e9eaa99-6053-483c-b8ab-116db904d8a2`

> a game mutation icon: a bold double forward chevron arrow wrapped in flames, bold simple emblem with a strong silhouette, small palette of fiery orange-red (#FF5A20) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_swarm__rd_lite__scifi__s2425

`rd_lite__scifi`, 32x32, 2 take(s), seed 2425, remove_bg true, reference none, billed to the Starter plan, request `de721f48-9b94-45b3-9fe0-3e685535299a`

> a game mutation icon: three small round virus particles orbiting in a ring around a central point, with curved orbit trails, bold simple emblem with a strong silhouette, small palette of periwinkle blue (#7A8CFF) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_hunger__rd_lite__scifi__s2426

`rd_lite__scifi`, 32x32, 2 take(s), seed 2426, remove_bg true, reference none, billed to the Starter plan, request `3bb90f97-a4d5-4a1b-b523-ef4afd9f0123`

> a game mutation icon: a wide open hungry fanged mouth with a long curling tongue, bold simple emblem with a strong silhouette, small palette of plum purple (#8A2A6A) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_symbiosis__rd_lite__scifi__s2427

`rd_lite__scifi`, 32x32, 2 take(s), seed 2427, remove_bg true, reference none, billed to the Starter plan, request `597edf04-efae-4c9a-b281-761fae384d69`

> a game mutation icon: two small round cells joined side by side with a heart shape between them, bold simple emblem with a strong silhouette, small palette of jade green (#30B070) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_agility__rd_lite__scifi__s23811

`rd_lite__scifi`, 32x32, 1 take(s), seed 23811, remove_bg true, reference none, billed to the Starter plan, request `1de107b3-11b3-4232-a531-076ce1012cbf`

> a game mutation icon: one thick hot magenta hairpin U-turn arrow curving sharply up and back down, large triangular arrowhead pointing down on the right side, two short pink speed streaks at the tail, small palette of magenta and raspberry tones, bold simple emblem with a strong silhouette, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_repair__rd_lite__scifi__s23821

`rd_lite__scifi`, 32x32, 1 take(s), seed 23821, remove_bg true, reference none, billed to the Starter plan, request `75730f65-496e-4095-815b-86859ac55e24`

> a game mutation icon: one hexagonal faceted silver capsid shell with a large bright mint green medical plus sign set into the center, a small crack in the silver shell being healed by the cross, small palette of cool silver and mint tones, bold simple emblem with a strong silhouette, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_reinforced__rd_lite__scifi__s2428

`rd_lite__scifi`, 32x32, 2 take(s), seed 2428, remove_bg true, reference none, billed to the Starter plan, request `e44ab4ed-63fc-46d9-a435-a121882464fe`

> a game upgrade icon: a hexagonal shield with a bold plus sign in its centre, bold simple emblem with a strong silhouette, small palette of steel blue (#5A8AC0) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_medium__rd_lite__scifi__s2429

`rd_lite__scifi`, 32x32, 2 take(s), seed 2429, remove_bg true, reference none, billed to the Starter plan, request `8db05d3c-7132-49d9-ae50-c8eb4e958ce9`

> a game upgrade icon: a round-bottomed laboratory flask filled with bubbling nutrient broth, bold simple emblem with a strong silhouette, small palette of lime green (#8AD040) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_quick__rd_lite__scifi__s2430

`rd_lite__scifi`, 32x32, 2 take(s), seed 2430, remove_bg true, reference none, billed to the Starter plan, request `8a9fd8e5-f04e-4fca-9334-afc50a15efb7`

> a game upgrade icon: a round stopwatch with a lightning bolt on its face, bold simple emblem with a strong silhouette, small palette of bright yellow (#F0D030) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_headstart__rd_lite__scifi__s2441

`rd_lite__scifi`, 32x32, 2 take(s), seed 2441, remove_bg true, reference none, billed to the Starter plan, request `4e057ed4-582b-44a3-87c2-f77988f7f608`

> a game upgrade icon: a round orange cell sitting inside four bold square corner brackets, with four small arrows pointing outward from it toward the corners, showing it growing bigger, bold simple emblem with a strong silhouette, small palette of orange (#F08A30) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_reroll__rd_lite__scifi__s2432

`rd_lite__scifi`, 32x32, 2 take(s), seed 2432, remove_bg true, reference none, billed to the Starter plan, request `bf7c72fc-109b-4b97-92d2-35da03922278`

> a game upgrade icon: a six-sided die circled by two curved arrows, bold simple emblem with a strong silhouette, small palette of cyan (#40C8E8) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_banish__rd_lite__scifi__s2433

`rd_lite__scifi`, 32x32, 2 take(s), seed 2433, remove_bg true, reference none, billed to the Starter plan, request `33f633c3-8bcf-461a-ac4a-5b72ccd72d85`

> a game upgrade icon: a playing card crossed out by a bold X, bold simple emblem with a strong silhouette, small palette of red (#E04050) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_wider__rd_lite__scifi__s2434

`rd_lite__scifi`, 32x32, 2 take(s), seed 2434, remove_bg true, reference none, billed to the Starter plan, request `eb114479-5867-4a5d-ad8b-9e7d55f0e99a`

> a game upgrade icon: a fan of four playing cards spread wide, bold simple emblem with a strong silhouette, small palette of cream-beige (#E8D8B0) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_primed__rd_lite__scifi__s2435

`rd_lite__scifi`, 32x32, 2 take(s), seed 2435, remove_bg true, reference none, billed to the Starter plan, request `405554c4-d186-4efa-aeb1-58bdac66e161`

> a game upgrade icon: a syringe with a small sparkle at its needle tip, bold simple emblem with a strong silhouette, small palette of violet (#9A6AE0) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

### icon_gene_splicer__rd_lite__scifi__s2436

`rd_lite__scifi`, 32x32, 2 take(s), seed 2436, remove_bg true, reference none, billed to the Starter plan, request `f92d7079-5346-4022-8d23-f14a05e555c7`

> a game upgrade icon: a DNA double helix with a pair of open scissors cutting through it, bold simple emblem with a strong silhouette, small palette of pink (#F070A8) tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow

## The Colony's body and Swarm (SYL-169)

Style `rd_core__scifi`, one reference image each, background removed; plan usage only.

- `boss.colony.body` (412x412): the slime mat with dim cells sunk in it, seed 152151 take 1. `bodyRadius` 186 is one body radius; the wavy rim averages 1.05 of it.
- `fx.colony.cells` (256x476, 5 frames): one generated colony (seed 152111 take 3) cut into its 40 cells and packed. Frames are the same cells regraded: at rest, edible, lit for the Streamer, the Burst and the Swarm. `src/game/render/colonyCells.ts` holds each cell's box and place, and the three clumps of them that make the ending's chunks; both files come from one script, so replace them together.
- `fx.colony.swarm` (48x48, 4 frames at 10 fps): the hot front cell, seed 152191 take 3, with a rim light and a pulse added. `bodyRadius` is its round body without the thorns, which is what hits.
- `fx.colony.swarm.cold` (48x48): the cell going home, an image edit of an earlier hot take.

Prompts:

- Mat: "A round flat mat of bacterial biofilm seen straight from above, filling the whole frame edge to edge: one circular mass of dark translucent olive-green slime with many dim small dark round bacterial cells sunk below the surface, thin wet mucus strands webbing between them, softly scalloped glossy outer rim of slime with small highlights on the upper left, deep dark interior, no bright colours, no face, no holes, no plant, single centered subject. On a plain white background."
- Cells: "A huge perfectly circular bacterial colony seen straight from above, filling the whole frame edge to edge: about seventy plump glossy lime-green round bacterial cells of clearly different sizes, large ones in the middle and smaller ones at the rim, every cell a separate rounded bead with its own dark olive outline, dark slime filling the cracks between them, several cells caught dividing in two, crisp pale yellow highlight on the upper left of each cell, darker green shading at the lower right, no face, no plant, no leaves. On a plain white background."
- Hot: "One big perfectly round glossy violet bacterial cell seen from above, bright saturated purple jelly body filling most of the frame, large soft pale lilac highlight on the upper left, darker purple crescent of shade at the lower right, a dense even ring of twelve short thick triangular pale lavender thorns all the way round its edge, thin dark indigo outline, plain unmarked body with no core, no dots, no eye, no face. Single centered game sprite. On a plain white background."

Rejected: hot cells with a glowing round core (an eyeball), and with thorns on the leading side only (small octopuses at phone size).

## Rejected takes (not shipped)

- Style test: `player_t3` default-style takes (flatter than scifi), `player_t3` scifi take 1 (broken spikes), `player_t1` take 1 (small, muddy), `player_t4` take 0 (white background remnants), `mob_coccus` take 1 (soft anti-aliased edge), the first amoeba and bacillus (too yellow, pill seam, leg-like pili), all four 32 px Retro Craft tiles (seams, too bright), the Retro Craft flagella/spores/capsid icons (virion pictures, soft).
- Dish set: `mob_mote` take 1 (grey fringe), `mob_vibrio` take 1 (long sperm-like tail), `mob_bacillus` take 1, `mob_amoeba` take 1, `mob_rotifer` take 1 (stray pixel), `boss_colony` take 0 (cookie-like rim), `boss_colony_nodule` take 0 (reads as a target), `bg_dish_base128` take 1 and the 32 px tile, `bg_dish_particulate` take 1 (dark fringe), `ui_logo` take 0, `ui_capsid_full` take 1, `ui_lunge` take 1, `icon_flagella` s1471 (became a ring), `icon_mitosis` s1485 (read as a button), `icon_chain` s1492 (read as a leaf; `icon.mut.chain` shipped in pass 2 from seed 2440).
- Pass 2: every raw take is kept outside the repository for re-picks. Rejected takes include the RD idle animations for `player.classic.t1` (two runs) and `boss.macrophage`, the pass-2 alternates listed on the review contact sheets, and the first Cortex interneuron (read as a virion before its spikes were pruned).

## Spend

Pass 1 spent $4.22 of the $4.25 cap (balance $4.752 to $0.532): $1.40 on the style test and $2.82 on the Dish set, including rejected takes, comparison calls and one $0.12 seam-tiling edit.

Pass 2 ran on the RD Starter plan (monthly usage, not a per-image balance): 38% of the month's plan usage was spent on generation, 62% was left at hand-off and is held for re-dos after review. The `cost` column shows the list price each call would have had. The review round (spark, neuron, astrocyte, antibody, clot, Warden, Macrophage, glia, B-cell, bacillus, paramecium, Colony nodule, spore t1 and four icons) was done entirely with hand and palette edits and spent nothing.
