# Aplikace na telefonu (31.2)

Váša testoval na telefonu (390–430 px, česky) a poslal tři snímky: uříznuté
„Nic nečeká“ ve widgetu Čeká na tebe, titulky „SPLNĚNÉ ÚKOL…“ a „ÚKOLY PO TER…“,
Rychlé akce jako „Nový…“ ×4 a přepínač Den / Týden / Měsíc přes název měsíce
v kalendáři. Tohle je záznam toho, co se našlo při průchodu celé aplikace
na 360, 390 a 430 px v češtině i angličtině, co se opravilo a jak se to hlídá dál.

Snímky: `pred/` je stav před opravou, `po/` po ní (390 px, Pixel 7, 2×).

## Jak se to hlídá

`bun run e2e:mobil` (`tests/e2e/79-mobile-layout.spec.ts`, kontrola
v `tests/e2e/support/mobile-audit.ts`) projde na telefonu každou sekci,
nástěnku s každým widgetem v každé velikosti (přes několik záložek, limit je
40 widgetů na tabuli), galerii widgetů, dialogy (nový milník, kontakt, obchod,
úkol, událost, generování kontaktů, detail obchodu), panel Gradyho, panel Více,
nastavení, administraci (včetně přihlášení a zavedení druhého faktoru) a veřejný
web. Běží s ostatními e2e testy (`bun run e2e`).

Na každé obrazovce se v prohlížeči zkontroluje:

| Kontrola | Co znamená |
|---|---|
| `overflow` | stránka je širší než telefon (vodorovný posun, nebo se na skutečném telefonu celá oddálí) |
| `cut` | prvek s textem má `scrollWidth > clientWidth` (výpustka, oříznutí), nebo `line-clamp` na méně řádků, než text potřebuje |
| `overlap` | dva klikací prvky se překrývají o víc než 4 px |
| `covered` | střed klikacího prvku na obrazovce trefí jiný prvek (něco ho zakrývá) |
| `small` | klikací prvek je menší než 44 × 44 px (započítá se popisek zaškrtávátka a `::before` / `::after`, kterým se plocha zvětšuje, třeba `after:-inset-3`) |
| `underBar` | na konci stránky je text nebo ovládání pod spodní lištou nebo pod Gradym |

Co je záměr, nese `data-mobile-ok="cut" | "size" | "overlap" | "all"` na prvku
nebo nadřazeném prvku, vždy s komentářem proč (seznam níže). Texty jen pro
čtečku (`sr-only`), `aria-hidden`, `inert` a `nextjs-portal` se nepočítají.
Vrstvy se respektují: panel přes spodní lištu (poznámka, dialog, spodní panel)
není nález; nález je obsah stránky, který pod lištou končí.

Spuštění jen téhle kontroly, se snímky každé obrazovky a výpisem nálezů:

```
bun run e2e:mobil
MOBILE_SHOTS=/tmp/mobil bun run e2e:mobil
MOBILE_REPORT=/tmp/mobil.jsonl bun run e2e:mobil
```

## Co se opravilo

### Hlášené Vášou

| Kde | Co bylo | Oprava | Snímek |
|---|---|---|---|
| Přehled · widget S a M | titulek se zkracoval („SPLNĚNÉ ÚKOL…“), obsah uříznutý spodní hranou (pevná výška řádku mřížky) | titulek se láme na dva řádky, a užší než 200 px ukáže krátký název z registru (`shortName`, ≤ 14 znaků, CS i EN, hlídá `catalog.test.ts`); na úzké mřížce roste řádek s obsahem (`minmax(150px, auto)`), čtyřsloupcová mřížka drží pevné řádky | `pred/prehled-390.png` → `po/prehled-390.png` |
| Přehled · Rychlé akce | čtyři tlačítka vedle sebe, „Nový…“ | na telefonu 2 × 2 s ikonou nad textem na dva řádky, od 448 px obsahu čtyři v řadě; velikost S jen ikony s popiskem pod | `pred/prehled-dole-390.png` → `po/prehled-dole-390.png` |
| Kalendář · lišta | přepínač Den / Týden / Měsíc překrýval název měsíce | na úzké šířce dvě řady: šipky + Dnes + měsíc, pod tím přepínač přes celou šířku; od `md` jedna řada | `pred/kalendar-390.png` → `po/kalendar-390.png` |

### Nalezené průchodem

