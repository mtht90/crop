# Third-party notices — @nice2dev/assets-2d

The code of this package (catalog, loader) is MIT-licensed. The content in `files/` comes from the
packs listed below — each with its name, author, URL and licence, also for CC0 content.

Allowed licences (owner decision 4, 2026-12-23): CC0 1.0, public domain, SIL Open Font License 1.1
for fonts, MIT / Apache-2.0 for code and data. Not allowed: CC BY / CC BY-SA, store licences.

<!-- set:kenney-particles -->

## Kenney Particle Pack (`files/kenney-particles/`)

- Pack: "Kenney Particle Pack" (1.1) by Kenney (www.kenney.nl), taken from "Kenney Game Assets All-in-1 3.9.0" on 2026-12-24
- URL: https://kenney.nl/assets/particle-pack
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`2D assets/Particle Pack/License.txt` in the collection) — "Particle Pack (1.1)": “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "Particle Pack by Kenney (www.kenney.nl), CC0 1.0" (the pack also credits Indigo Ray,
  Craig Nisbet, Zoltan Erdokovy, Heliagon, ThreeDee, Killst4r and Tim2501 for filter templates)

What was changed (`scripts/build-particles.mjs`): the 80 sprites of the pack's "PNG (Transparent)" folder
down-sampled from 512 × 512 to 128 × 128 pixels (box filter in premultiplied alpha), stored as 8-bit PNG,
renamed to kebab-case. Not included: the "Rotated" copies, the black-background copies, the Unity samples.

Files used (80): `circle-01`, `circle-02`, `circle-03`, `circle-04`, `circle-05`, `dirt-01`, `dirt-02`, `dirt-03`, `fire-01`, `fire-02`, `flame-01`, `flame-02`, `flame-03`, `flame-04`, `flame-05`, `flame-06`, `flare-01`, `light-01`, `light-02`, `light-03`, `magic-01`, `magic-02`, `magic-03`, `magic-04`, `magic-05`, `muzzle-01`, `muzzle-02`, `muzzle-03`, `muzzle-04`, `muzzle-05`, `scorch-01`, `scorch-02`, `scorch-03`, `scratch-01`, `slash-01`, `slash-02`, `slash-03`, `slash-04`, `smoke-01`, `smoke-02`, `smoke-03`, `smoke-04`, `smoke-05`, `smoke-06`, `smoke-07`, `smoke-08`, `smoke-09`, `smoke-10`, `spark-01`, `spark-02`, `spark-03`, `spark-04`, `spark-05`, `spark-06`, `spark-07`, `star-01`, `star-02`, `star-03`, `star-04`, `star-05`, `star-06`, `star-07`, `star-08`, `star-09`, `symbol-01`, `symbol-02`, `trace-01`, `trace-02`, `trace-03`, `trace-04`, `trace-05`, `trace-06`, `trace-07`, `twirl-01`, `twirl-02`, `twirl-03`, `window-01`, `window-02`, `window-03`, `window-04`.
<!-- /set:kenney-particles -->

<!-- set:kenney-patterns -->

## Kenney Pattern Pack (`files/patterns/kenney-patterns/`)

- Pack: "Kenney Pattern Pack" (1.1) by Kenney (www.kenney.nl), downloaded from https://kenney.nl/assets/pattern-pack on 2026-12-25 (`kenney_pattern-pack.zip`, 1224706 bytes, SHA-256 `903051a40a0d9a62de5e87b03992a7084305453806102d1e7b9d13c210be93ac`)
- URL: https://kenney.nl/assets/pattern-pack
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`License.txt` in the zip) — "Pattern Pack (1.1)", creation date 25-07-2024: “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "Pattern Pack by Kenney (www.kenney.nl), CC0 1.0"

What was taken (`scripts/build-patterns.mjs`): the 84 vector files of the pack (`Vector/`), copied
unchanged and renamed to kebab-case (204020 bytes). Not included: the PNG renders and the tilesheets. The entries carry
`tile: true` because the pack page tags the pack "seamless" (https://kenney.nl/assets/pattern-pack, read 2026-12-25).

## Kenney Pattern Pack Lines (`files/patterns/kenney-patterns-lines/`)

- Pack: "Kenney Pattern Pack Lines" (1.0) by Kenney (www.kenney.nl), downloaded from https://kenney.nl/assets/pattern-pack-lines on 2026-12-25 (`kenney_pattern-pack-lines.zip`, 774269 bytes, SHA-256 `934c8945d3fb956b12723b4bf83b3856156b313233edab3f42509d79abb451c9`)
- URL: https://kenney.nl/assets/pattern-pack-lines
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`License.txt` in the zip) — "Pattern Pack Lines (1.0)", creation date 28-10-2022: “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "Pattern Pack Lines by Kenney (www.kenney.nl), CC0 1.0"

What was taken (`scripts/build-patterns.mjs`): the 60 vector files of the pack (`Vector/`), copied
unchanged and renamed to kebab-case (51498 bytes). Not included: the PNG renders and the tilesheets. The entries carry
`tile: true` because the pack page tags the pack "seamless" (https://kenney.nl/assets/pattern-pack-lines, read 2026-12-25).

## Kenney Pattern Pack Extra (`files/patterns/kenney-patterns-extra/`)

- Pack: "Kenney Pattern Pack Extra" (1.1) by Kenney (www.kenney.nl), downloaded from https://kenney.nl/assets/pattern-pack-extra on 2026-12-25 (`kenney_pattern-pack-extra.zip`, 1586053 bytes, SHA-256 `44279c01068326caf74faa41090717dc613cd1dd285cdae7a4444658d99b2bed`)
- URL: https://kenney.nl/assets/pattern-pack-extra
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`License.txt` in the zip) — "Pattern Pack Extra (1.1)", creation date 13-08-2026: “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "Pattern Pack Extra by Kenney (www.kenney.nl), CC0 1.0"

What was taken (`scripts/build-patterns.mjs`): the 84 vector files of the pack (`Vector/`), copied
unchanged and renamed to kebab-case (405027 bytes). Not included: the PNG renders and the tilesheets. The entries carry
`tile: true` because the pack page tags the pack "seamless" (https://kenney.nl/assets/pattern-pack-extra, read 2026-12-25).

<!-- /set:kenney-patterns -->

<!-- set:kenney-splats -->

## Kenney Splat Pack (`files/splats/kenney-splats/`)

- Pack: "Kenney Splat Pack" (1.0) by Kenney (www.kenney.nl), downloaded from https://kenney.nl/assets/splat-pack on 2026-12-25 (`kenney_splat-pack.zip`, 351719 bytes, SHA-256 `cf50b2671c48fd5b957e249447c9b0dff63c878a538c8e38af282b51f1571925`)
- URL: https://kenney.nl/assets/splat-pack
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`License.txt` in the zip) — "Splat Pack (1.0)", creation date 16-03-2022: “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "Splat Pack by Kenney (www.kenney.nl), CC0 1.0"

