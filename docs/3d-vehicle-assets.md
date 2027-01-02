# 3D vehicle assets

What a car model has to be for this app to show it, which cars rental fleets here use, and how to make the next 3D body in Blender.
The list itself is `data/vehicles-catalog.json`, checked by `data/vehicles-catalog.schema.json`. Nothing in the app reads it yet.

Status on 2027-01-02: Phase 1 (audit and catalog) is done. Phase 2 (3D bodies) has not started, and it makes original designs only. Findings were read on branch `ui-showroom-redesign` at `eb4d371`.

## What the app needs

| Item | Requirement |
|---|---|
| Viewer | `@google/model-viewer` 4.4.0, a web component that uses three.js inside. Code: `components/FleetModel.tsx` |
| Format | One `.glb` per car. Owner uploads also accept only `.glb`. No USDZ or AR today |
| Mesh compression | `EXT_meshopt_compression` (with `KHR_mesh_quantization`). Its decoder is served from this site |
| Draco and KTX2 | Do not use. Nothing here uses them, and the viewer would fetch their decoders from another company's server |
| Textures | WebP inside the file, 1024 px at most. Plain material colours are better for bodies made here |
| Triangles | Target 15,000 to 45,000. The app has no hard limit |
| Unit | 1 unit = 1 metre, real size |
| Origin | Centre of the car on the ground: x and z centred, wheels touching y = 0 |
| Axes in the file | Y up, nose toward **+Z** |
| Axes in Blender | Z up, nose toward **-Y**, width along X. Export with "+Y Up" on and this becomes +Z |
| Served from | `/models/fleet/v3/<file>.glb`, kept by browsers for a long time, so a changed file needs a new name or folder |
| File names | Lowercase with hyphens: `make-model-genN-year.glb` for a real car, `original-<type>.glb` for a body of our own design |

Measured on the 10 car files the site uses now: 109,000 to 486,000 triangles, 1.7 to 6.5 MB, 4 to 21 textures each. A 15,000 to 45,000 triangle car will look simpler beside them, and will load much faster.

## Where a finished file really goes

`public/models/` is ignored by git and is filled at build time. A file saved only there works on your machine and never reaches the site. To ship one:

1. Add it to the `garahe-models` repo as `v3/<file>.glb`, with a line in its README, and push.
2. In `scripts/fetch-fleet-models.mjs`, set `COMMIT` to that new commit and add the file's SHA-1 to `FILES`.
3. In `lib/fleetModels.ts`, add the car to `FLEET_MODELS`. For an original body, leave the credit fields empty and give it a generic name such as "Compact sedan", never a real car's name.
4. Add its still pictures to `public/car-pics/v1/`: `<key>-hero` (1200 x 631) and `<key>-side` (600 x 240), transparent WebP. A car that can be recoloured needs both in all 13 paint colours (see `lib/showroom.ts`). Without them its picture shows as broken.
5. Set the car's `status` in the catalog to `ready`.

## Conflicts between the Phase 2 rules and the code

1. **Paint name.** The rules name the body `body_paint`. `PAINT_MATERIALS` in `components/FleetModel.tsx` knows only `Paint`, `carpaint`, `carpaint_gold` and `carpaint_Second`, so an owner's colour would not show. Keep `body_paint` and add it to that set.
2. **Year and generation.** `lib/fleetModels.ts` and `lib/showroom.ts` pick a file by words in the car's name and ignore its year. With two Vios files the first would always win. Owners need a generation choice saved on the car (the catalog `id` is made for that) before a second generation of any car goes live. Year alone is not enough, because sale years overlap.
3. **File location.** "The project's asset folder" is the separate models repo, as above.
4. **Compression.** Blender cannot write meshopt. Export plain, then compress (command below).
5. **Joined parts.** The usual optimise settings merge parts and lose the seven names. The command below turns that off.

Seen along the way, not changed:

- A 2023 Innova 2.8 (Gen 2) is shown with the Zenix (Gen 3) body, and a 2021 Corolla Altis with the older body.
- The seven generic body shapes in `scripts/build-body-models.mjs` face +X, not +Z, so their 3D view likely opens from the rear. This comes from their geometry, not from looking at the screen.

## The cars

45 entries: 42 without a 3D file, 3 covered by files already on the site. Order follows how often a car shows up in rental fleet lists, then the group order sedans, MPVs, SUVs and pickups, vans. An asterisk means something in that entry is unconfirmed; the catalog says what. Widths leave out the mirrors. The File column holds the name kept for a file that really shows that car, so an original body never takes one of these names.

