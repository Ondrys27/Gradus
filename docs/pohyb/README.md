# Pohyb (35.2)

Snímky a krátké záznamy toho, jak se Gradus hýbe, před a po 35.2. Pořídil je
`bun scripts/motion-shots.ts before|after` proti dev serveru (účet e2e, herní
režim, ukázková data), v 1440 × 900 (`pocitac`) a 390 × 844 (`telefon`).

| složka | co je v ní |
|---|---|
| `before/` | stav po 35.1 (jen počítač): kostry stránek, ale bez startu, skládání a počítání |
| `after/` | stav po 35.2 |

Každá scéna má záznam `.webm` a několik snímků v pevných časech, aby šly
porovnat (čísla v názvu = ms od začátku scény):

- `start-*` — otevření `/app` ve studeném startu (po: deska se symbolem, schody, přelet do menu, kruh),
- `prechod-*` — klik v menu (počítač Pipeline → Finance, telefon Úkoly → Kontakty),
- `prehled-*` — příchod na Přehled (widgety po řadách),
- `cisla-*` — Finance → Přehled (dlaždice počítají, graf roste).

Záznamy jsou z Playwrightu (25 fps), takže jemnější kroky (120 ms) v nich splývají;
směr a tempo jsou vidět. Telefon je jen v `after/`: snímky „před“ na telefonu
vznikly až nad rozpracovaným kódem, takže do dokumentace nepatří.

Dvě věci na snímcích startu jsou dílem nahrávání, ne aplikace: proti dev serveru
přijde JavaScript stránky pozdě, takže symbol po naskočení schodů chvíli stojí,
než odletí (v produkci letí hned po hydrataci, nejpozději po 420 ms); a každý
snímek obrazovky kreslení na chvíli zastaví, takže kruh startu naměří málo
snímků a v posledním záběru je i nabídka Střídmého pohybu pro slabé zařízení
(`typicalFps` bere medián rozestupu snímků, pár zádrhelů z ruky nerozhoduje,
ale pět snímků za sebou během 400 ms už ano).

## Výkon na telefonu střední třídy

`bun scripts/motion-measure.ts --cpu 4` (Chromium, CPU zpomalené 4×, 390 × 844)
počítá snímky za sekundu z `requestAnimationFrame` a dlouhé úlohy nad 50 ms
(`PerformanceObserver` `longtask`) během každé scény. Výsledek po 35.2 proti
produkčnímu buildu (`SHOT_BASE_URL`) i proti dev serveru je ve
[vykon.md](vykon.md); dev server kompiluje a posílá nezmenšený kód, takže jeho
čísla jsou jen horní odhad.

## Rozpočet rychlosti

Animace nesmí prodloužit čas do zobrazení obsahu: `bun run e2e:rychlost`
(tests/e2e/91-speed.spec.ts) běží dál a jeho výsledek po 35.2 je zapsaný ve
[vykon.md](vykon.md).
