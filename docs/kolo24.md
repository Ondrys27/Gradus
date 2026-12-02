# Úkoly pro tým a pro agenta: komentáře, přílohy, řešitelé v milnících, čekací listina se zdrojem — kolo 24

Instrukce pro Claude Code. Proveď kroky 1 až 3 přesně a doslova. Obsah k vložení je vždy mezi řádky `=== ZAČÁTEK` a `=== KONEC`. Prompty samotné neprováděj — provedou se příkazem `/pokracuj` (nebo nočním během `scripts/noc.sh`).

---

## Krok 1 — Do `docs/plan.md` přidej tohle PŘED sekci `## Odloženo` (když tam není, na konec)

=== ZAČÁTEK

---

# FÁZE 34 — Úkoly pro tým a pro agenta (Vášovo zadání z 2. 12.)

*Váša řídí marketing Gradusu přímo v Gradusu a práci zadává i přes Claude připojeného konektorem (MCP). Základní pravidlo celé fáze: KAŽDÁ nová věc musí jít udělat i přes konektor a přes Gradyho, ne jen v aplikaci — nová operace v katalogu (28.7) = nástroj MCP + schopnost Gradyho, se stejnými právy. Na konci každého kroku doplň docs/mcp.md a docs/grady-operace.md a test „operace existuje pro každou novou akci". Migrace jen přidávací, texty do en.json i cs.json, Vitest + E2E.*

## Prompt 34.1 — Úkoly v milnících: řešitel, termíny, popis, sdílení milníku · **Opus 5.5**

```
Nejdřív ověř a v souhrnu odpověz na Vášovy otázky podle
skutečného stavu kódu: a) jde dnes přiřadit úkol v milníku
člověku? (tabulka tasks řešitele nemá) b) vidí pracovník
majitelův milník? c) jsou cílové datum milníku a termín úkolu,
které už konektor umí, vidět i v aplikaci? d) proč nejde při
zakládání úkolů v milníku přes konektor poslat popis?

1. ŘEŠITEL. tasks.assignee_id (člen prostoru, null = nikdo)
   a assigned_by, assigned_at. V řádku úkolu i v uzlu mapy
   avatar řešitele, přiřazení jedním klikem (výběr z aktivních
   členů, „mně"), hromadně pro víc úkolů, podúkoly dědí
   řešitele rodiče při založení (jde změnit). Filtr milníku
   „Moje / podle člověka". Úkoly z milníků přiřazené člověku
   jsou v jeho sekci Úkoly (se štítkem milníku), ve widgetech
   Dnes a Po termínu, v kalendáři (když mají termín), v dashboardu
   pracovníka a počítají se do odměn (29.1: událost „splnění
   úkolu milníku") a do aktivity.
2. TERMÍNY. Cílové datum milníku a termín úkolu (už v datech):
   ověř zobrazení a úpravu v aplikaci — v kartě milníku
   („do 7. 12., zbývají 4 dny", po termínu červeně), v detailu,
   v řádku úkolu i uzlu mapy, v kalendáři. Rychlé založení
   týdenního milníku: „Nový milník → Týden" předvyplní název
   „Týden 49 (30. 11.–6. 12.)" a cílové datum neděle; volitelně
   „zkopírovat nedokončené z minulého týdne".
3. POPIS PŘI ZALOŽENÍ. Operace pro založení úkolu a hromadné
   založení úkolů (add_tasks) přijímá u každého úkolu rovnou:
   název, popis, termín, řešitele (id, @jméno nebo e-mail člena),
   rodiče (i odkazem na jiný úkol z téže dávky, aby šel založit
   celý strom jedním voláním), odměnu a odkazy/přílohy (34.2).
   V aplikaci má rychlé přidání úkolu rozbalovací „více" se
   stejnými poli.
4. SDÍLENÍ MILNÍKU. Zjisti, kdo dnes milník vidí (právo na sekci
   = všechny milníky prostoru? jen vlastní?) a sjednoť se
   sdílením poznámek (28.3): milník je buď „pro celou firmu",
   nebo sdílený s vybranými lidmi a skupinami (číst / upravovat),
   nebo soukromý; výchozí pro nové milníky nastaví majitel ve
   firmě (doporučené výchozí: celá firma čte, upravuje autor
   a řešitelé svých úkolů). Kdo má v milníku přiřazený úkol,
   vidí aspoň ten úkol a jeho rodiče, i když milník nesdílí.
   Tlačítko Sdílet v milníku se stejným dialogem jako u poznámek.
   Respektuj rozsah dat z 32.1.
5. SLOŽKA POZNÁMEK SDÍLENÁ SKUPINĚ JEDNOU PROVŽDY. Ověř, že
   sdílení složky se skupinou (28.3) opravdu znamená: každá nová
   poznámka ve složce — založená v aplikaci, Gradym i přes
   konektor — je hned sdílená celé skupině bez dalšího
   potvrzování, a nový člen skupiny získá přístup ke všemu ve
   složce. Operace create_note přijímá složku (id nebo název).
   Kde to tak není, oprav. Test přes MCP klienta: poznámka
   založená do složky „Marketing" je vidět členovi skupiny.
6. Konektor a Grady: přiřadit / změnit řešitele úkolu milníku,
   nastavit termín, založit týdenní milník, sdílet milník,
   vypsat „moje úkoly napříč milníky" a „úkoly člověka X".
```