### Economy sedans

| Order | Car | Generation | Years sold here | L x W x H, wheelbase (m) | File |
|---|---|---|---|---|---|
| 1 | Toyota Vios | Gen 3, second facelift | 2020 to 2025 | 4.42 x 1.73 x 1.475, 2.55 | `toyota-vios-gen3-2020.glb` |
| 2 | Toyota Vios | Gen 3, first facelift ("Joker") | 2018 to 2020 | 4.425 x 1.73 x 1.475, 2.55 * | `toyota-vios-gen3-2018.glb` |
| 3 | Toyota Vios | Gen 3 ("Superman") | 2013 to 2018 | 4.41 x 1.7 x 1.475, 2.55 | `toyota-vios-gen3-2013.glb` |
| 4 | Mitsubishi Mirage G4 | Gen 1, Dynamic Shield facelift | 2021 to 2025 | 4.305 x 1.67 x 1.515, 2.55 | `mitsubishi-mirage-g4-2021.glb` |
| 5 | Toyota Vios Ativ | Gen 4 | 2025 to now | 4.425 x 1.74 x 1.48, 2.62 | `toyota-vios-gen4-2025.glb` |
| 6 | Honda City | Gen 7, facelift | 2023 to 2026 | 4.589 x 1.748 x 1.467, 2.6 * | `honda-city-gen7-2023.glb` |
| 17 | Honda City | Gen 7 | 2020 to 2023 | 4.553 x 1.748 x 1.467, 2.6 | `honda-city-gen7-2020.glb` |
| 18 | Honda City | Gen 6 | 2014 to 2020 | 4.44 x 1.695 x 1.477, 2.6 * | `honda-city-gen6-2014.glb` |
| 19 | Mitsubishi Mirage G4 | Gen 1 | 2013 to 2021 | 4.305 x 1.67 x 1.515, 2.55 * | `mitsubishi-mirage-g4-2013.glb` |
| 20 | Hyundai Accent | Gen 5 | 2018 to 2022 | 4.44 x 1.729 x 1.45, 2.6 * | `hyundai-accent-gen5-2018.glb` |
| 21 | Hyundai Accent | Gen 4 | 2010 to 2018 | 4.37 x 1.7 x 1.45, 2.57 | `hyundai-accent-gen4-2011.glb` |
| 35 | Honda City | Gen 7, second facelift | 2026 to now | 4.595 x 1.748 x 1.467, 2.6 * | `honda-city-gen7-2026.glb` |
| 36 | Toyota Vios | Gen 2 ("Batman") | 2007 to 2013 | 4.3 x 1.7 x 1.46, 2.55 | `toyota-vios-gen2-2007.glb` |

### MPVs

| Order | Car | Generation | Years sold here | L x W x H, wheelbase (m) | File |
|---|---|---|---|---|---|
| 7 | Toyota Innova | Gen 2, facelift | 2021 to now | 4.735 x 1.83 x 1.795, 2.75 | `toyota-innova-gen2-2021.glb` |
| 8 | Toyota Innova | Gen 2 | 2016 to 2021 | 4.735 x 1.83 x 1.795, 2.75 | `toyota-innova-gen2-2016.glb` |
| 9 | Mitsubishi Xpander | Gen 1, facelift | 2022 to 2025 | 4.595 x 1.75 x 1.75, 2.775 | `mitsubishi-xpander-2022.glb` |
| 10 | Toyota Avanza | Gen 3 | 2022 to now | 4.395 x 1.73 x 1.7, 2.75 * | `toyota-avanza-gen3-2022.glb` |
| 11 | Toyota Veloz | Gen 3 (first sold as its own model) | 2022 to now | 4.475 x 1.775 x 1.7, 2.75 | `toyota-veloz-2022.glb` |
| done | Toyota Zenix | Gen 3 | 2023 to now | 4.755 x 1.845 x 1.79, 2.85 * | `innova.glb` (exists) |
| 22 | Mitsubishi Xpander | Gen 1 | 2018 to 2022 | 4.475 x 1.75 x 1.7, 2.775 | `mitsubishi-xpander-2018.glb` |
| 23 | Toyota Avanza | Gen 2 | 2012 to 2022 | 4.19 x 1.66 x 1.695, 2.655 | `toyota-avanza-gen2-2012.glb` |
| 24 | Toyota Innova | Gen 1 | 2005 to 2016 | 4.585 x 1.765 x 1.76, 2.75 * | `toyota-innova-gen1-2005.glb` |
| 25 | Mitsubishi Xpander | Gen 1, second facelift | 2025 to now | 4.595 x 1.75 x 1.75, 2.775 | `mitsubishi-xpander-2025.glb` |

