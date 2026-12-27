# Local Mahoro outfits

After `pnpm install` and `pnpm import:models`, run these commands from the repository root.

```sh
node scripts/wardrobe/build.mjs
node scripts/wardrobe/build.mjs --check
pnpm validate:packs
```

The builder uses the desktop Electron dependency and local Cubism Core in a hidden
window. It requires both original spring packs. Their mesh order and UV layouts
determine how the fabric is projected.

| Source skin           | Added skin        | Accessories                                         |
| --------------------- | ----------------- | --------------------------------------------------- |
| `casual_spring`       | `daisy_maid`      | Independently moving apron and headband             |
| `child_casual_spring` | `strawberry_knit` | Strawberry hair clip                                |
| `casual_spring`       | `iris_yukata`     | Floral yukata, obi, hanging sleeves and a fox mask  |
| `casual_spring`       | `plum_kimono`     | Plum kimono with a patterned hem and longer sleeves |
| `casual_spring`       | `moon_pajamas`    | Tiered doll nightgown, satin bows and rabbit clip   |
| `child_casual_spring` | `child_maid`      | Pleated skirt, pinafore, headband and ribbon        |

Generated packs stay under the ignored `characters/mahoro/skins/` directory.
Only the Mahoro renderer reads the extra `MahoroLayers` in the generated model
settings. Original packs and the default selection are preserved.

The child maid band follows three pairs of hair vertices along the crown and temples.
The other seasonal hair clips use the temple strand as a pin, and the local barrette
span determines their rotation and foreshortening. For sleeves, `left` and `right`
mark the elbow seam, `center` tracks the cuff and `behind` places the hanging fabric
behind both arms. These vertex references are specific to the original spring rigs.

Run the builder again after importing models to restore missing skin registrations.
Existing outfit directories are checked and left untouched. If an outfit differs,
move its directory aside before rebuilding. The `--check` option compares all 25
PNG files byte for byte and checks layer settings and skin registration without
writing to the character directory.

Use the desktop toolbar, context menu or mouse wheel to switch outfits. The web preview
offers the same selector. These outfits use the original motion sets. Some animations
can overlap a sleeve or the hem because the base models have no dedicated garment rig.

After `pnpm build:desktop`, run `node scripts/wardrobe/verify.mjs` to check each variant's
behavior profile, load and head tap in a fresh Electron profile. The four new outfits
appear in a local contact sheet under `test-results/wardrobe.png`.