---

## Prompt 34.2 — Komentáře, přílohy a odkazy u úkolu, upozornění · **Opus 5.5**

```
U úkolu chybí místo, kam napsat připomínky, aby si je řešitel
přečetl a zapracoval, a kam přiložit smlouvu, video nebo odkaz
na Google Disk. Platí pro všechny druhy úkolů (úkoly milníků,
obchodní úkoly crm_tasks, úkoly od majitele) — jedna společná
vrstva, ne tři.

1. KOMENTÁŘE. task_comments (úkol: druh + id, autor, text,
   created_at, edited_at, deleted_at, via). V detailu úkolu
   vlákno komentářů pod popisem: pole „Napiš komentář…" (Enter
   odešle), jednoduché formátování, úprava a smazání vlastního,
   @zmínka člena firmy s našeptávačem (jen lidé, kteří úkol
   vidí; zmíněný dostane oznámení), čip na obchod/kontakt/
   poznámku. Počet komentářů a tečka „nové od poslední návštěvy"
   u úkolu v seznamu, mapě i v sekci Úkoly. Komentář jde označit
   jako „k zapracování" → řešitel ho odškrtne jako vyřízený;
   úkol s nevyřízenou připomínkou má štítek a nejde ho označit
   hotový bez potvrzení „připomínky vyřízeny?".
2. PŘÍLOHY A ODKAZY. task_attachments (soubor v soukromém
   bucketu, do 25 MB, podepsané odkazy) a task_links (URL, název,
   druh rozpoznaný z adresy: Google Disk/Docs, YouTube, Figma,
   Canva, Dropbox, web — s ikonou; jen https). Přidání tlačítkem,
   přetažením, vložením odkazu nebo souboru ze schránky do
   detailu úkolu i do komentáře. Náhled obrázků a PDF, u odkazů
   karta s názvem. U úkolu v seznamu sponka s počtem.
   Gradus obsah odkazů nestahuje.
3. UPOZORNĚNÍ. Zjisti, co se dnes posílá při přiřazení úkolu
   (zvonek? e-mail?) a doplň na: přiřazení a změna řešitele,
   nový komentář (řešiteli, zadavateli a účastníkům vlákna),
   @zmínka, změna termínu, blížící se termín (den předem),
   po termínu, připomínka „k zapracování". Vždy zvonek v aplikaci;
   e-mail podle volby člověka v Nastavení → Oznámení: hned ·
   denní souhrn (jeden e-mail ráno se vším od včera) · vypnuto,
   zvlášť pro zmínky (výchozí hned) a ostatní (výchozí denní
   souhrn, kvůli limitu e-mailů — viz docs/emaily.md). Nikdy
   e-mail o vlastní akci; víc událostí u jednoho úkolu během
   10 minut = jeden e-mail. Všechny e-maily přes email_log.
4. NAVAZUJÍCÍ ÚKOLY (štafeta). U úkolu „Po dokončení odemkne:"
   výběr jiného úkolu (task_dependencies: blocker → blocked,
   bez cyklů, i mezi milníky). Zablokovaný úkol má zámek
   a text „čeká na: Natočit video (Ondra)"; jakmile se blokující
   dokončí, řešitel navazujícího dostane upozornění „Můžeš
   začít: Zveřejnit video" (zvonek + podle nastavení e-mail)
   a úkol se mu objeví v Dnes. Vrácení blokujícího do nehotových
   navazující znovu zamkne (s oznámením). V mapě úkolů tenká
   šipka mezi úkoly, zapínatelná.
5. OZNAČENÍ „PŘES AI". Záznamy založené nebo upravené přes
   konektor nebo Gradym nesou původ (sloupec via už v aktivitě
   je — rozšiř na úkoly, komentáře, poznámky, zápisy v historii
   obchodu, kontakty, obchody, události): via = app | grady |
   mcp + název klienta („Claude"). V rozhraní nenápadný štítek
   s ikonou „přes Claude" / „přes Gradyho" u záznamu a v jeho
   historii („vytvořil Váša přes Claude"), filtr „vytvořeno AI".
   Úprava člověkem štítek založení nemění. Pravdivě i pro
   exporty a konektor (pole created_via).
6. Konektor a Grady: přečíst komentáře úkolu, přidat komentář
   (se zmínkou), označit připomínku vyřízenou, přidat odkaz
   a přílohu k úkolu (odkaz vždy; soubor jako u poznámek),
   vypsat přílohy, nastavit a zrušit návaznost, vypsat „co na
   mě čeká k zapracování". Výstupy úkolů z konektoru obsahují
   počet komentářů, odkazy, řešitele, termín a blokující úkoly.
E2E dva prohlížeče: komentář se zmínkou → oznámení → vyřízeno;
odkaz na Disk u úkolu; štafeta dvou úkolů; test MCP klientem
pro každou novou operaci.
```

