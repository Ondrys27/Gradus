# Pohyb a svižnost: aplikace, která se skládá před očima — kolo 25

Instrukce pro Claude Code. Proveď kroky 1 až 3 přesně a doslova. Obsah k vložení je vždy mezi řádky `=== ZAČÁTEK` a `=== KONEC`. Prompty samotné neprováděj — provedou se příkazem `/pokracuj` (nebo nočním během `scripts/noc.sh`).

---

## Krok 1 — Do `docs/plan.md` přidej tohle PŘED sekci `## Odloženo` (když tam není, na konec)

=== ZAČÁTEK

---

# FÁZE 35 — Pohyb a svižnost

*Předloha: krátké video přehledové aplikace z Instagramu, které se majiteli líbí. Co v něm je (popis po snímcích, video samotné v repozitáři není):*

*1. START: tmavá obrazovka s malým logem uprostřed, které se lehce pohne; logo odletí do levého horního rohu, kde bude v menu, a z toho rohu se kruhem rozevře světlá plocha aplikace (kruhové odhalení přes celou obrazovku, asi 0,6 s).*
*2. SKLÁDÁNÍ STRÁNKY: během rozevírání už stojí kostra — menu vlevo a prázdné karty na svých místech. Karty se pak plní postupně, s rozestupem desítek milisekund, zhruba zleva shora doprava dolů: nadpis se „dopisuje" po slovech, avatary naskakují jeden po druhém, seznamy po řádcích.*
*3. ČÍSLA SE ROZTOČÍ: každé číslo začíná na nulách (00,0h, 00 00) a doběhne na hodnotu po číslicích jako počítadlo (10,4h, 49 83); sloupce grafů vyrostou zdola, pruhy postupu se natáhnou zleva.*
*4. PŘECHOD MEZI STRÁNKAMI: stará stránka na okamžik zprůhlední a rozmaže se, na jejím místě se hned objeví kostra nové stránky (bez bílého probliknutí) a ta se zase postupně naplní; položka v menu se přepne okamžitě při kliknutí. Celé do 0,5–0,7 s.*
*5. DOJEM: nic nečeká na nic. Reakce na klik je okamžitá, pohyb je krátký, s jemným dojezdem, a nikdy nebrání dalšímu kliknutí.*

*Pozor na rozdíl mezi videem a skutečnou aplikací: ukázka nenačítá žádná data. Gradus ano. Svižnost proto stojí na dvou nohou — data připravená dřív, než je uživatel potřebuje (35.1), a pohyb, který čekání zakryje a dá mu smysl (35.2). Samotné animace na pomalé aplikaci by ji jen zpomalily.*

## Prompt 35.1 — Rychlost: aby bylo co animovat · **Opus 5.5**

```
Cíl: po kliknutí na položku menu se nová sekce začne vykreslovat
do 100 ms a obsah je vidět do 400 ms na běžném připojení;
první otevření aplikace do 1,5 s. Bez toho budou animace
z 35.2 jen zdržovat.

1. ZMĚŘ. Playwright proti produkčnímu buildu, s omezením sítě
   (rychlé 4G) i bez: čas od kliknutí v menu do první změny
   na obrazovce a do zobrazení obsahu pro každou sekci; čas
   otevření aplikace (studený a teplý start); otevření detailu
   obchodu, úkolu, poznámky, widgetu. Tabulka do
   docs/rychlost/pred.md a seznam nejpomalejších míst s příčinou
   (vodopád dotazů, velký balík JS, blokující serverová komponenta,
   chybějící index, zbytečné opakované načítání, těžké komponenty
   načítané předem).
2. OPRAV příčiny, v tomhle pořadí podle přínosu:
   - každá sekce má loading.tsx s kostrou ve tvaru své stránky
     (stejná mřížka, stejné výšky jako skutečný obsah — žádný
     posun rozvržení po načtení), takže navigace nikdy nečeká
     na server s prázdnou obrazovkou,
   - předčítání: data sekcí z menu při najetí myší / dotyku
     (už je pro trasy — ověř, že se předčítají i data dotazů
     TanStack Query, ne jen kód), nejčastější dvě sekce
     uživatele rovnou po startu v nečinnosti; detail při najetí
     na řádek,
   - cache dotazů: rozumné staleTime, zobrazit uložená data
     hned a tiše obnovit; návrat na sekci je okamžitý včetně
     pozice scrollu,
   - souběžné dotazy místo vodopádu, sloučení drobných dotazů
     přehledu do jednoho, indexy podle pomalých dotazů,
   - optimistické zápisy všude, kde ještě nejsou (odškrtnutí,
     přesun, přidání) s vrácením při chybě,
   - menší první balík: těžké části (editor poznámek, mapy,
     grafy, PDF, emoji, kalendářové pohledy) líně; obrázky
     next/image se správnými rozměry; fonty bez probliknutí,
   - Grady, oznámení, online stav a další pozadí se připojují
     až po vykreslení obsahu.
3. ROZPOČET. Zapiš cílové časy do CLAUDE.md a přidej test
   bun run e2e:rychlost, který je hlídá (s rezervou, ať není
   vratký) — poběží s ostatními.
4. Změř znovu, docs/rychlost/po.md, tabulka před/po v souhrnu.
   Nic se nesmí rozbít: lint, test, build, e2e.
```

