# Rychlost po 35.1 (3. 12. 2026)

Stejné měření jako v [pred.md](pred.md) (`bun scripts/speed-measure.ts`, produkční build, 3 běhy, medián v ms, ukazatel 150 ms na položce před klikem), tabulky `bun scripts/speed-measure.ts --table docs/rychlost/pred.json docs/rychlost/po.json`. Vlevo před, tučně po.

## Rozpočet

| | cíl | bez omezení | rychlé 4G |
|---|---|---|---|
| klik v menu → sekce se začne kreslit | 100 ms | **32–39** ✓ | **31–34** ✓ |
| klik v menu → obsah, první návštěva | 400 ms | **331–344** ✓, Poznámky 509, Plánovač viz níž | **331–401** (≈ ✓), Cold Calling 502 |
| klik v menu → obsah, návrat | 400 ms | **32–41** ✓ | **99–105** ✓ |
| otevření aplikace (studený start) | 1,5 s | **1,08 s** ✓ | 2,35 s ✗ |

„Běžné připojení“ rozpočtu je připojení bez omezení; rychlé 4G je pro představu, jak je na tom telefon.

### Otevření aplikace (ms do obsahu přehledu)

| | studený start | teplý start |
|---|---|---|
| bez omezení | 1333 → **1083** | 1026 → **1140** |
| rychlé 4G | 2702 → **2348** | 869 → **1117** |

### Klik v menu, bez omezení (ms: první změna / obsah)

| sekce | první návštěva: změna | první návštěva: obsah | návrat: změna | návrat: obsah |
|---|---|---|---|---|
| Přehled | 36 → **36** | 50 → **39** | 37 → **39** | 49 → **39** |
| Úkoly | 38 → **33** | 217 → **334** | 34 → **34** | 34 → **34** |
| Kalendář | 52 → **33** | 215 → **332** | 36 → **36** | 49 → **36** |
| Kontakty | 38 → **34** | 217 → **333** | 35 → **34** | 35 → **34** |
| Cold Calling | 53 → **34** | 215 → **344** | 45 → **41** | 45 → **41** |
| Pipeline | 49 → **33** | 49 → **332** | 36 → **34** | 36 → **34** |
| Plánovač | 36 → **33** | 447 → **1185** | 35 → **37** | 35 → **37** |
| Milníky | 34 → **33** | 49 → **331** | 33 → **34** | 33 → **34** |
| Poznámky | 40 → **33** | 233 → **509** | 35 → **33** | 388 → **33** |
| Finance | 48 → **32** | 230 → **332** | 35 → **34** | 35 → **34** |
| Správa firmy | 50 → **34** | 201 → **332** | 34 → **33** | 34 → **33** |
| Zprávy | 32 → **32** | 331 → **332** | 33 → **32** | 33 → **32** |

### Klik v menu, rychlé 4G (ms: první změna / obsah)

| sekce | první návštěva: změna | první návštěva: obsah | návrat: změna | návrat: obsah |
|---|---|---|---|---|
| Přehled | 100 → **32** | 116 → **104** | 103 → **33** | 117 → **102** |
| Úkoly | 200 → **33** | 386 → **401** | 101 → **33** | 101 → **99** |
| Kalendář | 237 → **31** | 484 → **399** | 104 → **33** | 105 → **100** |
| Kontakty | 203 → **32** | 400 → **398** | 99 → **33** | 99 → **99** |
| Cold Calling | 233 → **32** | 476 → **502** | 110 → **32** | 110 → **105** |
| Pipeline | 215 → **32** | 215 → **331** | 106 → **33** | 106 → **101** |
| Plánovač | 200 → **32** | 566 → **401** | 99 → **33** | 99 → **99** |
| Milníky | 200 → **33** | 200 → **400** | 98 → **32** | 98 → **99** |
| Poznámky | 200 → **34** | 349 → **399** | 33 → **33** | 33 → **99** |
| Finance | 225 → **31** | 398 → **332** | 99 → **33** | 99 → **99** |
| Správa firmy | 266 → **32** | 465 → **332** | 100 → **32** | 100 → **101** |
| Zprávy | 100 → **33** | 399 → **399** | 99 → **33** | 99 → **99** |

### Otevření detailu (ms do obsahu)

| | bez omezení | rychlé 4G |
|---|---|---|
| Detail obchodu | 237 → **42** | 292 → **40** |
| Detail úkolu | 28 → **26** | 29 → **27** |
| Poznámka | 344 → **218** | 483 → **321** |
| Widget | 17 → **17** | 16 → **16** |

### Velikost

- JavaScript rámu aplikace (layout, gzip): 861 → **576 kB** (−33 %).
- HTML /app: 744 → **554 kB** (texty administrace, webu, metrik a design systému do prohlížeče aplikace nejdou).

## Co se změnilo

