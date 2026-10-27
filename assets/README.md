# Local assets (gitignored)

`assets/raw/` is the archive for the original Cubism exports and zips:

```text
assets/raw/
├─ adv_live2d_mahoro_019_casual_spring_01/
├─ adv_live2d_mahoro_019_child_casual_spring_01/
├─ adv_live2d_mahoro_019_school_winter_hs_2nd/
└─ *.zip
```

These files are fan-made and are not distributed with the repository. `pnpm import:models` copies
them into `characters/mahoro/skins/*/runtime/` and generates the pack metadata. Do not commit
either directory.