---

## Prompt 35.2 — Pohyb podle předlohy · **Fable 5.1**

```
Dej Gradusu pohyb popsaný nad touto fází (start s logem a
kruhovým odhalením, skládání stránky z kostry, roztočená čísla,
přechod stránek přes rozmazání do kostry). Ne kopii cizí
aplikace — stejný pocit rychlosti a živosti ve vzhledu a tónu
Gradusu, s jeho logem, barvami a vzhledy (včetně vlastních
vzhledů uživatelů). Skill frontend-design. Stavíš na 35.1:
kostry stránek už existují.

1. JAZYK POHYBU. Jeden soubor s tokeny (src/lib/motion.ts):
   délky (rychlá 120 ms, běžná 220 ms, vstup stránky do 500 ms
   celkem), křivky (jedna pro vstup s jemným dojezdem, jedna pro
   odchod, pružina pro tažení), rozestup skládání (30–50 ms na
   prvek, nejvýš 8 prvků s rozestupem — zbytek naráz), a pravidla:
   animuje se jen opacity a transform (kvůli plynulosti),
   pohyb nikdy neblokuje klik (další navigace probíhající
   animaci přeruší), nic netrvá déle než 600 ms kromě startu
   aplikace, opakovaný pohyb je kratší než první. Všechny
   stávající animace převeď na tyto tokeny a zapiš pravidla
   do CLAUDE.md (sekce Rozhraní → Pohyb).
2. START APLIKACE. Při otevření /app (studený start a po
   přihlášení, ne při každé navigaci a ne při obnovení v rámci
   téže relace do 30 minut): plocha v barvě pozadí vzhledu,
   uprostřed symbol loga, krátký pohyb symbolu (jeho tři stupně
   naskočí zdola nahoru), pak symbol plynule přeletí na své
   místo v menu a z toho místa se kruhem odhalí aplikace
   (clip-path circle), pod kterým už stojí kostra a začíná se
   plnit. Celé nejvýš 1,1 s a jen tak dlouho, jak je potřeba:
   když jsou data připravená dřív, start se zkrátí, nikdy
   uměle nečeká. Sbalené menu, telefon (logo letí do horní
   lišty) i administrace mají vlastní cíl letu.
3. SKLÁDÁNÍ STRÁNKY. Sdílené komponenty <Reveal> a <Stagger>:
   obsah nahrazuje kostru prolnutím na místě s posunem o pár
   pixelů, po skupinách v pořadí čtení; nadpis stránky po
   slovech (jen hlavní nadpis, do 300 ms), seznamy po řádcích
   (prvních 8), avatary ve skupině jeden po druhém, widgety
   přehledu po řadách. Nasazení ve všech sekcích aplikace
   i administrace — projdi je jednu po druhé.
4. ČÍSLA A GRAFY. Komponenta <CountUp>: číslo doběhne z nuly
   (nebo z předchozí hodnoty při změně dat) po číslicích jako
   počítadlo, do 600 ms, tabulární číslice, správné formátování
   měny a jazyka po celou dobu, čtečky obrazovky dostanou
   rovnou cílovou hodnotu. Použij na všechna hlavní čísla:
   widgety, dlaždice, finance, odměny, úroveň a XP, administrace.
   Sloupce grafů rostou zdola, čáry se dokreslí, prstence a
   pruhy postupu se naplní — jednou při prvním zobrazení
   (když jsou vidět na obrazovce), ne při každém překreslení.
5. PŘECHOD MEZI SEKCEMI. Klik v menu: položka se přepne hned
   (už je), stará stránka během 120 ms zprůhlední a lehce se
   rozmaže, na její místo nastoupí kostra nové sekce a plní se
   podle bodu 3. Žádné bílé ani prázdné mezikroky, žádný posun
   menu. Kde to prohlížeč umí, použij View Transitions API,
   jinak Framer Motion. Otevření detailu (obchod, úkol, widget,
   poznámka) vyrůstá z prvku, na který se kliklo, a vrací se
   do něj. Zpět v prohlížeči přehraje přechod opačně.
6. DROBNÝ POHYB: stisk tlačítka (jemné zmáčknutí), najetí na
   kartu, zaškrtnutí úkolu (odškrtnutí se dokreslí, řádek se
   odsune), přidání a odebrání položky v seznamu (ostatní se
   plynule posunou), přepínače a záložky s klouzavým
   podkladem, oznámení přijíždí ze strany. Vše z tokenů.
7. MEZE. Nastavení → Vzhled → Pohyb: Plný · Střídmý (bez startu,
   bez skládání, jen prolnutí a drobný pohyb) · Vypnutý;
   systémové „omezit pohyb" = Střídmý automaticky. Stávající
   přepínač animací sjednoť s tímhle. Na slabém zařízení
   (měř snímky při startu) se sám nabídne Střídmý. Ukázkový
   režim pro videa používá Plný.
   Veřejný web se nemění (tam platí pravidlo bez nástupových
   animací z CLAUDE.md), kromě toho, že přechod z webu do
   aplikace po přihlášení používá start z bodu 2.
8. VÝKON. Každou animaci změř na telefonu střední třídy
   (Playwright s omezením CPU 4×): 60 fps, žádné dlouhé úlohy
   nad 50 ms během pohybu; rozmazání jen krátce a na malé
   ploše nebo ho nahraď průhledností, když brzdí. Rozpočet
   z 35.1 (bun run e2e:rychlost) musí dál procházet — animace
   nesmí prodloužit čas do zobrazení obsahu.
9. Snímky a krátké záznamy před/po do docs/pohyb/ (start,
   přechod, přehled, čísla; počítač a telefon). E2E projdou.
```

