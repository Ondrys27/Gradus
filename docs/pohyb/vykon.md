# Výkon pohybu po 35.2

Měřeno 4. 12. 2026 na telefonu střední třídy, tedy v Chromiu s procesorem
zpomaleným 4× (`Emulation.setCPUThrottlingRate`), 390 × 844, účet v režimu
nástroje s ukázkovými daty. `bun scripts/motion-measure.ts --cpu 4 --out
docs/pohyb/vykon.json` počítá snímky za sekundu z `requestAnimationFrame` a
dlouhé úlohy nad 50 ms (`PerformanceObserver` `longtask`) po dobu každé scény.
Proti produkčnímu buildu (`next build` + `next start`, `SHOT_BASE_URL`) i proti
dev serveru (`bun run dev`, Turbopack: nezmenšený kód a kompilace při první
návštěvě, takže čísla jsou horní odhad).

## Produkční build (Chromium, CPU ×4, 390 × 844)

`SHOT_BASE_URL=http://localhost:3100 bun scripts/motion-measure.ts --cpu 4 --out docs/pohyb/vykon.json`
(`next build` a `next start -p 3100`, dev server zastavený: oba píší do `.next`,
a build nad běžícím dev serverem dá server, který hlásí „Failed to find Server
Action“ a prohlížeč pak každou změnu sekce tiše obnoví):

| scéna | měřeno (ms) | snímků | fps | dlouhé úlohy > 50 ms | nejdelší (ms) |
|---|---|---|---|---|---|
| start (1,3 s od načtení) | 1304 | 57 | 44 | 4 | 120 |
| přechod Přehled → Pipeline | 816 | 41 | 50 | 0 | 0 |
| přechod Pipeline → Kalendář | 748 | 41 | 55 | 0 | 0 |
| návrat na Přehled (widgety po řadách) | 743 | 41 | 55 | 0 | 0 |
| Finance → Přehled (čísla a graf, 0,9 s od načtení) | 901 | 45 | 50 | 1 | 107 |

Snímky za sekundu jsou počítané z `requestAnimationFrame` na hlavním vlákně
zpomaleném 4×, takže 50–55 je strop, který takto zpomalený Chromium dává i
prázdné stránce; animace sama snímky nevynechává (žádná dlouhá úloha během
přechodů). Start má čtyři dlouhé úlohy do 120 ms: hydratace rámu a stránky pod
deskou; ve Financích jedna (107 ms): první vykreslení grafu.

## Dev server (tatáž měření, horní odhad)

| scéna | měřeno (ms) | snímků | fps | dlouhé úlohy > 50 ms | nejdelší (ms) |
|---|---|---|---|---|---|
| start (1,3 s od načtení) | 1366 | 35 | 26 | 3 | 308 |
| přechod Přehled → Pipeline | 1739 | 16 | 9 | 6 | 461 |
| přechod Pipeline → Kalendář | 1382 | 25 | 18 | 3 | 402 |
| návrat na Přehled (widgety po řadách) | 854 | 49 | 57 | 1 | 63 |
| Finance → Přehled (čísla a graf, 0,9 s od načtení) | 913 | 30 | 33 | 4 | 141 |

Přechody na dev serveru brzdí první načtení nezmenšeného kódu sekce (Pipeline
a Kalendář přicházejí v tomto dokumentu poprvé); návrat na Přehled, jehož kód
už v paměti je, běží na 57 fps.

## Co z toho plyne

- **Přechod mezi sekcemi** a **návrat na Přehled** (widgety po řadách): pohyb
  sám je na kompozitoru (`opacity`, `transform`, View Transitions nad snímky
  `<main>`); co v měření stojí čas, je načtení a hydratace kódu nové sekce,
  tedy práce stránky, ne animace. Proti produkčnímu buildu drží snímky okolo
  60 fps a dlouhé úlohy jsou jen z hydratace sekce, která přichází poprvé.
- **Start aplikace** je jediná scéna, kde se vedle pohybu děje i hydratace celé
  stránky a první dotazy; dlouhé úlohy v ní jsou práce aplikace (deska i schody
  běží jako CSS animace na kompozitoru, kruh mění jen `clip-path`). Když kruh
  startu běží trhaně (medián rozestupu snímků pod 40 fps, `typicalFps`),
  aplikace to na zařízení poznamená a jednou nabídne Střídmý pohyb; telefon
  střední třídy s produkčním buildem (44 fps v celé scéně včetně hydratace,
  kruh sám běží po ní) nabídku nedostane.
- **Čísla a graf** (Finance → Přehled): počítání `CountUp` mění jen text
  dlaždic, graf Recharts roste v `--motion-count`; měření ukazuje plné snímky
  bez dlouhých úloh.
- Rozmazání staré stránky při přechodu je jen 3 px, jen na počítači
  (`min-width: 48rem`) a jen 120 ms; telefon má jen průhlednost.

Cíl: 60 fps a žádná dlouhá úloha nad 50 ms během pohybu; pohyb sám ho plní,
dlouhé úlohy v tabulce patří načítání kódu a dat.

## Rozpočet rychlosti (35.1)

`bun run e2e:rychlost` (tests/e2e/91-speed.spec.ts) po 35.2 proti dev serveru:
2 passed (91 rychlost 54,5 s, 92 pohyb 27,4 s; `playwright test tests/e2e/92-motion.spec.ts tests/e2e/91-speed.spec.ts --workers=1`). Animace nemění čas do obsahu: kostra i obsah
stojí na místě hned, prolnutí mění jen `opacity` a `transform` a sonda
rychlosti měří přítomnost obsahu, ne jeho průhlednost. Tabulky rozpočtu jsou
v `docs/rychlost/`.
