# Rychlost před 35.1 (3. 12. 2026)

Měřeno `bun scripts/speed-measure.ts` proti produkčnímu buildu (`next start`, commit 76de68c) na MacBooku, databáze je ta jedna vzdálená (Supabase). Účet e2e-speed-…@gradus.local s pár kontakty, obchodem, úkoly, schůzkou, milníkem a dvěma poznámkami; počítač 1440 × 900. Každé číslo je medián tří běhů v ms.

- **Bez omezení** = připojení stroje (Wi-Fi), **rychlé 4G** = Chrome „Fast 4G“: +60 ms na každou cestu, 9 Mbit/s dolů, 1,5 Mbit/s nahoru.
- **Klik v menu**: z přehledu postupně všemi sekcemi v pořadí menu a zpět; ukazatel stojí na položce 150 ms před klikem (jako člověk). **První změna** = nová sekce je na obrazovce (její kostra nebo obsah), **obsah** = cíl sekce je vidět a v okně nezůstala žádná kostra (`data-slot="skeleton"`). **Návrat** = druhé kolo téže cesty.
- **Otevření aplikace**: nové okno s přihlášením, od začátku načítání do obsahu přehledu (widgety bez kostry); studený start = prázdná cache prohlížeče, teplý = obnovení stránky.
- Přepočet na jiné časy: čísla jsou z jednoho stroje, srovnávat jde jen před a po.

### Otevření aplikace (ms do obsahu přehledu)

| | studený start | teplý start |
|---|---|---|
| bez omezení | 1333 | 1026 |
| rychlé 4G | 2702 | 869 |

### Klik v menu, bez omezení (ms: první změna / obsah)

| sekce | první návštěva: změna | první návštěva: obsah | návrat: změna | návrat: obsah |
|---|---|---|---|---|
| Přehled | 36 | 50 | 37 | 49 |
| Úkoly | 38 | 217 | 34 | 34 |
| Kalendář | 52 | 215 | 36 | 49 |
| Kontakty | 38 | 217 | 35 | 35 |
| Cold Calling | 53 | 215 | 45 | 45 |
| Pipeline | 49 | 49 | 36 | 36 |
| Plánovač | 36 | 447 | 35 | 35 |
| Milníky | 34 | 49 | 33 | 33 |
| Poznámky | 40 | 233 | 35 | 388 |
| Finance | 48 | 230 | 35 | 35 |
| Správa firmy | 50 | 201 | 34 | 34 |
| Zprávy | 32 | 331 | 33 | 33 |

### Klik v menu, rychlé 4G (ms: první změna / obsah)

| sekce | první návštěva: změna | první návštěva: obsah | návrat: změna | návrat: obsah |
|---|---|---|---|---|
| Přehled | 100 | 116 | 103 | 117 |
| Úkoly | 200 | 386 | 101 | 101 |
| Kalendář | 237 | 484 | 104 | 105 |
| Kontakty | 203 | 400 | 99 | 99 |
| Cold Calling | 233 | 476 | 110 | 110 |
| Pipeline | 215 | 215 | 106 | 106 |
| Plánovač | 200 | 566 | 99 | 99 |
| Milníky | 200 | 200 | 98 | 98 |
| Poznámky | 200 | 349 | 33 | 33 |
| Finance | 225 | 398 | 99 | 99 |
| Správa firmy | 266 | 465 | 100 | 100 |
| Zprávy | 100 | 399 | 99 | 99 |

### Otevření detailu (ms do obsahu)

| | bez omezení | rychlé 4G |
|---|---|---|
| Detail obchodu | 237 | 292 |
| Detail úkolu | 28 | 29 |
| Poznámka | 344 | 483 |
| Widget | 17 | 16 |

### Velikost

- JavaScript rámu aplikace (layout, gzip): **861 kB**; celkem přenesený JS na /app do 4 s po načtení 1 174 kB v 89 souborech.
- HTML /app: **744 kB** (nezkomprimované), z toho asi 632 kB jsou všechny překlady včetně administrace a webu.

## Nejpomalejší místa a proč

1. **Otevření aplikace 1,3 s, na 4G 2,7 s.** Velký balík JS v rámu aplikace: editor poznámek (Yjs, ProseMirror, asi 165 kB gzip) se do rámu dostal přes přechod vzhledů (`AppearanceSync` → `notes/collab/registry`) a přes karty akcí Gradyho; vyhledávání ⌘K s knihovnou telefonů; pole historie obchodu v bublině Gradyho. HTML nese všechny texty včetně administrace a webu. Dotazy do databáze začínají až po hydrataci (na 4G v 1,5 s) a přehled jde vodopádem: rozvržení → kód widgetů → dotazy widgetů. Spolu s obsahem se hned připojuje Gradyho dok, synchronizace zpráv a online stav (asi 15 dotazů navíc). Na serveru `loadAccount` čte tarif až po prvních dotazech (`current_plan` za sebou).
2. **Klik v menu na 4G čeká 200–270 ms s prázdnou změnou.** Žádná sekce nemá `loading.tsx`, takže navigace čeká na server; přednačtení při najetí (150 ms) to nestihne.
3. **Data sekcí se nepředčítají.** Přednačítá se jen stránka (kód a RSC), dotazy TanStack Query začnou až po kliknutí: Úkoly, Kontakty, Cold Calling, Finance, Správa firmy, Zprávy 200–330 ms bez omezení, 400–480 ms na 4G.
4. **Plánovač při první návštěvě 450–570 ms.** Vodopád profil → typy schůzek (u nového účtu ještě založení profilu).
5. **Poznámky: návrat 388 ms, otevření poznámky 344 / 483 ms.** Editor se načítá až po kliknutí a jeho živé sezení čte nejdřív kopii v prohlížeči (IndexedDB) a teprve potom poznámku ze serveru (vodopád).
6. **Detail obchodu 237 / 292 ms.** Kontakty, historie, schůzky, úkoly a faktury obchodu se čtou až po otevření.
7. **Cold Calling**: vodopád tabulky → seznam kontaktů, graf statistik (Recharts) se načítá až s ním.
8. **Zbytečné opakované načítání**: `gcTime` 5 min, návrat do sekce po delší době začínal od nuly; návrat přes menu nevracel pozici stránky.
9. **Chybějící index**: na čase se nepodepsal. Jednotlivé dotazy trvají z prohlížeče 150–250 ms a skoro celé je to cesta po síti, ne databáze; zrychlení je v souběhu a předčítání, ne v indexech.
