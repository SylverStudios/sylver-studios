# Gigavirus art (pass 1: The Dish)

Generated with Retro Diffusion (RD) through its MCP server in Capy thread KING-14, then cleaned locally. The game loads only what `manifest.json` lists; every file here is a transparent PNG at its exact native canvas size, except the opaque `bg.dish.base` tile and the `ui.panel` and `ui.button` 9-slices.

## Conventions

- `manifest.json` is a JSON array of art entries in the design doc section 12 format: `key`, `file`, `type`, `frameWidth`, `frameHeight`, `frames`, `fps`, `loop`, `bodyRadius`, and the optional `originX`/`originY` and `slice`. `file` is relative to this `art/` directory. Every pass-1 entry is a single `image` (`frames` 1, `fps` 0, `loop` false); there are no sheets yet.
- `bodyRadius` is present only on player tiers, creatures, the boss and its nodule. It is the radius, in native pixels, of the circle with the same area as the solid body: the opaque mask after a morphological opening that strips spike tips, cilia, flagella and thin pseudopod ends (opening radius 0-4 px by sprite size), largest component, holes filled. Bodies are centred on the canvas within 1.4 px, except `mob.dish.rotifer`, whose solid-body centre is given by `originX` 74.5 / `originY` 63.7 (native pixels from the top-left; every other body uses the default canvas centre).
- Sprites face right where a facing exists (bacillus, vibrio, paramecium, rotifer). No glow, coloured outline or drop shadow is baked in; the engine adds edibility outlines and bloom.
- 9-slice insets are in each entry's `slice` field: `ui.panel` 12 px and `ui.button` 8 px on every side.
- Icons are 32x32 with 16 colours or fewer (except `icon.mut.capsid`, shipped as generated). Several icons touch the canvas edge (apex, cilia, flagella, mitosis, storm, titan).

## Style recipe for later passes

- Model and style: RD Lite `rd_lite__scifi` for sprites, UI and icons ($0.05 per image at any size). RD Core `rd_core__scifi` for canvases under 32 px (mote, coccus, capsid pip; $0.10 per image). `rd_lite__painterly` for the background, `rd_lite__typography` for the logo, `rd_lite__ui_panel` for the UI kit.
- Reference images: `player.classic.t3.png` is the style anchor for every creature, boss and player tier. `icon.mut.capsid.png` is the reference for round emblems (chemotaxis, aura, dormant, storm) and the HUD pieces; leave the reference off for icons whose shape matters (a round reference turned a whip-tail prompt into a ring).
- Prompt shape: subject first with named hex colours, then `seen from directly above through a microscope, soft top-left rim light, thin dark self-outline, centered with empty margins on every side`, a coverage hint (`fills about 80% of the canvas`), and a flat background with `remove_bg=true`. Use `on a plain white background` for saturated subjects and `on a plain flat mid-grey background` for pale ones (mote, amoeba, rotifer).
- Icons: `a game mutation icon: <one emblem>, bold simple emblem with a strong silhouette, small palette of <hue> tones, soft top-left rim light, thin dark self-outline, centered, filling about 85% of the canvas, on a plain white background, no shadow`, one distinct dominant hue per icon.
- Retro Craft (`rd_craft__texture`, `rd_craft__item`) was tested and dropped: its textures failed the seam check and were far too bright, and its icons came out soft (250-400 colours at 32 px).

## Assets

`Cost` is the price of the generation call that produced the take (calls return 1-4 takes; a shared call is listed on each asset it fed).