| Kde | Nález | Oprava | Snímek |
|---|---|---|---|
| Horní lišta (game režim) | `overflow`: řada logo · Beta · hledání · série · úroveň · ? · zvonek · účet měla 406 px, stránka se na telefonu oddálila (a spodní lišta se tím roztáhla) | na telefonu jen pilulka úrovně (série je v okně úrovně), užší mezery, štítek Beta až od 400 px | `pred/prehled-390.png` → `po/prehled-390.png` |
| Spodní lišta (EN) | `cut`: „Milestones“, „Dashboard“ ve slotu 47 px | popisky pod 440 px 9 px s těsnějším prokladem | – |
| Finance · záložky | `overflow`: pět záložek (Automatické platby) roztáhlo stránku na 476 px | řada se posouvá do strany bez posuvníku, záložky se nezmenšují | `pred/finance-zalozky-390.png` → `po/finance-zalozky-390.png` |
| Milník · detail | `cut`: „ROZPRACOVÁNO“ ve třetinové dlaždici | na telefonu dlaždice pod sebou (název vlevo, číslo vpravo), od `sm` tři vedle sebe | `pred/milnik-390.png` → `po/milnik-390.png` |
| Grady · hlavička panelu | `cut`: podtitulek „Tvůj průvodce podnikáním“ uříznutý | láme se na dva řádky | `pred/grady-panel-390.png` → `po/grady-panel-390.png` |
| Nastavení → Vzhled → Menu | `cut`: „Plánovač schůzek“ | název sekce se láme | `pred/nastaveni-menu-390.png` → `po/nastaveni-menu-390.png` |
| Kontakt · detail | `cut`: dlouhý název firmy v nadpisu | nadpis na dva řádky | `pred/kontakt-390.png` → `po/kontakt-390.png` |
| Přehled · záložky tabulí, galerie widgetů · kategorie | `small`: 40 / 36 px | 44 px na dotyku, původní výška s myší (`mouse:`) | – |
| Widgety · řádky seznamů (`kit.tsx`) | `small`: odkaz 36 px | 44 px na dotyku | – |
| Poznámky · šipka u „Nová poznámka“ | `small`: 40 px široká | 44 px | – |
| Poznámka · hlavička | zpět, sdílení, přesun, verze, připnout a smazat se na telefonu nevešly vedle sebe | verze, připnutí a smazání jsou na telefonu v nabídce „⋯“, od `md` zůstávají tlačítka | – |
| Pipeline / Úkoly · štítky filtrů | `small`: 40 px | 44 px | `pred/ukoly-390.png` → `po/ukoly-390.png` |
| Detail obchodu | `small`: název 38 px, fáze v hlavičce 36 px | 44 px na dotyku | – |
| Nový úkol · „Přidat popis“ | `small`: 20 px | 44 px na dotyku | – |
| Záznam · „Zobrazit v Úkolech“ | `small`: 16 px | 44 px na dotyku | – |
| Cold Calling · telefon | `small`: 42 px široký | min. 44 px | – |
| Milníky · Seznam / Mapa, Správa firmy · přepínač | `small`: 40 px | 44 px | – |
| Plánovač, Nastavení → Kalendář · `<summary>` | `small`: 20 px | 44 px řádek | – |
| Administrace · období, filtry, legendy grafů, záložky, řazení tabulek, záložky tabulí, jméno uživatele | `small`: 36–40 px | 44 px na dotyku | – |
| Administrace · dlaždice metrik | `cut`: „Konverze registrace → platba“ | název na dva řádky; podíl „100 %“ bez pevné šířky | – |
| Web · přepínač jazyka, „Zapomenuté heslo?“ | `small`: 43 px / 20 px | 44 px | – |
| Úkoly, Plánovač → Rezervace · přepínač Vše / Otevřené… (EN „All“) | `small`: 41 px široký | `min-w-11` | – |
| Finance → Přehled · Příjmy / Výdaje / Bilance | `cut`: „Expenses“, „Balance“ ve třetinové dlaždici na 360 px | na telefonu řádky pod sebou, od `sm` tři dlaždice | – |
| Nastavení → Vzhled → Vlastní · souhrn sekce Tvar | `cut`: „16 px · Comfortable · Soft glow“ | láme se na dva řádky | – |
| Výběr (`SelectValue`) · Nastavení → Práce | `cut`: „The caller picks (others only with the right)“ | hodnota na dva řádky, pole roste | – |
| Widget Tento týden · „Založit plán měsíce“ | `small`: odkaz 20 px | 44 px na dotyku | – |
| Administrace → Náklady · názvy dlaždic | `cut`: „Požadavky Google Places“, „Náklad na aktivního uživatele“ | název na dva řádky | – |
| Administrace → Chyby · odkaz skupiny | `cut` + `small`: zpráva chyby na jednom řádku 20 px | dva řádky, zalomení i uvnitř dlouhého slova, 44 px na dotyku | – |
| Cold Calling · Spustit / Pozastavit | `cut`: „Pozastavit“ s ikonou se na 360 px do poloviny řádku nevešlo | vedle sebe jen když se obě tlačítka vejdou (`auto-fit`), jinak pod sebou | – |
| Kalendář · týden (seznam) | `cut`: název úkolu „Zavolat ohledně nabídky“ uříznutý na jednom řádku | dva řádky | – |
| Administrace → Chyby · odkaz skupiny (podruhé) | `cut`: buňka tabulky má `whitespace-nowrap`, takže se zpráva přes `line-clamp` nelámala | `whitespace-normal` na odkazu | – |
| Administrace → Retence · tepelná mapa | `overflow`: stránka 648 px. Text pro čtečku v každé buňce (`sr-only`, absolutně umístěný) se kotvil ke stránce, ne k posuvníku, a 24 sloupců ho vytáhlo za okraj; Chrome pak celou stránku oddálil | posuvník `relative`, text se ořezává s tabulkou; kontrola `overflow` od teď takový text pojmenuje („anchored outside its scroller“) | – |

