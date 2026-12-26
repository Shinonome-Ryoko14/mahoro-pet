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

| Source skin           | Added skin        | Accessories                             |
| --------------------- | ----------------- | --------------------------------------- |
| `casual_spring`       | `daisy_maid`      | Independently moving apron and headband |
| `child_casual_spring` | `strawberry_knit` | Strawberry hair clip                    |

Generated packs stay under the ignored `characters/mahoro/skins/` directory.
Only the Mahoro renderer reads the extra `MahoroLayers` in the generated model
settings. Original packs and the default selection are preserved.

Run the builder again after importing models to restore missing skin registrations.
Existing outfit directories are checked and left untouched. If an outfit differs,
move its directory aside before rebuilding. The `--check` option compares all seven
PNG files byte for byte and checks layer settings and skin registration without
writing to the character directory.