What was taken (`scripts/build-splats.mjs`): the 36 splats — the 256 px PNG and the SVG of each, copied
unchanged and renamed to kebab-case (170505 bytes). Not included: the 512 px PNG copies (the SVG scales), `overview.svg`.

<!-- /set:kenney-splats -->

<!-- set:kenney-ui -->

## Kenney UI Pack (`files/ui/kenney-ui/`)

- Pack: "Kenney UI Pack" (2.0) by Kenney (www.kenney.nl), downloaded from https://kenney.nl/assets/ui-pack on 2026-12-25 (`kenney_ui-pack.zip`, 1229750 bytes, SHA-256 `a8a14a234911eb648c062622915c93e79e94e97cb7f9f375a70f6617f1174318`)
- URL: https://kenney.nl/assets/ui-pack
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`License.txt` in the zip) — "UI Pack (2.0)", creation date 12-06-2024: “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "UI Pack by Kenney (www.kenney.nl), CC0 1.0"

What was taken (`scripts/build-ui.mjs`): 188 pieces (82 blue, 82 grey, 24 extra) — the PNG (`Default`) and the SVG of each,
copied unchanged and renamed to kebab-case (349534 bytes). Not included: the Green, Red and Yellow themes, the
`Double` PNG copies (the SVG scales), the `Font` and `Sounds` folders. The pieces are document content for games and
mock-ups, not icons of the Nice2Dev interface.

<!-- /set:kenney-ui -->

<!-- set:google-fonts -->

## Fonts from google/fonts (`files/fonts/`)

- Repository: https://github.com/google/fonts at commit `ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9` (2026-12-18); every file
  downloaded from raw.githubusercontent.com on 2026-12-25 (URL, bytes and SHA-256 of each file are in the
  round-89 download record of the package's build)
- Each family folder of the repository carries its licence file (`OFL.txt` or `LICENSE.txt`) and `METADATA.pb`; the
  licence file decides, and it ships next to the fonts unchanged.
- The font files ship unmodified: no subsetting, no renaming, no format conversion; variable fonts stay variable. The
  Reserved Font Names an `OFL.txt` declares therefore stay with the original fonts.
- Every font maps the Polish letters ąęłńóśźżĄĘŁŃÓŚŹŻ (checked by `scripts/build-fonts.mjs` and by the package test).

### Inter (`files/fonts/inter/`)

- Family: "Inter (google/fonts)" by Rasmus Andersson — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/inter
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/inter/OFL.txt`
- Copyright: Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter)
- Files (unmodified, 1783172 bytes): `Inter-Italic[opsz,wght].ttf`, `Inter[opsz,wght].ttf`

### Roboto (`files/fonts/roboto/`)

- Family: "Roboto (google/fonts)" by Christian Robertson, ParaType, Font Bureau — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/roboto
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/roboto/OFL.txt`
- Copyright: Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic)
- Files (unmodified, 1019528 bytes): `Roboto-Italic[wdth,wght].ttf`, `Roboto[wdth,wght].ttf`

### Open Sans (`files/fonts/open-sans/`)