---

## Prompt 34.3 — Čekací listina se zdrojem a čísla pro marketing · **Opus 5.5**

```
Formulář „Chci vědět o spuštění" (waitlist) ukládá e-mail,
jazyk a jedno pole source. Marketing potřebuje vědět, odkud
lidé přišli, a agent to musí umět přečíst přes konektor.

1. ZDROJ. Při první návštěvě webu ulož do cookie (30 dní,
   první dotek) a při odeslání formuláře k záznamu: utm_source,
   utm_medium, utm_campaign, utm_content, utm_term, referrer
   (jen doména), vstupní stránku, zemi (z hlavičky Vercelu),
   zařízení (mobil/počítač), kód promo/partnera (?kod=).
   Nové sloupce ve waitlist; žádná IP adresa, žádné sledování
   mimo vlastní web. Stejné údaje ukládej i k registraci účtu
   (profiles nebo vedlejší tabulka signup_attribution) a
   k rezervaci z plánovače ne. Doplň stránku o soukromí.
   Normalizace zdrojů (instagram / ig / l.instagram.com →
   instagram) v jednom souboru s testy.
2. GENERÁTOR ODKAZŮ. Administrace → Marketing → Odkazy: vyber
   kanál (Instagram, Facebook, TikTok, YouTube, e-mail, partner…),
   kampaň a obsah (např. „video-boss-employee") → hotový odkaz
   s UTM ke zkopírování + krátký odkaz gradusgo.com/x/<kód>
   (přesměrování s připsáním UTM, počítá kliknutí) a QR kód.
   Seznam vytvořených odkazů s kliknutími, registracemi na
   listinu, účty a platícími.
3. PŘEHLED. Administrace → Marketing → Zdroje: tabulka a graf
   registrací na čekací listinu a nových účtů podle zdroje,
   kampaně, obsahu a dne; konverze kliknutí → listina → účet →
   platící; filtr období. Widgety „Čekací listina" a „Zdroje
   registrací" na přehled administrace; čísla do denního souhrnu.
4. KONEKTOR. Nové nástroje jen pro majitele a administrátory
   aplikace Gradus (ne pro běžné uživatele — jde o data
   provozovatele, ne o data firmy uživatele; ověř roli na
   serveru): waitlist_stats(od, do, seskupit podle: den | zdroj |
   kampaň | obsah) → počty, signup_stats totéž pro účty,
   link_stats → kliknutí a konverze podle odkazu, create_tracked_
   link(kanál, kampaň, obsah). Vrací jen souhrnná čísla, nikdy
   e-maily. Popiš v docs/mcp.md v oddíle „Pro provozovatele".
5. Po spuštění registrace nabídni lidem z listiny pozvánku
   jedním klikem z administrace (hromadný e-mail přes Resend
   po dávkách podle limitu, s promo kódem) — připrav, neodesílej.
Vitest pro normalizaci a první dotek, E2E: návštěva s UTM →
formulář → záznam se zdrojem → číslo v přehledu a přes MCP.
```

---

## Prompt 34.4 — Uživatelské jméno pro každý účet · **Opus 5.5**