### Záměrné výjimky (`data-mobile-ok`)

| Kde | Proč |
|---|---|
| titulek widgetu (`widget-frame.tsx`) | `size`: prstem se widget otevře klepnutím kamkoli na kartu; titulek je cesta pro klávesnici a čtečku |
| rohová tlačítka widgetu v úpravách (odebrat, nastavení, velikost) | `overlap`: sedí na kartě schválně |
| popelnice v řádku poznámky | `overlap`: řádek má pro ni vyhrazený pravý okraj (`pr-13`) |
| oko v poli hesla | `overlap`: sedí uvnitř pole |
| položka v časové mřížce kalendáře | `size`: výška je délka události, patnáctiminutová má 42 px |
| zpráva chyby v Administrace → Chyby | `cut`: dva řádky dlouhé zprávy schválně, celá je v detailu skupiny |
| položka v buňce měsíce a v seznamu týdne | `cut`: jeden řádek v buňce dne (v seznamu dva); delší název je zkrácený schválně, celý je na klepnutí |

## Grady a spodní lišta

Obsah stránky má zdola `12 + 64 + 32 px + safe-area` (`app-shell.tsx`), spodní
lišta i Grady jsou 64 px vysoké 12 px nad okrajem a Grady se houpe o 6 px
nahoru: poslední řádek každé stránky končí nejmíň 26 px nad nimi. Hlídá to
kontrola `underBar` na konci každé obrazovky (stránku odroluje na konec znovu,
dokud roste, aby pozdě načtený seznam nebo tabule nevyšly jako nález). Panely s vlastním posunem
(poznámka, zprávy, panel Gradyho) jsou vrstva nad lištou a mají vlastní odsazení.

## Lidé vedle sebe (33.2)

Tváře víc lidí (karta obchodu, hlavička obchodu, sdílená poznámka, skupina
pracovníků) kreslí jedna komponenta `AvatarGroup` (`src/components/ui/avatar-group.tsx`):
překryv o čtvrtinu s okrajem v barvě podkladu, první člověk nahoře, nejvýš
3–4 a „+N“, seznam všech po klepnutí (prstenec 44 px přes `after:-inset-3`).
Průchod telefonem má od té doby na obchodu tři lidi a tři kontakty, takže
karta i hlavička obchodu kreslí skupiny a kontrola je hlídá jako každý jiný
klikací prvek. Snímky v `docs/avatary/before` a `after` (`bun scripts/avatar-shots.ts`).

## Co se neřešilo

- Na dev serveru v dlouhém běhu se veřejné stránky někdy vykreslí s chybou
  hydratace (server pošle obsah stránky bez obalu `<main>`), v češtině i
  angličtině, pokaždé jinde; samostatně test projde. Je to známá nestabilita
  dev serveru (stejně `home.spec`), ne rozvržení.

- Němčina není zapnutá (jen CS a EN), takže průchod běží v češtině a angličtině.
- Spodní lišta má na telefonu 5 připnutých sekcí + Více; na 360 px je slot 42 px
  a popisek 9 px je mez. Další jazyk s delšími slovy by chtěl 4 + Více.