- Family: "Open Sans (google/fonts)" by Steve Matteson — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/opensans
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/open-sans/OFL.txt`
- Copyright: Copyright 2020 The Open Sans Project Authors (https://github.com/googlefonts/opensans)
- Files (unmodified, 1116628 bytes): `OpenSans-Italic[wdth,wght].ttf`, `OpenSans[wdth,wght].ttf`

### Montserrat (`files/fonts/montserrat/`)

- Family: "Montserrat (google/fonts)" by Julieta Ulanovsky, Sol Matas, Juan Pablo del Peral, Jacques Le Bailly — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/montserrat
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/montserrat/OFL.txt`
- Copyright: Copyright 2024 The Montserrat.Git Project Authors (https://github.com/JulietaUla/Montserrat.git)
- Files (unmodified, 1507312 bytes): `Montserrat-Italic[wght].ttf`, `Montserrat[wght].ttf`

### Source Sans 3 (`files/fonts/source-sans-3/`)

- Family: "Source Sans 3 (google/fonts)" by Paul D. Hunt — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/sourcesans3
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/source-sans-3/OFL.txt`
- Copyright: Copyright 2010-2020 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'. All Rights Reserved. Source is a trademark of Adobe in the United States and/or other countries.
- Files (unmodified, 1041712 bytes): `SourceSans3-Italic[wght].ttf`, `SourceSans3[wght].ttf`

### Work Sans (`files/fonts/work-sans/`)

- Family: "Work Sans (google/fonts)" by Wei Huang — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/worksans
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/work-sans/OFL.txt`
- Copyright: Copyright 2019 The Work Sans Project Authors (https://github.com/weiweihuanghuang/Work-Sans)
- Files (unmodified, 697828 bytes): `WorkSans-Italic[wght].ttf`, `WorkSans[wght].ttf`

### Lora (`files/fonts/lora/`)

- Family: "Lora (google/fonts)" by Cyreal — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/lora
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/lora/OFL.txt`
- Copyright: Copyright 2011 The Lora Project Authors (https://github.com/cyrealtype/Lora-Cyrillic), with Reserved Font Name "Lora".
- Files (unmodified, 433428 bytes): `Lora-Italic[wght].ttf`, `Lora[wght].ttf`

### Playfair Display (`files/fonts/playfair-display/`)

- Family: "Playfair Display (google/fonts)" by Claus Eggers Sørensen — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/playfairdisplay
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/playfair-display/OFL.txt`
- Copyright: Copyright 2017 The Playfair Display Project Authors (https://github.com/clauseggers/Playfair-Display), with Reserved Font Name "Playfair Display"
- Files (unmodified, 579412 bytes): `PlayfairDisplay-Italic[wght].ttf`, `PlayfairDisplay[wght].ttf`

### EB Garamond (`files/fonts/eb-garamond/`)

- Family: "EB Garamond (google/fonts)" by Georg Duffner, Octavio Pardo — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/ebgaramond
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/eb-garamond/OFL.txt`
- Copyright: Copyright 2017 The EB Garamond Project Authors (https://github.com/octaviopardo/EBGaramond12)
- Files (unmodified, 1605644 bytes): `EBGaramond-Italic[wght].ttf`, `EBGaramond[wght].ttf`

### PT Serif (`files/fonts/pt-serif/`)

- Family: "PT Serif (google/fonts)" by ParaType — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/ptserif
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/pt-serif/OFL.txt`
- Copyright: Copyright (c) 2010, ParaType Ltd. (http://www.paratype.com/public), with Reserved Font Names "PT Sans", "PT Serif" and "ParaType".
- Files (unmodified, 1411980 bytes): `PT_Serif-Web-Bold.ttf`, `PT_Serif-Web-BoldItalic.ttf`, `PT_Serif-Web-Italic.ttf`, `PT_Serif-Web-Regular.ttf`

### Zilla Slab (`files/fonts/zilla-slab/`)

- Family: "Zilla Slab (google/fonts)" by Typotheque — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/zillaslab
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/zilla-slab/OFL.txt`
- Copyright: Copyright 2017, The Mozilla Foundation
- Files (unmodified, 1101116 bytes): `ZillaSlab-Regular.ttf`, `ZillaSlab-Italic.ttf`, `ZillaSlab-Bold.ttf`, `ZillaSlab-BoldItalic.ttf`

### Bitter (`files/fonts/bitter/`)

- Family: "Bitter (google/fonts)" by Sol Matas — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/bitter
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/bitter/OFL.txt`
- Copyright: Copyright 2011 The Bitter Project Authors (https://github.com/solmatas/BitterPro) with Reserved Font Name "Bitter Pro".
- Files (unmodified, 646288 bytes): `Bitter-Italic[wght].ttf`, `Bitter[wght].ttf`

### JetBrains Mono (`files/fonts/jet-brains-mono/`)

- Family: "JetBrains Mono (google/fonts)" by JetBrains, Philipp Nurullin, Konstantin Bulenkov — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/jetbrainsmono
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/jet-brains-mono/OFL.txt`
- Copyright: Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)
- Files (unmodified, 378764 bytes): `JetBrainsMono-Italic[wght].ttf`, `JetBrainsMono[wght].ttf`

### Fira Code (`files/fonts/fira-code/`)

- Family: "Fira Code (google/fonts)" by The Mozilla Foundation, Telefonica S.A., Nikita Prokopov — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/firacode
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/fira-code/OFL.txt`
- Copyright: Copyright 2014-2020 The Fira Code Project Authors (https://github.com/tonsky/FiraCode)
- Files (unmodified, 260364 bytes): `FiraCode[wght].ttf`

### Source Code Pro (`files/fonts/source-code-pro/`)

- Family: "Source Code Pro (google/fonts)" by Paul D. Hunt — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/sourcecodepro
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/source-code-pro/OFL.txt`
- Copyright: Copyright 2010, 2012 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name 'Source'. All Rights Reserved. Source is a trademark of Adobe Systems Incorporated in the United States and/or other countries.
- Files (unmodified, 387192 bytes): `SourceCodePro-Italic[wght].ttf`, `SourceCodePro[wght].ttf`

### IBM Plex Mono (`files/fonts/ibm-plex-mono/`)

- Family: "IBM Plex Mono (google/fonts)" by Mike Abbink, Bold Monday — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/ibmplexmono
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/ibm-plex-mono/OFL.txt`
- Copyright: Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"
- Files (unmodified, 561796 bytes): `IBMPlexMono-Regular.ttf`, `IBMPlexMono-Italic.ttf`, `IBMPlexMono-Bold.ttf`, `IBMPlexMono-BoldItalic.ttf`

### Oswald (`files/fonts/oswald/`)

- Family: "Oswald (google/fonts)" by Vernon Adams, Kalapi Gajjar, Cyreal — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/oswald
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/oswald/OFL.txt`
- Copyright: Copyright 2016 The Oswald Project Authors (https://github.com/googlefonts/OswaldFont)
- Files (unmodified, 172088 bytes): `Oswald[wght].ttf`

### Bebas Neue (`files/fonts/bebas-neue/`)

- Family: "Bebas Neue (google/fonts)" by Ryoichi Tsunekawa — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/bebasneue
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/bebas-neue/OFL.txt`
- Copyright: Copyright © 2010 by Dharma Type.
- Files (unmodified, 61400 bytes): `BebasNeue-Regular.ttf`

### Anton (`files/fonts/anton/`)

- Family: "Anton (google/fonts)" by Vernon Adams — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/anton
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/anton/OFL.txt`
- Copyright: Copyright 2020 The Anton Project Authors (https://github.com/googlefonts/AntonFont.git)
- Files (unmodified, 170812 bytes): `Anton-Regular.ttf`

### Abril Fatface (`files/fonts/abril-fatface/`)

- Family: "Abril Fatface (google/fonts)" by TypeTogether — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/abrilfatface
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/abril-fatface/OFL.txt`
- Copyright: Copyright (c) 2011, TypeTogether (www.type-together.com), with Reserved Font Names "Abril" and "Abril Fatface"
- Files (unmodified, 67364 bytes): `AbrilFatface-Regular.ttf`

### Archivo Black (`files/fonts/archivo-black/`)

- Family: "Archivo Black (google/fonts)" by Omnibus-Type — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/archivoblack
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/archivo-black/OFL.txt`
- Copyright: Copyright 2017 The Archivo Black Project Authors (https://github.com/Omnibus-Type/ArchivoBlack)
- Files (unmodified, 90988 bytes): `ArchivoBlack-Regular.ttf`

### Caveat (`files/fonts/caveat/`)

- Family: "Caveat (google/fonts)" by Impallari Type — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/caveat
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/caveat/OFL.txt`
- Copyright: Copyright 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat)
- Files (unmodified, 403648 bytes): `Caveat[wght].ttf`

### Dancing Script (`files/fonts/dancing-script/`)

- Family: "Dancing Script (google/fonts)" by Impallari Type — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/dancingscript
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/dancing-script/OFL.txt`
- Copyright: Copyright 2016 The Dancing Script Project Authors (https://github.com/googlefonts/DancingScript), with Reserved Font Name 'Dancing Script'.
- Files (unmodified, 133636 bytes): `DancingScript[wght].ttf`

### Pacifico (`files/fonts/pacifico/`)

- Family: "Pacifico (google/fonts)" by Vernon Adams, Jacques Le Bailly, Botjo Nikoltchev, Ani Petrova — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/pacifico
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/pacifico/OFL.txt`
- Copyright: Copyright 2018 The Pacifico Project Authors (https://github.com/googlefonts/Pacifico)
- Files (unmodified, 329380 bytes): `Pacifico-Regular.ttf`

### Patrick Hand (`files/fonts/patrick-hand/`)

- Family: "Patrick Hand (google/fonts)" by Patrick Wagesreiter — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/patrickhand
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/patrick-hand/OFL.txt`
- Copyright: Copyright (c) 2010-2012 Patrick Wagesreiter (mail@patrickwagesreiter.at)
- Files (unmodified, 214772 bytes): `PatrickHand-Regular.ttf`

### Press Start 2P (`files/fonts/press-start-2p/`)

- Family: "Press Start 2P (google/fonts)" by CodeMan38 — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/pressstart2p
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/press-start-2p/OFL.txt`
- Copyright: Copyright 2012 The Press Start 2P Project Authors (cody@zone38.net), with Reserved Font Name "Press Start 2P".
- Files (unmodified, 118204 bytes): `PressStart2P-Regular.ttf`

### Pixelify Sans (`files/fonts/pixelify-sans/`)

- Family: "Pixelify Sans (google/fonts)" by Stefie Justprince — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/pixelifysans
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/pixelify-sans/OFL.txt`
- Copyright: Copyright 2021 The Pixelify Sans Project Authors (https://github.com/eifetx/Pixelify-Sans)
- Files (unmodified, 79160 bytes): `PixelifySans[wght].ttf`

### VT323 (`files/fonts/vt-323/`)

- Family: "VT323 (google/fonts)" by Peter Hull — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/vt323
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/vt-323/OFL.txt`
- Copyright: Copyright 2011, The VT323 Project Authors (peter.hull@oikoi.com)
- Files (unmodified, 153116 bytes): `VT323-Regular.ttf`

### Nunito (`files/fonts/nunito/`)

- Family: "Nunito (google/fonts)" by Vernon Adams, Cyreal, Jacques Le Bailly — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/nunito
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/nunito/OFL.txt`
- Copyright: Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito)
- Files (unmodified, 558764 bytes): `Nunito-Italic[wght].ttf`, `Nunito[wght].ttf`

### Quicksand (`files/fonts/quicksand/`)

- Family: "Quicksand (google/fonts)" by Andrew Paglinawan — https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/quicksand
- Licence: SIL Open Font License 1.1 — SPDX `OFL-1.1` — the family's own `OFL.txt`, shipped unchanged as `files/fonts/quicksand/OFL.txt`
- Copyright: Copyright 2011 The Quicksand Project Authors (https://github.com/andrew-paglinawan/QuicksandFamily), with Reserved Font Name “Quicksand”.
- Files (unmodified, 124824 bytes): `Quicksand[wght].ttf`

<!-- /set:google-fonts -->

<!-- set:textures -->

## Poly Haven (`files/textures/polyhaven/`)

- Source: "Poly Haven" — https://polyhaven.com/textures (each texture's page below); the 1k "Diffuse" JPG of each texture, downloaded
  on 2026-12-25 through the files API (https://api.polyhaven.com/files/<id>)
- Licence: CC0 1.0 Universal — SPDX `CC0-1.0`. Statement on https://polyhaven.com/license (read 2026-12-25): “All assets
  ( HDRIs , textures and 3D models ) on this site are the original work of Poly Haven staff, or artists who willingly and
  directly donate/sell their work to Poly Haven. Our assets are all licensed as CC0 , which is effectively Public Domain
  even in jurisdictions that do not support the Public Domain.”
- What was taken (`scripts/build-textures.mjs`): 22 colour maps, copied unchanged (7722418 bytes):

- `wood_table_001_diff_1k.jpg` — "Wood Table 001" by Dimitrios Savva, Rico Cilliers, https://polyhaven.com/a/wood_table_001 (1024 × 1024, 215573 bytes; SHA-256 `460dd08d240f4a1f02982415048c3c5c200f385db212da18dc7e2df68bf4d0be`)
- `weathered_brown_planks_diff_1k.jpg` — "Weathered Brown Planks" by Dimitrios Savva, Rico Cilliers, https://polyhaven.com/a/weathered_brown_planks (1024 × 1024, 226049 bytes; SHA-256 `94833feda44e025a9139f7b5723ea84e4f0258d3b54939a79e1013c133085e29`)
- `fine_grained_wood_col_1k.jpg` — "Fine Grained Wood" by Rob Tuytel, https://polyhaven.com/a/fine_grained_wood (1024 × 1024, 336305 bytes; SHA-256 `d171f45ef01bc6e239b00dfaa4961bcd27f7d8e93e3962da3bd3d0ce703d802c`)
- `brown_planks_04_diff_1k.jpg` — "Brown Planks 04" by Rob Tuytel, https://polyhaven.com/a/brown_planks_04 (1024 × 1024, 190645 bytes; SHA-256 `24f2b4163a90c80fe2a0b124a4d92d0eafe64a68eb5298a9b46161cc5aa64c03`)
- `concrete_floor_worn_001_diff_1k.jpg` — "Concrete Floor Worn 001" by Dimitrios Savva, Rico Cilliers, https://polyhaven.com/a/concrete_floor_worn_001 (1024 × 1024, 118806 bytes; SHA-256 `6e40c0fc908f4d66431836f5abe203f3a4eb064e88824378a91a46a26e2f464c`)
- `concrete_wall_003_diff_1k.jpg` — "Concrete Wall 003" by Dimitrios Savva, Rico Cilliers, https://polyhaven.com/a/concrete_wall_003 (1024 × 1024, 264756 bytes; SHA-256 `7d1d4b9f5ed1aa3e6385ef3232e26e123a3dac5f364e44f9f34784e39bf8d6bb`)
- `brick_4_diff_1k.jpg` — "Brick 4" by Rob Tuytel, https://polyhaven.com/a/brick_4 (1024 × 1024, 331598 bytes; SHA-256 `8b2492a0483446093038c5620dce1fa7c9f66c4824985030b3c95dba77ac0269`)
- `red_bricks_04_diff_1k.jpg` — "Red Bricks 04" by Rob Tuytel, https://polyhaven.com/a/red_bricks_04 (1024 × 1024, 283965 bytes; SHA-256 `c3a51662fd3e859242d949843e88e8ca7ae50dd3bb57c4cad5b544d0a16111cd`)
- `stone_brick_wall_001_diff_1k.jpg` — "Stone Brick Wall 001" by Dimitrios Savva, Rico Cilliers, https://polyhaven.com/a/stone_brick_wall_001 (1024 × 1024, 259947 bytes; SHA-256 `15fb31a178401eda2a2b86da539fa39021a08c7a43e902af785f99e18cba6311`)
- `brown_leather_albedo_1k.jpg` — "Brown Leather" by Rob Tuytel, https://polyhaven.com/a/brown_leather (1024 × 1024, 503348 bytes; SHA-256 `7e9e1d6566d1fd91d4ceb4966c4820361e85d53a7a828b6bab3b2a093a876cd1`)
- `fabric_leather_01_diff_1k.jpg` — "Fabric Leather 01" by Rob Tuytel, https://polyhaven.com/a/fabric_leather_01 (1024 × 1024, 510537 bytes; SHA-256 `19d8935e5f9ece35b422290b1a0333cc438fabab88990d8217ee37408bc33c64`)
- `crepe_georgette_diff_1k.jpg` — "Crepe Georgette" by colormass, Rico Cilliers, https://polyhaven.com/a/crepe_georgette (1024 × 1041, 474704 bytes; SHA-256 `6fdb3b245a8721aac49c293a47ebe58654618f7440631de5ac5b6cd67ab2db4a`)
- `stretch_poplin_diff_1k.jpg` — "Stretch Poplin" by colormass, Rico Cilliers, https://polyhaven.com/a/stretch_poplin (1024 × 988, 493642 bytes; SHA-256 `43d1fa852fea75ef9ccb0832f70df3d717190263f3048c4d26a8ec764af49640`)
- `green_metal_rust_diff_1k.jpg` — "Green Metal Rust" by Rob Tuytel, https://polyhaven.com/a/green_metal_rust (1024 × 1024, 212088 bytes; SHA-256 `4509ab0cb1cf6bf9b9f970450a41f83ebd9bff178006deae568ff34b404856fc`)
- `blue_metal_plate_diff_1k.jpg` — "Blue Metal Plate" by Rob Tuytel, https://polyhaven.com/a/blue_metal_plate (1024 × 1024, 395923 bytes; SHA-256 `a0162bffce47d4a35613a12af22571b28c18412dc5805cbb69eac343554ef750`)
- `snow_02_diff_1k.jpg` — "Snow 02" by Rob Tuytel, https://polyhaven.com/a/snow_02 (1024 × 1024, 325497 bytes; SHA-256 `523a4e69c90b96d787dd69b897f29a2b3761a017024405c60aa630d1e8e9009a`)
- `sand_01_diff_1k.jpg` — "Sand 01" by Rob Tuytel, https://polyhaven.com/a/sand_01 (1024 × 1024, 485088 bytes; SHA-256 `a73b90eaa6d675ef57e7d48a8cf23e1f412e353ab2e29cf73930b8ecd4e76875`)
- `grass_path_3_diff_1k.jpg` — "Grass Path 3" by Rob Tuytel, https://polyhaven.com/a/grass_path_3 (1024 × 1024, 646551 bytes; SHA-256 `71b0a514bbb65a0ec2731e82b6bad0bb3a1e089cb671cf697bfe53f75f5da943`)
- `forrest_ground_01_diff_1k.jpg` — "Forest Ground 01" by Rob Tuytel, https://polyhaven.com/a/forrest_ground_01 (1024 × 1024, 833711 bytes; SHA-256 `3dd6875cb3908e022a3c45ebbffa5e84c670ff2691fbbb6dc9ea4bff88523800`)
- `beige_wall_001_diff_1k.jpg` — "Beige Wall 001" by Dimitrios Savva, Rico Cilliers, https://polyhaven.com/a/beige_wall_001 (1024 × 1024, 33074 bytes; SHA-256 `72104704d0b9bd3713c5f6238971252b63eccf6e61263059c674caa8f3d0fa6d`)
- `floor_tiles_06_diff_1k.jpg` — "Floor Tiles 06" by Rob Tuytel, https://polyhaven.com/a/floor_tiles_06 (1024 × 1024, 356257 bytes; SHA-256 `ac159ca6072e30dd9d5c65e2d6eae7bb55a7dc9f06e6d141e9119390563511c2`)
- `moon_03_diff_1k.jpg` — "Moon 03" by Greg Zaal, Rico Cilliers, Jenelle van Heerden, https://polyhaven.com/a/moon_03 (1024 × 1024, 224354 bytes; SHA-256 `218aa7b679ee01fd15cb56f4b78181c852267c45ef5ae57c8559fcf2cd7b6ffc`)

## ambientCG (`files/textures/ambientcg/`)

- Source: "ambientCG" — https://ambientcg.com/ (each material's page below); the `_Color` JPG taken out of each material's
  1K-JPG zip, downloaded on 2026-12-25
- Licence: CC0 1.0 Universal — SPDX `CC0-1.0`. Statement on https://docs.ambientcg.com/license/ (read 2026-12-25): “All
  ambientCG assets are provided under the Creative Commons CC0 1.0 Universal License . This applies to the downloadable
  asset files and the material preview renders shown for each asset on the site.”
- `tile: true`: each material page offers a "Tiling Preview" (the map repeated); the Poly Haven maps carry no `tile`
  because their pages do not say "seamless".
- What was taken: 7 colour maps, copied unchanged (3912429 bytes); the other maps of the zips were not
  taken:

- `Concrete034_1K-JPG_Color.jpg` — "Concrete 034" by ambientCG (Lennart Demes), https://ambientcg.com/view?id=Concrete034 (1024 × 512, 269501 bytes; from `Concrete034_1K-JPG.zip`, 3657575 bytes, SHA-256 `5839d284d94ffb8d2a56df742ec522b13dd311c52dbd42b8fd33f0409ceedb81`)
- `Paper003_1K-JPG_Color.jpg` — "Paper 003" by ambientCG (Lennart Demes), https://ambientcg.com/view?id=Paper003 (1024 × 1024, 116443 bytes; from `Paper003_1K-JPG.zip`, 2545301 bytes, SHA-256 `90b44da4c960ba044b37c26713c50ef1986687a522f1bbe847aeb9b471409040`)
- `Cardboard004_1K-JPG_Color.jpg` — "Cardboard 004" by ambientCG (Lennart Demes), https://ambientcg.com/view?id=Cardboard004 (1024 × 1024, 1156430 bytes; from `Cardboard004_1K-JPG.zip`, 5970368 bytes, SHA-256 `f427eb664e0cbc97fc1e7066a800f3ad656ad4eeaa0d0314182ea8b7f03e4a64`)
- `Metal049A_1K-JPG_Color.jpg` — "Metal 049A" by ambientCG (Lennart Demes), https://ambientcg.com/view?id=Metal049A (1024 × 1024, 455982 bytes; from `Metal049A_1K-JPG.zip`, 2744738 bytes, SHA-256 `4f6a79e535261ab55cc6feefed0037124885720ce7b781fc2efa3fa22792af42`)
- `CorrugatedSteel009_1K-JPG_Color.jpg` — "Corrugated Steel 009" by ambientCG (Lennart Demes), https://ambientcg.com/view?id=CorrugatedSteel009 (1024 × 512, 511931 bytes; from `CorrugatedSteel009_1K-JPG.zip`, 3912365 bytes, SHA-256 `fa917cba8bbf4ceb645cf27e4c1a4a17621d3b1ad44a4125997cdd05662711fb`)
- `PaintedPlaster017_1K-JPG_Color.jpg` — "Painted Plaster 017" by ambientCG (Lennart Demes), https://ambientcg.com/view?id=PaintedPlaster017 (1024 × 512, 378542 bytes; from `PaintedPlaster017_1K-JPG.zip`, 4721132 bytes, SHA-256 `bae0380d82b6ccac8943b4980417cb3c9de5c896218339c108056f1dfb8e886c`)
- `Terrazzo013_1K-JPG_Color.jpg` — "Terrazzo 013" by ambientCG (Lennart Demes), https://ambientcg.com/view?id=Terrazzo013 (1024 × 1024, 1023600 bytes; from `Terrazzo013_1K-JPG.zip`, 5022480 bytes, SHA-256 `89c61bfc4bf2b1c938184e3fd4b46267e3ba0ca09770a126223be0194bccdd89`)

<!-- /set:textures -->

<!-- set:palettes -->

## Palettes (`files/palettes/`)

The colours are in the catalog entries (`colors`); the `.gpl` files next to them are generated from the same lists by
`scripts/build-palettes.mjs` (GIMP palette format).

### PICO-8 palette (`files/palettes/hardware-palettes/pico-8.gpl`)

- Source: "PICO-8 palette" by Lexaloffle Games (Joseph White, "zep") — https://www.lexaloffle.com/pico-8.php?page=faq
- Licence: CC0 1.0 — SPDX `CC0-1.0`. Statement in the PICO-8 FAQ (read 2026-12-25): “Can I use the PICO-8 palette and/or
  font for something? Yes, please do. The palette and font are both available under a CC-0 license. -- zep”
  - `pico-8` — PICO-8 (16): The 16 colours of the PICO-8 fantasy console (the base palette; the "secret" extra 16 are not included).

### Hardware palettes (`files/palettes/hardware-palettes/`)

The colours of old computers and consoles are facts about the hardware (public domain, `LicenseRef-PublicDomain`). Some
are computed here from the documented colour scheme, the others are taken as the named list gives them:

- "Hardware palettes computed from their documented colour schemes" — IBM (CGA, EGA), Sinclair Research (ZX Spectrum), Amstrad (CPC) — values computed for this package; scheme reference: https://en.wikipedia.org/wiki/List_of_8-bit_computer_hardware_graphics
  - `cga` — CGA (16 colours) (16): Computed from the 4-bit RGBI scheme: 0xAA per colour bit, +0x55 for the intensity bit, colour 6 as brown (#aa5500) like the IBM 5153 monitor. Index order 0-15.
  - `ega` — EGA (64 colours) (64): Computed from the 6-bit rgbRGB scheme: each channel 0x00 / 0x55 / 0xAA / 0xFF from its two bits. Index order 0-63.
  - `zx-spectrum` — ZX Spectrum (15): Computed: black, then the seven basic colours at level 0xD8 and the seven BRIGHT colours at 0xFF, in colour-number order (blue, red, magenta, green, cyan, yellow, white). Black has no bright variant, so 15 colours.
  - `amstrad-cpc` — Amstrad CPC (27): Computed: the 27 firmware colours 0-26, colour n = 9·G + 3·R + B with each channel at 0x00, 0x80 or 0xFF.
- "Commodore 64 VIC-II colours (Pepto, 2001)" — Philip "Pepto" Timmermann; https://www.pepto.de/projects/colorvic/2001/
  - `c64` — Commodore 64 (16): The VIC-II colours 0-15 (black, white, red, cyan, purple, green, blue, yellow, orange, brown, light red, dark grey, grey, light green, light blue, light grey) from Pepto's 2001 analysis, the gamma-corrected results table.
- "Hardware palette values as listed on Lospec" — Lospec palette list (hardware by Nintendo, the MSX makers, Apple); https://lospec.com/palette-list
  - `nes` — NES (2C02) (54): The 54 distinct colours of the common 64-entry NES RGB table used by early emulators, as Lospec lists it ("Nintendo Entertainment System", 55 colours) without the second white #f8f8f8 ($20, the same white as $30 on the hardware).
  - `msx` — MSX (TMS9918) (15): The 15 colours of the TMS9918 video chip (colour 0 is transparent), in the order Lospec lists them ("MSX").
  - `apple-ii` — Apple II (low resolution) (15): The low-resolution colours of the Apple II (its two greys are the same colour, so 15), in the order Lospec lists them ("Apple II").
- "Console palette values as listed on Wikipedia" — Wikipedia, "List of video game console palettes" (hardware by Atari, Nintendo); https://en.wikipedia.org/wiki/List_of_video_game_console_palettes
  (only the colour values, which are facts, are taken — none of the article's text or pictures)
  - `game-boy` — Game Boy (DMG) greens (4): The four shades of the original Game Boy screen, darkest first, as the Wikipedia table "Original Game Boy" lists them.
  - `game-boy-pocket` — Game Boy Pocket greys (4): The grey variant: the four shades of the Game Boy Pocket screen, darkest first (Wikipedia table "Game Boy Pocket").
  - `atari-2600-ntsc` — Atari 2600 (NTSC) (128): The 128 NTSC colours of the TIA, from the Wikipedia table (8 luminances × 16 hues), in register order $00, $02 … $FE (hue-major).

### Paleto Vol.01 (free) (`files/palettes/paleto/`)

- Source: "Paleto Vol.01 (free)" by Paleto — https://paleto.itch.io/paleto-vol01; the colours as the author lists them on
  Lospec (each palette's page below)
- Licence: CC0 1.0 — SPDX `CC0-1.0`. Statements (read 2026-12-25): on the volume page “4 palettes · 64 colors · Fantasy RPG,
  Horror Dark, Deep Sea and Retro 8-bit. CC0.”; on each palette's page “CC0 — free commercial use, no attribution
  required.” and “LICENSE — CC0. No restrictions, no attribution. Ever.”; on each palette's Lospec page “Part of Paleto
  Vol. 01 — CC0 pixel art color palettes.” The pages also carry the author's note “AI Disclosure: AI Assisted, Graphics”.
  - `retro-8-bit` — Retro 8-Bit (16): https://paleto.itch.io/paleto-retro-8bit, https://lospec.com/palette-list/retro-8-bit
  - `deep-sea` — Deep Sea (16): https://paleto.itch.io/paleto-deep-sea, https://lospec.com/palette-list/deep-sea
  - `horror-dark` — Horror Dark (16): https://paleto.itch.io/paleto-horror-dark, https://lospec.com/palette-list/horror-dark
  - `fantasy-rpg` — Fantasy RPG (16): https://paleto.itch.io/paleto-fantasy-rpg, https://lospec.com/palette-list/fantasy-rpg

### Open Color (`files/palettes/open-color/`)

- Source: "Open Color" by heeyeun (Yeun) — https://github.com/yeun/open-color, release v1.9.1 (commit `4434e648042d63656c871d966e9ad62fdef160a6`), `open-color.json`
- Licence: MIT — SPDX `MIT`; the licence file ships as `files/palettes/open-color/LICENSE`. Its text:

```text
MIT License

Copyright (c) 2016 heeyeun

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

<!-- /set:palettes -->

<!-- set:brushes -->

## MyPaint brushes (mypaint-brushes 2.0.2) (`files/brushes/mypaint/`)

- Source: "MyPaint brushes (mypaint-brushes 2.0.2)" — https://github.com/mypaint/mypaint-brushes, tag `v2.0.2` (commit `0df6d130152a94c3bd67709941978074a1303cc5`); each preset downloaded from
  raw.githubusercontent.com on 2026-12-25
- Licence: CC0 1.0 — SPDX `CC0-1.0`. The collection's `Licenses.dep5` at that tag: “Files: brushes/* … By policy,
  MyPaint's brush settings are released into the public domain. … License: CC0-1.0”, and per folder: ramon (Ramón
  Miranda), tanda (Marcelo "Tanda" Cerviño), deevad/* (David Revoy), kaerhon_v1/* (Guillaume Loussarévian) — each
  “License: CC0-1.0”. `brushes/deevad/readme.txt`: “This brush kit is released in public domain … Creative Commons Zero
  Public Domain”; `brushes/kaerhon_v1/ReadMe.txt`: “This brush pack is licensed under the CC0.”
- What was taken (`scripts/build-brushes.mjs`): 80 presets (`.myb`), copied unchanged and renamed to kebab-case
  (499161 bytes), from the folders `deevad`, `classic`, `ramon`, `tanda`, `experimental`, `kaerhon_v1`. Not included: the preview images
  (`*_prev.png`) — the collection's README allows CC BY / CC BY-SA for such visible parts, so they stay out.

## David Revoy Krita brushes 2025-01 bundle (`files/brushes/deevad-krita/`)

- Source: "David Revoy Krita brushes 2025-01 bundle" by David Revoy (Deevad) — https://www.davidrevoy.com/article1060/krita-brushes-2025-01-bundle; the bundle `deevad-bundle_25.01.zip` (https://www.peppercarrot.com/extras/resources/deevad-bundle_25.01.zip,
  8509341 bytes, SHA-256 `4c628a9418fcde63abacafdcb143881f2cbbf907275cb4f72335545841cf8173` — the checksum the article publishes), downloaded on 2026-12-25
- Licence: CC0 1.0 — SPDX `CC0-1.0`. The article (published 2025-01-11, read 2026-12-25): “These brushes are licensed under
  CC-0 Public domain . You are free to do commercial work with them, to reshare them, to fork them, to reuse them, to
  include them in your software.” The bundle's `meta.xml`: `<meta:license>CC-0</meta:license>`. (The article's own
  pictures are CC BY — none of them is taken.)
- What was taken: 19 presets (`.kpp`, copied unchanged, renamed to kebab-case without the sorting prefix and the
  " - deevad 25" suffix; 1285927 bytes) and the 8 PNG tips they use, as shipped in the bundle's
  `brushes/` folder: `chisel_streaks.png`, `bristle.png`, `flat-tip-dirty.png`, `bristles_circle_medium.png`, `chalk.png`, `chalk_sparse.png`, `splat_dots.png`, `scribbles.png`. Every resource the presets embed is a file of
  the bundle itself (checked by the script): `brushes/bristle.png`, `brushes/bristles_circle_medium.png`, `brushes/chalk.png`, `brushes/chalk_sparse.png`, `brushes/chisel_streaks.png`, `brushes/flat-tip-dirty.png`, `brushes/scribbles.png`, `brushes/splat_dots.png`, `patterns/10_drawed_dotted.png`, `patterns/4-paper-soft-grain_testtweak2.png`.

<!-- /set:brushes -->

<!-- set:kenney-board-game -->

## Kenney Boardgame Pack (`files/board-game/kenney-boardgame/`)

- Pack: "Kenney Boardgame Pack" (1.0) by Kenney (www.kenney.nl), taken from "Kenney Game Assets All-in-1 3.9.0" on 2026-12-25
- URL: https://kenney.nl/assets/boardgame-pack
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`2D assets/Boardgame Pack/License.txt` in the collection) — "Boardgame Pack (1.0)": “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "Boardgame Pack by Kenney (www.kenney.nl), CC0 1.0"

What was taken (`scripts/build-boardgame.mjs`): 221 entries — 133 pieces (19 shapes × 7 colours; the
file is the outlined style, variants `flat` and `two-tone`), 12 die faces (red and white; the outlined face, variant
`plain`), 8 poker chips (seen from above, outlined; variants `plain`, `side`, `side-border`), 53 playing
cards (52 + a joker) and 15 card backs — the PNGs copied unchanged and renamed (390539 bytes). A piece is
named by its column on the pack's sheet (`Spritesheets/pieces<Colour>.png`: pawn-a, pawn-b, pawn-c, peg, figure-a, figure-b, meeple, house-a, house-b, house-c, tower, coin, coin-flat, car, boat, plane, train, flag-a, flag-b); the pack numbers the
files of each colour in another order, so each file was matched to its cell of the sheet pixel by pixel (largest mean
difference 0.0000). The pack's "red" pieces are orange. Not included: the spritesheets and their XML, the vectors (one
sheet per colour, not one file per piece), the previews.

Pieces, shape ← file number of the outlined / flat / two-tone file:

- Black: pawn-a ← 00/18/18, pawn-b ← 01/00/00, pawn-c ← 02/01/01, peg ← 03/02/02, figure-a ← 04/03/03, figure-b ← 05/04/04, meeple ← 06/05/05, house-a ← 07/06/06, house-b ← 08/07/07, house-c ← 09/08/08, tower ← 10/09/09, coin ← 11/10/10, coin-flat ← 12/11/11, car ← 13/12/12, boat ← 14/13/13, plane ← 15/14/14, train ← 16/15/15, flag-a ← 17/16/16, flag-b ← 18/17/17
- Blue: pawn-a ← 01/17/18, pawn-b ← 02/18/00, pawn-c ← 03/00/01, peg ← 04/01/02, figure-a ← 05/02/03, figure-b ← 06/03/04, meeple ← 07/04/05, house-a ← 08/05/06, house-b ← 09/06/07, house-c ← 10/07/08, tower ← 11/08/09, coin ← 12/09/10, coin-flat ← 13/10/11, car ← 14/11/12, boat ← 15/12/13, plane ← 16/13/14, train ← 17/14/15, flag-a ← 18/15/16, flag-b ← 00/16/17
- Green: pawn-a ← 00/18/18, pawn-b ← 01/00/00, pawn-c ← 02/01/01, peg ← 03/02/02, figure-a ← 04/03/03, figure-b ← 05/04/04, meeple ← 06/05/05, house-a ← 07/06/06, house-b ← 08/07/07, house-c ← 09/08/08, tower ← 10/09/09, coin ← 11/10/10, coin-flat ← 12/11/11, car ← 13/12/12, boat ← 14/13/13, plane ← 15/14/14, train ← 16/15/15, flag-a ← 17/16/16, flag-b ← 18/17/17
- Purple: pawn-a ← 00/00/00, pawn-b ← 01/01/01, pawn-c ← 02/02/02, peg ← 03/03/03, figure-a ← 04/04/04, figure-b ← 05/05/05, meeple ← 06/06/06, house-a ← 07/07/07, house-b ← 08/08/08, house-c ← 09/09/09, tower ← 10/10/10, coin ← 11/11/11, coin-flat ← 12/12/12, car ← 13/13/13, boat ← 14/14/14, plane ← 15/15/15, train ← 16/16/16, flag-a ← 17/17/17, flag-b ← 18/18/18
- Red: pawn-a ← 00/00/00, pawn-b ← 01/01/01, pawn-c ← 02/02/02, peg ← 03/03/03, figure-a ← 04/04/04, figure-b ← 05/05/05, meeple ← 06/06/06, house-a ← 07/07/07, house-b ← 08/08/08, house-c ← 09/09/09, tower ← 10/10/10, coin ← 11/11/11, coin-flat ← 12/12/12, car ← 13/13/13, boat ← 14/14/14, plane ← 15/15/15, train ← 16/16/16, flag-a ← 17/17/17, flag-b ← 18/18/18
- White: pawn-a ← 00/18/18, pawn-b ← 01/00/00, pawn-c ← 02/01/01, peg ← 03/02/02, figure-a ← 04/03/03, figure-b ← 05/04/04, meeple ← 06/05/05, house-a ← 07/06/06, house-b ← 08/07/07, house-c ← 09/08/08, tower ← 10/09/09, coin ← 11/10/10, coin-flat ← 12/11/11, car ← 13/12/12, boat ← 14/13/13, plane ← 15/14/14, train ← 16/15/15, flag-a ← 17/16/16, flag-b ← 18/17/17
- Yellow: pawn-a ← 18/18/18, pawn-b ← 00/00/00, pawn-c ← 01/01/01, peg ← 02/02/02, figure-a ← 03/03/03, figure-b ← 04/04/04, meeple ← 05/05/05, house-a ← 06/06/06, house-b ← 07/07/07, house-c ← 08/08/08, tower ← 09/09/09, coin ← 10/10/10, coin-flat ← 11/11/11, car ← 12/12/12, boat ← 13/13/13, plane ← 14/14/14, train ← 15/15/15, flag-a ← 16/16/16, flag-b ← 17/17/17

## Kenney Playing Cards Pack (`files/board-game/kenney-cards/`)

- Pack: "Kenney Playing Cards Pack" (1.0) by Kenney (www.kenney.nl), taken from "Kenney Game Assets All-in-1 3.9.0" on 2026-12-25
- URL: https://kenney.nl/assets/playing-cards-pack
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`2D assets/Playing Cards Pack/License.txt` in the collection) — "Playing Cards Pack (1.0)", creation date 01-12-2020: “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "Playing Cards Pack by Kenney (www.kenney.nl), CC0 1.0"

What was taken (`scripts/build-boardgame.mjs`): 116 entries — the 56 cards of `PNG/Cards (large)` (64 × 64 pixel art:
52 cards, two jokers, a back and a blank card) and the 60 colour cards of `PNG/Cards (medium)` (32 × 32: four
colours × 0–9, draw, reverse, skip and blank, a back, a draw card, a blank and a wild card) — the PNGs copied unchanged and
renamed (28129 bytes). Draw them with `image-rendering: pixelated`. Not included: the
medium and small copies of the deck, the suit and dice minis, the tilesheets, the previews.

## Kenney Board Game Icons (`files/board-game/kenney-boardgame-icons/`)

- Pack: "Kenney Board Game Icons" (1.1) by Kenney (www.kenney.nl), taken from "Kenney Game Assets All-in-1 3.9.0" on 2026-12-25
- URL: https://kenney.nl/assets/board-game-icons
- Licence: CC0 1.0 Universal — no rights reserved (<https://creativecommons.org/publicdomain/zero/1.0/>) — SPDX `CC0-1.0`
- Licence file of the pack, quoted as written (`Icons/Board Game Icons/License.txt` in the collection) — "Board Game Icons (1.1)", creation date 22-07-2024: “License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial projects. Support us by crediting Kenney or www.kenney.nl (this is not mandatory)”
- Credit line of the author: "Board Game Icons by Kenney (www.kenney.nl), CC0 1.0"

What was taken (`scripts/build-boardgame.mjs`): the 255 SVGs of `Vector/Icons`, renamed to kebab-case
(259262 bytes). Two changes in every file: the pack's SVGs have no size, so each gets the
64 px frame of its PNG copy (`viewBox="-32 -32 64 64" width="64" height="64"` — the drawing is centred on 0, one
unit per pixel), and its one white fill (`#FFFFFF`) becomes `currentColor` (black in an `<img>`, the text colour when
inlined). The paths are unchanged. Not included: the PNG copies (64 and 128 px — the SVG scales), the tilesheets,
the overview sheet. The pictures are table content (on cards, tokens and boards), not icons of the Nice2Dev
interface.

The three packs are table content for the tabletop of `@nice2dev/ui-games` (pictures on its cards, tokens and boards).

<!-- /set:kenney-board-game -->