---

## Kontrola fáze 35 · **Opus 5.5**

```
Zkontroluj fázi 35:
- časy z docs/rychlost/po.md splňují rozpočet a e2e:rychlost
  prochází i s animacemi; start se nikdy uměle neprodlužuje,
- žádná animace neblokuje klik ani klávesnici; rychlé klikání
  mezi sekcemi nezanechá rozbitý stav ani zdvojený obsah,
- kostry mají stejné rozměry jako obsah (žádný posun rozvržení,
  změř CLS),
- CountUp: správné formáty ve všech měnách a jazycích včetně
  RTL, čtečky dostanou cílovou hodnotu, čísla se neroztáčí
  při každém překreslení,
- Střídmý a Vypnutý režim a systémové „omezit pohyb" opravdu
  vypnou start, skládání a roztáčení,
- vše jde přes tokeny v src/lib/motion.ts, žádné délky napevno,
- tutoriály, průvodce (ui-map), ukázkový režim a přechod
  vzhledů podle denní doby fungují s novým pohybem,
- bun run lint, test, build a e2e projdou.
```

=== KONEC

---

## Krok 2 — Do `docs/progress.md` vlož tyhle řádky těsně PŘED řádek začínající `- [ ] 23.4 | RUČNĚ`

=== ZAČÁTEK
- [ ] 35.1 | architect |
- [ ] 35.2 | designer |
- [ ] K35 | reviewer |
- [ ] STOP | Konec fáze 35. Přečti tabulku před/po v docs/rychlost/po.md. Zavři a otevři aplikaci (start s logem), proklikej rychle všechny sekce na počítači i na telefonu, otevři a zavři obchod, sleduj čísla na přehledu a ve financích. Zkus v Nastavení → Vzhled → Pohyb všechny tři režimy. Porovnej s videem z Instagramu a napiš, co má být rychlejší, pomalejší nebo jinak. Co nesedí, napiš Claude Code rovnou, pak /pokracuj.
=== KONEC

---

## Krok 3 — Dokončení

Ověř `git check-ignore -v .env.local`, commitni, pushni a napiš uživateli česky, kolik položek přibylo a že může spustit `caffeinate -i bash scripts/noc.sh --bez-zastavek`.