### SUVs and pickups

| Order | Car | Generation | Years sold here | L x W x H, wheelbase (m) | File |
|---|---|---|---|---|---|
| done | Toyota Fortuner | Gen 2, facelift | 2020 to now | 4.795 x 1.855 x 1.835, 2.745 | `fortuner.glb` (exists) |
| done | Toyota Hilux | Gen 8, facelift | 2020 to 2026 | 5.325 x 1.855 x 1.815, 3.085 * | `hilux.glb` (exists) |
| 12 | Toyota Fortuner | Gen 2 | 2016 to 2020 | 4.795 x 1.855 x 1.835, 2.745 | `toyota-fortuner-gen2-2016.glb` |
| 13 | Mitsubishi Montero Sport | Gen 3, facelift | 2019 to 2024 | 4.825 x 1.815 x 1.835, 2.8 * | `mitsubishi-montero-sport-gen3-2019.glb` |
| 26 | Mitsubishi Montero Sport | Gen 3, second facelift | 2024 to now | 4.825 x 1.815 x 1.835, 2.8 * | `mitsubishi-montero-sport-gen3-2024.glb` |
| 27 | Mitsubishi Montero Sport | Gen 3 | 2016 to 2019 | 4.785 x 1.815 x 1.805, 2.8 | `mitsubishi-montero-sport-gen3-2016.glb` |
| 28 | Toyota Hilux | Gen 8 | 2015 to 2020 | 5.335 x 1.855 x 1.815, 3.085 * | `toyota-hilux-gen8-2015.glb` |
| 29 | Toyota Hilux | Gen 9 | 2026 to now | 5.32 x 1.885 x 1.815, 3.085 * | `toyota-hilux-gen9-2026.glb` |
| 37 | Mitsubishi Montero Sport | Gen 2 | 2008 to 2016 | 4.695 x 1.815 x 1.84, 2.8 | `mitsubishi-montero-sport-gen2-2008.glb` |
| 38 | Toyota Fortuner | Gen 1, second facelift | 2011 to 2016 | 4.695 x 1.84 x 1.85, 2.75 * | `toyota-fortuner-gen1-2011.glb` |
| 39 | Toyota Hilux | Gen 7, second facelift | 2011 to 2015 | 5.26 x 1.835 x 1.86, 3.085 | `toyota-hilux-gen7-2011.glb` |

### Vans

| Order | Car | Generation | Years sold here | L x W x H, wheelbase (m) | File |
|---|---|---|---|---|---|
| 14 | Toyota Hiace Commuter Deluxe | Gen 6 | 2019 to now | 5.265 x 1.95 x 1.99, 3.21 | `toyota-hiace-commuter-gen6-2019.glb` |
| 15 | Toyota Hiace GL Grandia | Gen 6 | 2019 to now | 5.265 x 1.95 x 1.99, 3.21 | `toyota-hiace-gl-grandia-gen6-2019.glb` |
| 16 | Toyota Hiace Commuter | Gen 5 | 2005 to now | 4.695 x 1.695 x 1.98, 2.57 | `toyota-hiace-commuter-gen5-2005.glb` |
| 30 | Toyota Hiace GL Grandia | Gen 5 | 2005 to 2019 | 4.84 x 1.88 x 2.105, 2.57 | `toyota-hiace-gl-grandia-gen5-2005.glb` |
| 31 | Toyota Hiace Super Grandia | Gen 6 | 2019 to now | 5.3 x 1.97 x 1.99, 3.21 | `toyota-hiace-super-grandia-gen6-2019.glb` |
| 32 | Nissan NV350 Urvan | E26 | 2015 to now | 4.695 x 1.695 x 1.99, 2.555 | `nissan-nv350-urvan-2015.glb` |

### Extras also seen in fleets