```
Každý účet má mít uživatelské jméno (@jmeno) hned od založení.
Dnes je profiles.username nepovinné a nikde se nevytváří samo.

1. PŘI ZALOŽENÍ ÚČTU (všechny cesty: registrace z webu, pozvánka
   pracovníka e-mailem, pozvánka administrátora, účet založený
   v testech) se jméno vytvoří automaticky v databázi (trigger
   nebo funkce při vzniku profilu, ne jen v rozhraní): z křestního
   jména a příjmení, jinak z části e-mailu před zavináčem;
   malá písmena, bez diakritiky, povolené znaky a-z 0-9 _ .,
   3–20 znaků; při obsazení přidá číslo (ondrej.otava,
   ondrej.otava2); vyhne se rezervovaným slovům (admin, gradus,
   grady, support, podpora, api, app, www, root, system, null…)
   a nevhodným výrazům podle krátkého seznamu. Souběh dvou
   registrací se stejným jménem nesmí skončit chybou.
2. V registraci a v průvodci novým účtem krok „Tvoje jméno
   v Gradusu": navržené @jmeno předvyplněné, jde přepsat,
   dostupnost se ověřuje při psaní (zelená / obsazeno + tři
   návrhy), jednou větou k čemu je („podle něj tě kolegové
   přidají do firmy a zmíní ve zprávách"). Krok jde přeskočit —
   jméno už existuje.
3. STÁVAJÍCÍ ÚČTY. Migrace doplní jméno všem účtům, které ho
   nemají, stejným pravidlem. Po ní je username NOT NULL
   a unikátní bez ohledu na velikost písmen. Při prvním
   přihlášení jim Grady jednou řekne „Máš nové uživatelské
   jméno @… — změnit ho můžeš v Nastavení".
4. Ověř, že @jmeno je vidět a funguje všude, kde má: Nastavení →
   Účet (změna podle pravidel z 28.1), profil člověka, pozvání
   do firmy, zmínky ve zprávách, poznámkách a komentářích
   úkolů (34.2), plánovač (handle se při založení profilu
   plánovače předvyplní z username), konektor (řešitel podle
   @jména) a administrace (hledání uživatele podle @jména).
5. Vitest pro generování (diakritika, kolize, rezervovaná slova,
   krátká a dlouhá jména, e-mail bez jména), E2E: registrace →
   účet má @jmeno → jde podle něj pozvat do firmy.
```

---

## Kontrola fáze 34 · **Opus 5.5**

```
Zkontroluj fázi 34:
- každá nová akce má operaci pro Gradyho i nástroj MCP se
  stejnými právy (projdi docs/grady-operace.md proti kódu);
  agent s rolí pracovníka nepřiřadí úkol v milníku, který nevidí,
- řešitel jen aktivní člen prostoru; komentáře, přílohy a odkazy
  vidí jen ten, kdo vidí úkol (včetně rozsahu dat z 32.1
  a sdílení milníku); přílohy podepsanými odkazy; odkazy jen https,
- sdílení milníku: přiřazený vidí svůj úkol, nic navíc,
- složka sdílená skupině: nová poznámka přes všechny tři cesty
  je sdílená; odebraný člen ztrácí přístup,
- upozornění: žádný e-mail o vlastní akci, souhrn sloučí víc
  událostí, vše v email_log,
- návaznosti bez cyklů, i při souběhu,
- štítek „přes AI" nejde podvrhnout z klienta,
- každý účet (i starý a i založený pozvánkou) má unikátní
  username; souběh registrací nespadne,
- statistiky listiny přes MCP jen pro provozovatele a bez
  e-mailů; žádná IP v datech,
- migrace jen přidávací, bun run lint, test, build a e2e projdou.
```

=== KONEC

---

## Krok 2 — Do `docs/progress.md` vlož tyhle řádky těsně PŘED řádek začínající `- [ ] 23.4 | RUČNĚ`

=== ZAČÁTEK
- [ ] 34.1 | architect |
- [ ] 34.2 | architect | env: RESEND_API_KEY
- [ ] 34.3 | architect |
- [ ] 34.4 | architect |
- [ ] K34 | reviewer |
- [ ] STOP | Konec fáze 34. Přečti v souhrnu 34.1 odpovědi na Vášovy čtyři otázky. Založ týdenní milník, přiřaď v něm úkoly sobě a Yvett, napiš komentář se zmínkou a připomínku k zapracování, přilož odkaz na Disk, nastav štafetu dvou úkolů a odškrtni první. Nasdílej složku Marketing skupině. Pak totéž zkus z Clauda přes konektor: „založ v milníku Týden 50 úkol pro Ondru s popisem a odkazem, napiš k němu komentář" a ověř štítek „přes Claude". V administraci vytvoř sledovaný odkaz, otevři ho v anonymním okně, přihlas se na čekací listinu a zeptej se Clauda na počty registrací podle zdroje. Co nesedí, napiš Claude Code rovnou, pak /pokracuj.
=== KONEC

---

## Krok 3 — Dokončení

Ověř `git check-ignore -v .env.local`, commitni, pushni a napiš uživateli česky, kolik položek přibylo a že může spustit `caffeinate -i bash scripts/noc.sh --bez-zastavek`. První poběží 34.1.
