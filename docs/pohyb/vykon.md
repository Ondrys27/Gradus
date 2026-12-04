# Výkon pohybu po 35.2

Měřeno 3. 12. 2026 proti dev serveru (`bun run dev`, Turbopack): dev server
posílá nezmenšený kód a kompiluje na první návštěvu, takže čísla jsou horší
než v produkci. Produkční build se měří stejně, jen s `SHOT_BASE_URL` na
`next start`.

## Telefon střední třídy (Chromium, CPU ×4, 390 × 844)

`bun scripts/motion-measure.ts --cpu 4 --out docs/pohyb/vykon.json`

<!-- vykon-tabulka -->

Cíl: 60 fps a žádná dlouhá úloha nad 50 ms během pohybu. Start aplikace je
jediná scéna, kde se vedle pohybu děje i hydratace stránky a první dotazy;
dlouhé úlohy v ní jsou práce aplikace, ne animace (deska i schody běží na
kompozitoru, kruh mění jen `clip-path`).

## Rozpočet rychlosti (35.1)

`bun run e2e:rychlost` proti dev serveru po 35.2: prochází (viz
`/tmp/e2e-91.log` při běhu; v repozitáři tabulky `docs/rychlost/`). Animace
nemění čas do obsahu: kostra i obsah stojí na místě hned, prolnutí mění jen
`opacity` a `transform`, a sonda rychlosti měří přítomnost obsahu, ne jeho
průhlednost.