| Order | Car | Generation | Years sold here | L x W x H, wheelbase (m) | File |
|---|---|---|---|---|---|
| 33 | Toyota Wigo | Gen 2 | 2023 to now | 3.76 x 1.665 x 1.515, 2.525 * | `toyota-wigo-gen2-2023.glb` |
| 34 | Nissan Almera | N18 | 2021 to now | 4.495 x 1.74 x 1.46, 2.62 | `nissan-almera-n18-2021.glb` |
| 40 | Toyota Wigo | Gen 1 | 2014 to 2023 | 3.6 x 1.6 x 1.52, 2.45 * | `toyota-wigo-gen1-2014.glb` |
| 41 | Nissan Almera | N17 | 2013 to 2021 | 4.425 x 1.695 x 1.505, 2.6 * | `nissan-almera-n17-2013.glb` |
| 42 | Suzuki Ertiga | Gen 2 | 2019 to now | 4.395 x 1.735 x 1.69, 2.74 | `suzuki-ertiga-gen2-2019.glb` |

Not in the table:

- Seven more cars already have files on the site: Camry, Civic, Corolla, Mirage hatchback, Navara, Outlander and Terra. The Mirage file is the hatchback and does not cover the G4.
- Use only files from the models repo's `v3/` folder. Those are the ones cleared for this site.
- Left out on purpose: first Vios (2003 to 2007) and first Avanza (2006 to 2011), too old for most fleets; the new Accent, not on sale here; the next Fortuner, not revealed yet.

### About the names

- Superman (2013 Vios), Joker (2018 facelift) and Batman (2007) are seller and owner nicknames. The order is consistent in what was read, but no official source uses them.
- The fourth Vios is sold here as Ativ, and the third Innova as Zenix.
- Honda calls the 2020 City its seventh generation. Some local press calls it the fifth.

### How sure the data is

Sizes come from Toyota Philippines brochures where they could be opened, otherwise from Philippine car sites, and from general size databases for older cars. Every entry lists its sources. `styling_cues` come from those sources. `cues_to_check_in_photos` do not, so treat them as unchecked. Both are there to tell one generation from another, for example when an owner picks a car. They are not a modelling brief.

Popularity comes from reading the fleet lists of several Philippine rental companies and one listing site. No official rental count was found, so the order is a judgement.

## Phase 2: original bodies

A carmaker's design belongs to the carmaker, so nothing here models a recognisable copy of a real car. Phase 2 makes original bodies at real size classes instead.

- **Own design.** No real car's grille, lights, body lines, badges, logos or name. Do not work from photos or drawings of a real car.
- **No third-party model files.** The owner ruled out model libraries, download tools and AI model generators on 2027-01-02. The 10 cars already on the site stay as they are.
- **Real size.** Take the length, width, height and wheelbase from the catalog for the size class. Sizes are facts, looks are not.
- **Honest label.** Show an original body as what it is, such as "Compact sedan". It can stand in for a car of that size only with a label saying the picture is not the actual car.
- **One at a time.** Make one, show it, then wait for a yes before the next.

First body: **`original-compact-sedan.glb`**, 4.420 x 1.730 x 1.475 m, wheelbase 2.550 m, a common size for rental sedans here.

Needs: Blender with the Blender MCP add-on connected, Node 20 or newer, and this branch checked out.

1. Read this file. Set the scene to metric, unit scale 1. Put a box of the exact size on the ground with the nose toward -Y.
2. Model half the car, Mirror on X, then Subdivision and Bevel. Keep the applied total at 15,000 to 45,000 triangles. Closed surfaces, dark glass, no detailed interior.
3. Name both the meshes and their materials: `body_paint`, `windows_glass`, `wheels_tires`, `rims`, `headlights`, `taillights`, `grille_trim`.
4. Look at front 3/4, side and rear 3/4 views in EEVEE or Solid view. Check the proportions, and change anything that reads as a real make.
5. Apply all transforms (scale 1, 1, 1). Origin at the centre on the ground.
6. Export GLB with +Y Up and Apply Modifiers on, and Draco off.
7. Compress without merging parts (run it in this project after `npm install`, which brings the tool):

```
npx gltf-transform optimize raw.glb original-compact-sedan.glb --compress meshopt --palette false --join false --flatten false --instance false --simplify false --texture-compress webp --texture-size 1024
```

8. Check the result: size within 1 cm, lowest point at 0, nose toward +Z, seven names still there, triangles in range. Compression can add a scale to the nodes; that is normal as long as the real size is right.
9. Ship it with the steps under "Where a finished file really goes", on a branch, and ask before anything goes live. Step 5 there does not apply, because an original body does not complete any car in the catalog.