| key                    | file                       | size    | bodyRadius | style                 | seed          | reference                 | cost  | post-processing                                                                                                                                                                                                                                                     | prompt                                                                                    |
| ---------------------- | -------------------------- | ------- | ---------- | --------------------- | ------------- | ------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `player.classic.t1`    | `player.classic.t1.png`    | 32x32   | 10.2       | `rd_lite__scifi`      | 1411 (take 0) | anchor t3                 | $0.10 | -                                                                                                                                                                                                                                                                   | [player_t1__rd_lite__scifi__s1411](#player_t1__rd_lite__scifi__s1411)                     |
| `player.classic.t2`    | `player.classic.t2.png`    | 48x48   | 15.2       | `rd_lite__scifi`      | 1412 (take 1) | anchor t3                 | $0.10 | -                                                                                                                                                                                                                                                                   | [player_t2__rd_lite__scifi__s1412](#player_t2__rd_lite__scifi__s1412)                     |
| `player.classic.t3`    | `player.classic.t3.png`    | 96x96   | 32.4       | `rd_lite__scifi`      | 1402 (take 0) | none (this is the anchor) | $0.10 | -                                                                                                                                                                                                                                                                   | [player_t3__rd_lite__scifi__s1402](#player_t3__rd_lite__scifi__s1402)                     |
| `player.classic.t4`    | `player.classic.t4.png`    | 128x128 | 44.2       | `rd_lite__scifi`      | 1414 (take 1) | anchor t3                 | $0.10 | -                                                                                                                                                                                                                                                                   | [player_t4__rd_lite__scifi__s1414](#player_t4__rd_lite__scifi__s1414)                     |
| `mob.dish.mote`        | `mob.dish.mote.png`        | 16x16   | 5.1        | `rd_core__scifi`      | 1451 (take 0) | anchor t3                 | $0.20 | -                                                                                                                                                                                                                                                                   | [mob_mote__rd_core__scifi__s1451](#mob_mote__rd_core__scifi__s1451)                       |
| `mob.dish.coccus`      | `mob.dish.coccus.png`      | 24x24   | 9.8        | `rd_core__scifi`      | 1421 (take 0) | anchor t3                 | $0.20 | -                                                                                                                                                                                                                                                                   | [mob_coccus__rd_core__scifi__s1421](#mob_coccus__rd_core__scifi__s1421)                   |
| `mob.dish.bacillus`    | `mob.dish.bacillus.png`    | 32x32   | 8.0        | `rd_lite__scifi`      | 1455 (take 0) | anchor t3                 | $0.10 | centre seam column repainted from its neighbour; shifted 3 px left and 1 px up; flagellum tip trimmed to keep a 2 px margin                                                                                                                                         | [mob_bacillus__rd_lite__scifi__s1455](#mob_bacillus__rd_lite__scifi__s1455)               |
| `mob.dish.vibrio`      | `mob.dish.vibrio.png`      | 48x48   | 12.0       | `rd_lite__scifi`      | 1452 (take 0) | anchor t3                 | $0.10 | -                                                                                                                                                                                                                                                                   | [mob_vibrio__rd_lite__scifi__s1452](#mob_vibrio__rd_lite__scifi__s1452)                   |
| `mob.dish.paramecium`  | `mob.dish.paramecium.png`  | 64x64   | 21.9       | `rd_lite__scifi`      | 1423 (take 0) | anchor t3                 | $0.10 | -                                                                                                                                                                                                                                                                   | [mob_paramecium__rd_lite__scifi__s1423](#mob_paramecium__rd_lite__scifi__s1423)           |
| `mob.dish.amoeba`      | `mob.dish.amoeba.png`      | 96x96   | 32.6       | `rd_lite__scifi`      | 1454 (take 0) | anchor t3                 | $0.10 | cream mid-tones and shadows recoloured to pale grey-blue (milky jelly), highlights kept cream; shifted 3 px up                                                                                                                                                      | [mob_amoeba__rd_lite__scifi__s1454](#mob_amoeba__rd_lite__scifi__s1454)                   |
| `mob.dish.rotifer`     | `mob.dish.rotifer.png`     | 128x128 | 34.4       | `rd_lite__scifi`      | 1453 (take 0) | anchor t3                 | $0.10 | shifted 5 px left; the solid body's centre is still 10.5 px right of the canvas centre (mouth end is heavier), so the entry carries `originX` 74.5 / `originY` 63.7                                                                                                 | [mob_rotifer__rd_lite__scifi__s1453](#mob_rotifer__rd_lite__scifi__s1453)                 |
| `boss.colony`          | `boss.colony.png`          | 256x256 | 97.8       | `rd_lite__scifi`      | 1456 (take 1) | anchor t3                 | $0.10 | hue shifted +10..+32 deg with a low-frequency noise field for olive/bile-green mottling; quantised to 64 colours; shifted 4 px up                                                                                                                                   | [boss_colony__rd_lite__scifi__s1456](#boss_colony__rd_lite__scifi__s1456)                 |
| `boss.colony.nodule`   | `boss.colony.nodule.png`   | 48x48   | 14.6       | `rd_lite__scifi`      | 1457 (take 1) | anchor t3                 | $0.10 | -                                                                                                                                                                                                                                                                   | [boss_colony_nodule__rd_lite__scifi__s1457](#boss_colony_nodule__rd_lite__scifi__s1457)   |
| `bg.dish.base`         | `bg.dish.base.png`         | 128x128 |            | `rd_lite__painterly`  | 1461 (take 0) | none                      | $0.10 | RD seam_tiling edit ($0.12, seam_width 24, seed 1467) to remove the framed border and wrap seams; 2 px wrap softening; luminance remapped onto the 6-colour Dish ramp 061A1C, 081F20, 0A2424, 0C2B2A, 0F3331, 123A38 (about 87% of pixels in the two darkest steps) | [bg_dish_base128__rd_lite__painterly__s1461](#bg_dish_base128__rd_lite__painterly__s1461) |
| `bg.dish.particulate`  | `bg.dish.particulate.png`  | 32x32   |            | `rd_lite__scifi`      | 1462 (take 0) | none                      | $0.10 | -                                                                                                                                                                                                                                                                   | [bg_dish_particulate__rd_lite__scifi__s1462](#bg_dish_particulate__rd_lite__scifi__s1462) |
| `ui.logo`              | `ui.logo.png`              | 252x54  |            | `rd_lite__typography` | 1463 (take 1) | none                      | $0.10 | cropped to content plus 2 px                                                                                                                                                                                                                                        | [ui_logo__rd_lite__typography__s1463](#ui_logo__rd_lite__typography__s1463)               |
| `ui.panel`             | `ui.panel.png`             | 36x36   |            | `rd_lite__ui_panel`   | 1464 (take 1) | none                      | $0.10 | square panel cut from the kit and rebuilt as a 36x36 9-slice: 12 px corners, edges from the panel's mid row/column, flat centre                                                                                                                                     | [ui_kit__rd_lite__ui_panel__s1464](#ui_kit__rd_lite__ui_panel__s1464)                     |
| `ui.button`            | `ui.button.png`            | 38x16   |            | `rd_lite__ui_panel`   | 1464 (take 1) | none                      | $0.10 | lit half of the kit's pill toggle mirrored into a full pill; centre columns flattened; 9-slice insets 8 px                                                                                                                                                          | [ui_kit__rd_lite__ui_panel__s1464](#ui_kit__rd_lite__ui_panel__s1464)                     |
| `ui.capsid.full`       | `ui.capsid.full.png`       | 16x16   |            | `rd_core__scifi`      | 1465 (take 0) | icon.mut.capsid           | $0.20 | -                                                                                                                                                                                                                                                                   | [ui_capsid_full__rd_core__scifi__s1465](#ui_capsid_full__rd_core__scifi__s1465)           |
| `ui.capsid.empty`      | `ui.capsid.empty.png`      | 16x16   |            | `rd_core__scifi`      | 1465 (take 0) | icon.mut.capsid           | $0.20 | derived locally from ui.capsid.full: interior remapped to a dark violet ramp, outline kept                                                                                                                                                                          | [ui_capsid_full__rd_core__scifi__s1465](#ui_capsid_full__rd_core__scifi__s1465)           |
| `ui.lunge`             | `ui.lunge.png`             | 64x64   |            | `rd_lite__scifi`      | 1466 (take 0) | icon.mut.capsid           | $0.10 | -                                                                                                                                                                                                                                                                   | [ui_lunge__rd_lite__scifi__s1466](#ui_lunge__rd_lite__scifi__s1466)                       |
| `icon.mut.flagella`    | `icon.mut.flagella.png`    | 32x32   |            | `rd_lite__scifi`      | 1473 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_flagella__rd_lite__scifi__s1473](#icon_flagella__rd_lite__scifi__s1473)             |
| `icon.mut.cilia`       | `icon.mut.cilia.png`       | 32x32   |            | `rd_lite__scifi`      | 1474 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither); white background remnant under the strip removed                                                                                                                                                          | [icon_cilia__rd_lite__scifi__s1474](#icon_cilia__rd_lite__scifi__s1474)                   |
| `icon.mut.enzymes`     | `icon.mut.enzymes.png`     | 32x32   |            | `rd_lite__scifi`      | 1475 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_enzymes__rd_lite__scifi__s1475](#icon_enzymes__rd_lite__scifi__s1475)               |
| `icon.mut.capsid`      | `icon.mut.capsid.png`      | 32x32   |            | `rd_lite__scifi`      | 1444 (take 0) | icon.mut.capsid           | $0.10 | as generated (Captain-approved quality target)                                                                                                                                                                                                                      | [icon_capsid__rd_lite__scifi__s1444](#icon_capsid__rd_lite__scifi__s1444)                 |
| `icon.mut.twitch`      | `icon.mut.twitch.png`      | 32x32   |            | `rd_lite__scifi`      | 1476 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_twitch__rd_lite__scifi__s1476](#icon_twitch__rd_lite__scifi__s1476)                 |
| `icon.mut.chemotaxis`  | `icon.mut.chemotaxis.png`  | 32x32   |            | `rd_lite__scifi`      | 1477 (take 0) | icon.mut.capsid           | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_chemotaxis__rd_lite__scifi__s1477](#icon_chemotaxis__rd_lite__scifi__s1477)         |
| `icon.mut.metabolism`  | `icon.mut.metabolism.png`  | 32x32   |            | `rd_lite__scifi`      | 1478 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_metabolism__rd_lite__scifi__s1478](#icon_metabolism__rd_lite__scifi__s1478)         |
| `icon.mut.receptor`    | `icon.mut.receptor.png`    | 32x32   |            | `rd_lite__scifi`      | 1479 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_receptor__rd_lite__scifi__s1479](#icon_receptor__rd_lite__scifi__s1479)             |
| `icon.mut.lysis`       | `icon.mut.lysis.png`       | 32x32   |            | `rd_lite__scifi`      | 1480 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_lysis__rd_lite__scifi__s1480](#icon_lysis__rd_lite__scifi__s1480)                   |
| `icon.mut.aura`        | `icon.mut.aura.png`        | 32x32   |            | `rd_lite__scifi`      | 1481 (take 0) | icon.mut.capsid           | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_aura__rd_lite__scifi__s1481](#icon_aura__rd_lite__scifi__s1481)                     |
| `icon.mut.spores`      | `icon.mut.spores.png`      | 32x32   |            | `rd_lite__scifi`      | 1472 (take 0) | icon.mut.capsid           | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_spores__rd_lite__scifi__s1472](#icon_spores__rd_lite__scifi__s1472)                 |
| `icon.mut.regen`       | `icon.mut.regen.png`       | 32x32   |            | `rd_lite__scifi`      | 1482 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_regen__rd_lite__scifi__s1482](#icon_regen__rd_lite__scifi__s1482)                   |
| `icon.mut.molt`        | `icon.mut.molt.png`        | 32x32   |            | `rd_lite__scifi`      | 1483 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_molt__rd_lite__scifi__s1483](#icon_molt__rd_lite__scifi__s1483)                     |
| `icon.mut.second_wind` | `icon.mut.second_wind.png` | 32x32   |            | `rd_lite__scifi`      | 1484 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither); baked white outer outline removed and the missing dark self-outline completed                                                                                                                             | [icon_second_wind__rd_lite__scifi__s1484](#icon_second_wind__rd_lite__scifi__s1484)       |
| `icon.mut.sense`       | `icon.mut.sense.png`       | 32x32   |            | `rd_lite__scifi`      | 1493 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_sense__rd_lite__scifi__s1493](#icon_sense__rd_lite__scifi__s1493)                   |
| `icon.mut.adrenaline`  | `icon.mut.adrenaline.png`  | 32x32   |            | `rd_lite__scifi`      | 1494 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_adrenaline__rd_lite__scifi__s1494](#icon_adrenaline__rd_lite__scifi__s1494)         |
| `icon.mut.mitosis`     | `icon.mut.mitosis.png`     | 32x32   |            | `rd_lite__scifi`      | 1491 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_mitosis__rd_lite__scifi__s1491](#icon_mitosis__rd_lite__scifi__s1491)               |
| `icon.mut.gigantism`   | `icon.mut.gigantism.png`   | 32x32   |            | `rd_lite__scifi`      | 1486 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_gigantism__rd_lite__scifi__s1486](#icon_gigantism__rd_lite__scifi__s1486)           |
| `icon.mut.dormant`     | `icon.mut.dormant.png`     | 32x32   |            | `rd_lite__scifi`      | 1487 (take 0) | icon.mut.capsid           | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_dormant__rd_lite__scifi__s1487](#icon_dormant__rd_lite__scifi__s1487)               |
| `icon.mut.apex`        | `icon.mut.apex.png`        | 32x32   |            | `rd_lite__scifi`      | 1488 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_apex__rd_lite__scifi__s1488](#icon_apex__rd_lite__scifi__s1488)                     |
| `icon.mut.storm`       | `icon.mut.storm.png`       | 32x32   |            | `rd_lite__scifi`      | 1489 (take 0) | icon.mut.capsid           | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_storm__rd_lite__scifi__s1489](#icon_storm__rd_lite__scifi__s1489)                   |
| `icon.mut.titan`       | `icon.mut.titan.png`       | 32x32   |            | `rd_lite__scifi`      | 1490 (take 0) | none                      | $0.05 | quantised to 16 colours or fewer (median cut, no dither)                                                                                                                                                                                                            | [icon_titan__rd_lite__scifi__s1490](#icon_titan__rd_lite__scifi__s1490)                   |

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

## Rejected takes (not shipped)

- Style test: `player_t3` default-style takes (flatter than scifi), `player_t3` scifi take 1 (broken spikes), `player_t1` take 1 (small, muddy), `player_t4` take 0 (white background remnants), `mob_coccus` take 1 (soft anti-aliased edge), the first amoeba and bacillus (too yellow, pill seam, leg-like pili), all four 32 px Retro Craft tiles (seams, too bright), the Retro Craft flagella/spores/capsid icons (virion pictures, soft).
- Dish set: `mob_mote` take 1 (grey fringe), `mob_vibrio` take 1 (long sperm-like tail), `mob_bacillus` take 1, `mob_amoeba` take 1, `mob_rotifer` take 1 (stray pixel), `boss_colony` take 0 (cookie-like rim), `boss_colony_nodule` take 0 (reads as a target), `bg_dish_base128` take 1 and the 32 px tile, `bg_dish_particulate` take 1 (dark fringe), `ui_logo` take 0, `ui_capsid_full` take 1, `ui_lunge` take 1, `icon_flagella` s1471 (became a ring), `icon_mitosis` s1485 (read as a button), `icon_chain` s1492 (read as a leaf, so `icon.mut.chain` is not shipped).

## Spend

Pass 1 spent $4.22 of the $4.25 cap (balance $4.752 to $0.532): $1.40 on the style test and $2.82 on the Dish set, including rejected takes, comparison calls and one $0.12 seam-tiling edit.