1. **Kostra každé sekce** (`loading.tsx` ve všech sekcích menu, v Nastavení a v detailech kontaktu, milníku a faktury; `components/layout/route-skeleton.tsx`): skutečný nadpis a popis, stejná mřížka a výšky jako vlastní stav načítání sekce. Menu ji přednačte, jakmile je odkaz na obrazovce, takže klik kreslí novou sekci do 35 ms i na 4G (před 200–270 ms). Přehled se kvůli vlastní kostře přesunul do skupiny `(home)` (adresa /app se nemění).
2. **Předčítání dat** (`components/layout/prefetch/`): najetí, dotyk nebo Tab na položce menu spustí „warmer“ sekce, který zavolá tytéž dotazy TanStack Query se stejnými klíči, jakými sekce začíná (Přehled, Milníky, Poznámky i s kódem editoru, Kontakty, Cold Calling, Pipeline, Úkoly, Kalendář, Plánovač, Finance, Správa firmy, Zprávy). Najetí na kartu obchodu předčte jeho detail (kontakty, historii, schůzky, faktury, úkoly), najetí na poznámku poznámku a editor. Po startu v nečinnosti se předčtou stránka i data dvou sekcí, které člověk na tomhle zařízení otevírá nejčastěji.
3. **Cache**: `gcTime` 30 min (před 5 min), návrat na sekci ukáže uložená data hned a obnoví je tiše; `ScrollMemory` vrací při návratu přes menu i pozici stránky.
4. **Menší první balík**: editor poznámek (Yjs, ProseMirror) už nejede s rámem aplikace (přechod vzhledů a karty akcí Gradyho se ptají přes `notes/collab/live-hooks.ts`), vyhledávání ⌘K se načte v nečinnosti, pole historie obchodu v bublině Gradyho až s bublinou; texty administrace a webu nejdou do HTML aplikace. Editor poznámky, jehož kód už je načtený, se otevře bez kostry (`warmDynamic`).
5. **Souběh místo vodopádu**: `loadAccount` čte tarif souběžně s profilem a nastavením; přehled stahuje kód widgetů výchozí nástěnky souběžně s jejím rozvržením. (Souběžné čtení živé poznámky ze serveru a z IndexedDB bylo při měření zapnuté, ale kvůli nejistotě v e2e 68 se vrátilo; rozdíl jsou desítky ms u otevření poznámky.)
6. **Pozadí až po obsahu** (`useAfterContent`): Gradyho dok, synchronizace zpráv, online stav, sledování instalace a předčítání se připojí, až je stránka hydratovaná, po vykreslení a v nečinnosti (nejpozději 1,5 s).
7. **Stránka pod kostrou hydratuje zvlášť** (po rámu aplikace): `useIsFirstPaint` bere jako první vykreslení i to, co React právě hydratuje, jinak by přehled firmy a další stránky se `Stagger` hlásily nesoulad hydratace; analytika offline nic neposílá a počká na připojení. Dotazy, které spustí rám (pruh neúspěšné platby, zkušebka, horní lišta), odejdou hned, ale výsledek předají až po hydrataci stránky (`holdUntilContent` jako výchozí `persister` v `providers.tsx`, `lib/content-hydrated.ts`): jinak by se třeba Předplatné hydratovalo s řádkem předplatného, který server ještě neměl, a React by ho zahodil s chybou hydratace (e2e 50). Stránka bez hydratace 3 s po načtení dokumentu je pustí i tak.
8. **Optimistické zápisy**: hotovo, vrácení a smazání obchodního úkolu se ukážou hned ve všech seznamech a při chybě se vrátí (`crm-tasks/optimistic.ts`); odškrtnutí, přesun a smazání úkolů milníku, přesun obchodu a přesun úkolu v kalendáři už optimistické byly.

## Co zůstává pomalejší a proč

- **Obsah při první návštěvě nikdy pod ~330 ms**, když stránka nestihla přijít před klikem. Jakmile React ukáže kostru (Suspense), drží skutečný obsah nejméně 300 ms (`FALLBACK_THROTTLE_MS` v Reactu 19.1), aby neproblikl. Proto Pipeline a Milníky při první návštěvě 49 → 332 ms: dřív se kostra neukazovala vůbec a první změna přišla až s obsahem (na 4G za 200 ms). Při návratu a po delším najetí (stránka už je přednačtená) je obsah do 40 ms, resp. 100 ms na 4G. Plynulý přechod kostra → obsah je úkol pro 35.2.
- **Poznámky 509 ms**: po stránce se otevírá živé sezení poznámky (kopie v IndexedDB a poznámka ze serveru) s vlastní kostrou editoru.
- **Cold Calling na 4G 502 ms**: seznam závisí na tabulkách (dva dotazy za sebou) a graf statistik čeká na knihovnu grafů.
- **Plánovač**: úplně první otevření u účtu zakládá profil plánovače (jednou za život účtu, asi 1,8 s); další otevření 330–400 ms. Medián bez omezení v tabulce (1185) je z běhů, kdy se zakládal.
- **Studený start na 4G 2,3 s**: přes 1 MB JavaScriptu (rám aplikace 576 kB gzip a stránka) se na 9 Mbit/s stahuje přes sekundu a dotazy přehledu začnou až po hydrataci. Další krok: rozvržení přehledu z poslední návštěvy hned (localStorage) a menší rám (framer-motion, Supabase, zod).
- **Poznámka v tabulce detailů** měřila otevření nejnovější poznámky hned po načtení stránky; skript i test teď otevírají tu, která otevřená není.
