# Přidat firmu, propojení s vlastní AI hned na začátku, Grady jako chat s člověkem, nová úvodní stránka — kolo 28

Instrukce pro Claude Code. Proveď kroky 1 až 3 přesně a doslova. Obsah k vložení je vždy mezi řádky `=== ZAČÁTEK` a `=== KONEC`. Prompty samotné neprováděj — provedou se příkazem `/pokracuj` (nebo nočním během `scripts/noc.sh`).

---

## Krok 1 — Do `docs/plan.md` přidej tohle PŘED sekci `## Odloženo` (když tam není, na konec)

=== ZAČÁTEK

---

# FÁZE 38 — Přidat firmu, propojení s vlastní AI, Grady jako chat, nová úvodní stránka (Ondřej, 1. 1. 2027)

*Ondřej se po týdnu vrátil ke Gradusu se čtyřmi věcmi. Cíl, který je spojuje: co nejvíc lidí má Gradus propojený se svou umělou inteligencí přes MCP, protože pak míň používají vestavěného Gradyho a náklady na AI jdou dolů.*

*Pravidla celé fáze:*
- *Jedna databáze pro vývoj i produkci: migrace jen přidávací, stávající data a stávající přístupy se nemění.*
- *Každá nová akce jde udělat i přes konektor (MCP) a přes Gradyho se stejnými právy (katalog operací 28.7), doplň docs/mcp.md a docs/grady-operace.md.*
- *Pohyb jen podle `src/lib/motion.ts` a fáze 37.5 (průhlednost a posun, nic, co trhá), respektuj Nastavení → Vzhled → Pohyb a `prefers-reduced-motion`.*
- *Texty do en.json i cs.json (ostatní jazyky skriptem), Vitest + E2E, mobil i počítač.*
- *Nepřidávej položky do hlavního menu.*

## Prompt 38.0 — Materiály pro Gradus Marketing, týden 53 · **Fable 5.2**

```
Vyrob materiály podle docs/marketing-t53.md: tři videa, tři
titulní obrázky, karusel (5 snímků) a jednu story. Je to
první, protože nejbližší termín je neděle 3. 1. Dodrž pořadí
z tabulky, ať je při přerušení hotové to nejbližší.

1. ZKONTROLUJ, CO UŽ JE. Týden 51 je kompletní
   (marketing/2026-51/, 17 obrázků a 2 videa), znovu ho
   nedělej. Když něco z týdne 53 v marketing/2026-53/ už
   existuje a odpovídá zadání, přeskoč to. Pokud máš v téhle
   relaci konektor Gradus, přečti ve firmě „Gradus Marketing"
   úkol „Ondra: vygenerovat videa – týden 53" s komentáři:
   je schválený? změnily se texty? Drobnou změnu textů
   zapracuj, větší jen popiš v souhrnu. V té firmě JEN ČTI:
   nic nepiš, neodškrtávej, nekomentuj. Po přečtení přepni
   konektor zpět na „Ondřej Otava". Bez konektoru pracuj
   podle souboru.
2. POSTUP PŘEVEZMI Z TÝDNE 51: slides.html, render.mjs,
   seed-t51.ts a nahrávací skripty v marketing/2026-51/zdroj/,
   postup v docs/marketing-t51.md. Remotion projekt zůstává
   mimo repozitář (../gradus-video-t51, když existuje, jinak
   nový). Nové zdroje dej do marketing/2026-53/zdroj/.
   Ukázková data mění jen účet demo@gradus.local. Generování
   kontaktů volá placené API: použij uložený seznam firem
   z týdne 51.
3. OVĚŘ KAŽDÝ VÝSTUP: rozměry a délka (ffprobe), šest snímků
   z každého videa, čitelnost na telefonu, rozmazané údaje,
   nic v zakázaných zónách.
4. Složka marketing/20*/ je v .gitignore: výstupy necommituj,
   commitni jen zaškrtnutí. Nic nikam nenahrávej.
5. Napiš marketing/2026-53/PREHLED.md: seznam souborů, co
   jsi změnil proti zadání a proč, a text komentáře, který
   Ondřej vloží k úkolu.

Když některé video nejde dokončit, hotové výstupy nech,
důvod zapiš do PREHLED.md a položku zaškrtni s poznámkou,
ať neblokuje zbytek fáze.
```

## Prompt 38.1 — Přidat firmu z přepínače firem · **Opus 5.5**

```
Dokonči krok 4 z docs/vic-firem.md (příprava z fáze 37 je hotová:
owned_spaces() a is_space_owner() se používají všude a test
ekvivalence hlídá 215 pravidel a 85 funkcí).

ROZHODNUTÍ ONDŘEJE (odpověď na STOP fáze 37, zapiš je do
docs/vic-firem.md):
- Další firma je ZATÍM ZDARMA: jede pod tarifem a zkušebkou
  člověka, nemá vlastní předplatné ani vlastní zkušebku.
  Později může být za poplatek, proto: v katalogu tarifů
  připrav u tarifu údaj „počet vlastních firem v ceně"
  a „cena za další firmu" (výchozí: neomezeně v ceně, cena
  prázdná) a v kódu jedno místo canCreateSpace(), které se
  na to ptá. Nic z toho se teď uživateli neukazuje.
- Pojistka proti zneužití: nejvýš 10 vlastních firem na účet,
  číslo jde změnit v administraci.
- Strop AI se počítá na člověka napříč jeho firmami.
- XP, odznaky, série, režim hry, poznámky a konverzace
  s Gradym zůstávají člověku (jak doporučuje návrh).

1. Přepni owned_spaces() / is_space_owner() na členství
   „owner" přesně podle návrhu B. Test ekvivalence musí dál
   projít pro všechny stávající účty (nikdo nesmí po nasazení
   vidět víc ani míň než předtím) a přibude test, že data
   dvou firem téhož majitele se nikde nemíchají (RLS, funkce,
   hledání, export, koš, Grady, konektor, widgety).
2. V přepínači firem v horní liště (na mobilu v menu profilu)
   dole tlačítko „Přidat firmu". Otevře krátký dialog: název
   (povinný), obor, měna, jazyk. Po založení jsi v nové firmě
   jako majitel, s připravenými výchozími věcmi firmy (fáze
   pipeline, tabulky kontaktů, číselné řady) a krátkým úvodem
   firmy, ne celým onboardingem účtu. Hned potom se ukáže
   obrazovka propojení s AI z 38.2.
3. Firmu jde přejmenovat a archivovat (Nastavení → Firma;
   archivace s potvrzením, 30 dní jde vrátit, nic se nemaže
   hned). Poslední vlastní firmu archivovat nejde.
4. Vlastní firma bez názvu se při přepnutí nabídne
   k pojmenování.
5. Konektor a Grady: create_space, list_spaces (nebo ověř, že
   switch_space bez spaceId stačí), přejmenování firmy.
6. Když krok 1 narazí na něco, co by změnilo chování
   stávajících firem, zastav se, popiš to v souhrnu a tlačítko
   „Přidat firmu" nech schované za přepínačem v administraci.
```

## Prompt 38.2 — Propojení s vlastní AI hned na začátku · **Fable 5.2**

```
Dnes je propojení s Claudem jeden krok úvodu (36.9). Ondřej
chce víc: po založení NOVÉHO ÚČTU i NOVÉ FIRMY vyskočí krásně
zpracované okno, které člověka přesvědčí a provede. Propojení
není povinné, ale chceme, aby ho měl co nejvíc lidí.

1. OKNO „Propoj Gradus se svou AI" (celoobrazovkové na mobilu,
   velký dialog na počítači), tři obrazovky:
   a) PROČ. Jedna věta a nejvýš tři výhody, každá s malou
      animací ve vzhledu Gradusu (vlastní, žádné stock ikony):
      - „Tvoje AI zapisuje za tebe." Řekneš jí to a obchod,
        úkol nebo poznámka je v Gradusu.
      - „Tvoje AI vidí tvoje podnikání." Zeptáš se, co dnes
        hoří nebo kolik jsi tento měsíc vydělal, a odpoví
        z tvých dat.
      - „Jedna věta místo klikání." Např. „Zapiš přepis
        schůzky k obchodu Novák a založ z něj úkoly."
      Pod tím jeden příklad, který se sám „napíše" a ukáže,
      co se v Gradusu stane. Víc příkladů ne, ať se člověk
      neztratí. Tlačítka „Propojit" a „Teď ne".
   b) KTEROU AI POUŽÍVÁŠ. Výběr dlaždicemi. Nejdřív OVĚŘ
      v aktuální dokumentaci každé služby (web), která dnes
      umí připojit vzdálený MCP server s přihlášením (OAuth),
      a nabídni jen ty, u kterých to funguje s naším serverem
      /api/mcp: Claude určitě; ChatGPT, Gemini, Mistral Le Chat,
      Copilot, Cursor a další podle ověření. Každou, kterou
      nabídneš, skutečně vyzkoušej proti našemu serveru, kde
      to jde, a do docs/mcp-klienti.md zapiš, co jsi ověřil,
      kdy a podle jakého zdroje, a co nefunguje. Vždy je tam
      i „Jiná" (obecný návod s adresou serveru) a „Žádnou AI
      nepoužívám" (krátce vysvětlí, že Grady je v Gradusu,
      a okno zavře).
   c) NÁVOD PRO VYBRANOU AI. Přesné kroky pro tu službu
      a zařízení (web / počítač / telefon, předvybráno podle
      zařízení), s obrázky nebo krátkými smyčkami, tlačítkem
      „Zkopírovat adresu" a „Otevřít nastavení" (přímý odkaz,
      kde existuje). Okno samo pozná, že se propojení povedlo
      (nové spojení v mcp_grants), a ukáže oslavu a tři věty,
      které má člověk své AI zkusit říct. Návody jsou data
      (jeden soubor na službu), ne natvrdo v komponentě.
   Nahraď tím krok úvodu z 36.9 a návod v Nastavení →
   Propojené aplikace použije stejné obrazovky b) a c).
2. KDY SE UKÁŽE: po dokončení registrace, po založení nové
   firmy (38.1) a po přijetí pozvánky do firmy (jen když to
   majitel pracovníkovi dovolil právem „mcp"). „Teď ne" ho
   schová; připomene se jednou nenápadnou kartou na Přehledu
   při dalším přihlášení (chování z 36.9) a pak už ne.
   Nikdy nevyskakuje přes rozdělanou práci.
3. NOVÁ FIRMA A STÁVAJÍCÍ PROPOJENÍ. Spojení dnes pustí AI
   jen do firem povolených při připojení. Kdo už propojení má
   a založí firmu, nemá procházet návod znovu: okno mu nabídne
   „Pustit [Claude] i do firmy X" jedním kliknutím (rozšíří
   existující souhlas o novou firmu, se stejnou úrovní
   přístupu; zapiš do admin auditu a do Propojených aplikací).
4. Události pro statistiky (bez obsahu a osobních údajů):
   okno zobrazeno, zvolená AI, krok návodu, propojeno,
   odloženo, „žádnou AI nepoužívám".
5. Stávající uživatelé bez propojení okno neuvidí samo od
   sebe; dostanou jen kartu na Přehledu (jednou).
```

## Prompt 38.3 — Administrace: kdo má propojenou AI · **Sonnet 5.5**

```
Ondřej a Váša chtějí sledovat, kolik lidí má MCP propojené,
a jestli to opravdu šetří náklady na vestavěnou AI.

1. Stránka v administraci (pod AI a Grady, záložka
   „Propojení AI") a widget na přehled administrace:
   - podíl aktivních účtů s propojením (propojeno = platné
     spojení; aktivně používá = volání nástroje za posledních
     30 dní), vývoj po týdnech,
   - rozdělení podle AI (Claude, ChatGPT, …) a podle úrovně
     přístupu,
   - trychtýř okna z 38.2: zobrazeno → vybrána AI → propojeno,
     a kde lidé odpadají (která AI, který krok návodu),
   - náklady: průměrná měsíční cena vestavěného Gradyho na
     účet s propojením a bez něj, a odhad úspory. Napiš
     u toho poctivě, že jde o srovnání dvou skupin, ne důkaz.
   - seznam účtů: má / nemá propojení, která AI, poslední
     použití, počet volání za 30 dní; filtr a řazení; v detailu
     účtu v administraci stejný údaj.
2. Denní metriky do metrics_daily (podíl propojených, aktivně
   používajících) zpětně dopočítej, kam data sahají.
3. Jen souhrny a identita účtu, kterou administrace vidí už
   dnes; žádný obsah volání.
4. Nástroj pro provozovatele v konektoru (jako waitlist_stats):
   mcp_adoption_stats.
```

## Prompt 38.4 — Grady píše jako člověk · **Sonnet 5.5**

```
Vypisování odpovědi po písmenkách Ondřeje ruší. Chat s Gradym
má působit jako zprávy s člověkem (iMessage).

1. V panelu Gradyho, v chatu s Gradym i všude jinde, kde se
   jeho odpověď ukazuje postupně: text se NEVYKRESLUJE po
   částech. Po odeslání otázky se ukáže bublina „píše"
   (tři tečky, stejná jako v chatu mezi lidmi z 32.3) a pak
   přijde hotová zpráva najednou, s krátkým vyskočením bubliny.
   Server může dál posílat odpověď proudem (kvůli spojení
   a rychlosti), jen se schovává, dokud není celá.
2. Aby delší čekání nepůsobilo zaseknutě: pod tečkami malý
   šedý řádek, co Grady právě dělá, když volá nástroje
   („hledá v obchodech", „čte kalendář"), a po 20 s „ještě
   chvilku". Karty akcí (návrh, potvrzení, Vrátit) se ukazují
   jako dosud, až když jsou hotové.
3. Dlouhou odpověď rozděl na víc bublin po odstavcích
   (nejvýš tři, zbytek v poslední), které přijdou krátce po
   sobě, jako když člověk pošle pár zpráv.
4. Tlačítko Zastavit během psaní zůstává. Chyba uprostřed
   ukáže, co se stalo, a „Zkusit znovu"; rozepsaný kus se
   neukazuje.
5. Čtečky obrazovky: „Grady píše" a pak celá zpráva jednou
   (aria-live), ne po kouskách.
6. Uprav testy a E2E, které čekají na postupný text.
```

## Prompt 38.5 — Nová úvodní stránka podle návrhu · **Fable 5.2**

```
Návrh je v docs/navrhy/uvodni-stranka-2027-01.png (1440 px
široký, celá stránka). Otevři ho a postav úvodní stránku webu
PŘESNĚ podle něj: rozvržení, velikosti písma, barvy (krémové
pozadí, tmavé pásy, fialová), pořadí sekcí, texty. Mobilní
podobu odvoď sám ve stejném duchu. Česky i anglicky. Stránky
/cenik, právní stránky, SEO, JSON-LD, čekací listina
a přepínání „registrace / čekací listina" (signupEnabled)
fungují dál; tlačítka „Vyzkoušet 14 dní zdarma" se při vypnuté
registraci mění na čekací listinu jako dnes. Sekce staré
stránky, které v návrhu nejsou, odstraň (kód i nepoužité
překlady).

Sekce shora a co se v nich hýbe:

1. HLAVIČKA A HERO „Víš, co dál." Čtyři sloupce-schody
   (01 Plán, 02 Kontakty, 03 Obchody, 04 Peníze) po načtení
   postupně vyjedou zdola jeden po druhém, zleva doprava;
   fialový jako třetí. Nadpis a tlačítko jsou vidět hned,
   na sloupce se nečeká.
2. PÁS „Nic ti neuteče."
3. „Ráno otevřeš a vidíš, co hoří." + SNÍMEK APLIKACE.
   Snímek v návrhu je zastaralý. Pořiď nový z DNEŠNÍ verze
   aplikace: Přehled plný věrohodných dat konkrétního
   smyšleného podnikatele (jméno a firma, ne „Demo účet";
   pozdrav „Dobré ráno, …"), žádné zamčené položky v menu,
   žádný pruh zkušebního období, žádné prázdné karty, vidět
   je „Co dnes udělat" s obchody, které stojí. Uprav
   scripts/demo-seed.ts a `bun run screenshots` tak, aby to
   šlo kdykoliv zopakovat, a stejně obnov ostatní snímky,
   které web používá. Všechna jména a firmy smyšlené, žádné
   skutečné telefony a e-maily. Snímek při příjezdu na
   obrazovku jemně vyjede.
4. „Grady se ozve, až má co říct." Chat se přehraje, když
   sekce přijde na obrazovku, jako v iMessage:
   - vyskočí bílá zpráva uživatele „Co mám dělat s nabídkou
     pro Pekárnu U Mlýna?",
   - asi 2 vteřiny je vidět bublina se třemi tečkami, že
     Grady píše,
   - vyskočí Gradyho odpověď s tlačítkem „Připomenout zítra
     v 9:00",
   - po kliknutí na tlačítko (jde opravdu kliknout) se
     tlačítko označí jako použité, znovu tečky a vyskočí další
     zpráva od Gradyho, že to zítra v 9:00 připomene.
   Přehraje se jednou; při vypnutém pohybu jsou zprávy vidět
   rovnou a tlačítko funguje. Stejná bublina „píše" jako
   v aplikaci (38.4). Popisek „Ukázka rozhovoru" zůstává.
5. „Rozjezd jako hra." Karta „Sepiš nabídku a ceník" se
   třemi úkoly: první dva zaškrtnuté, TŘETÍ JDE ZAŠKRTNOUT
   návštěvníkem. V tu chvíli se ukáže „Milník dokončen"
   se stejnou oslavou, jakou má dokončení milníku v aplikaci
   (konfety, XP, zvuk jen když ho má návštěvník povolený
   kliknutím — ve výchozím stavu potichu). Pod tím možnost
   „Zkusit znovu". Použij komponenty oslavy z aplikace, ne
   kopii.
6. „Nebo mu to prostě řekni." Tři věty pro Clauda; řádky
   přijdou po sobě. Odkaz na návod k propojení.
7. CENÍK „14 dní zdarma. Pak si vybereš." Řádky tarifů podle
   návrhu, ale názvy, popisy a CENY vezmi ze stejného zdroje
   jako dnešní úvodní stránka (zveřejněné tarify z katalogu,
   getPublishedPlans, včetně přepočtu měn). Žádné ceny
   natvrdo; místo „[cena]" skutečná cena.
8. „Než začneš." Otázky a odpovědi (rozbalovací, první
   otevřená). Každou odpověď OVĚŘ proti skutečnému chování
   aplikace a nastavení, a když nesedí, napiš pravdu:
   - Potřebuju platební kartu? (14 dní bez karty; co se
     stane po zkušebce a že se nic nemaže)
   - Kolik to stojí po zkušební době? (odkaz na ceník,
     zrušení kdykoliv)
   - Pro koho Gradus je a pro koho není? (začínající
     podnikatelé a malé týmy, kteří prodávají služby nebo
     zakázky; ne e-shop se skladem ani účetní program)
   - Musím hrát? (hru jde vypnout, Gradus je pak obyčejný
     nástroj)
   - Funguje to na telefonu? (ano, v prohlížeči a jako
     aplikace na ploše)
   - Co dělá Grady s mými daty? (vidí jen tvoje data, kvůli
     odpovědi; netrénuje se na nich — ověř proti zásadám
     a smlouvě s poskytovatelem)
   - Můžu Gradus propojit se svou AI? (ano, Claude a další
     podle docs/mcp-klienti.md)
   - Můžu pozvat kolegy nebo zaměstnance? (ano, s právy)
   - Jak dostanu svoje kontakty dovnitř a data ven? (import
     z Excelu/CSV, export kdykoliv)
   FAQ schema (JSON-LD) ze stejných dat.
9. ZÁVĚR „Začni dnes." na fialové a patička.

Obecně: animace se spouští při příjezdu na obrazovku, jednou,
krátce; nic neblokuje čtení ani kliknutí; stránka je čitelná
i bez JavaScriptu (obsah v HTML, pohyb je přídavek). Výkon:
Lighthouse mobil výkon ≥ 90, CLS < 0,05, obrázky v moderních
formátech se správnými rozměry. Přístupnost AA. Na konci
pořiď snímky celé stránky (počítač 1440, mobil 390, cs i en)
do docs/web/2027-01/ a polož je vedle návrhu: v souhrnu vypiš
každý rozdíl proti návrhu a proč.
```

## Kontrola fáze 38 · **Opus 5.5**

```
Zkontroluj fázi 38:
- marketing: výstupy z docs/marketing-t53.md existují, mají
  správné rozměry, bez cen, termínu spuštění a skutečných
  údajů, tvrzení odpovídají aplikaci,
- víc firem: test ekvivalence prochází, data dvou firem
  jednoho majitele se nikde nemíchají (zkus i přímým dotazem
  s tokenem uživatele), stávající účty vidí totéž co předtím;
  limit firem a canCreateSpace() platí i přes konektor,
- rozšíření propojení na novou firmu jedním klikem nedá AI
  vyšší přístup, než měla, a jde odvolat,
- okno propojení: návody odpovídají docs/mcp-klienti.md,
  žádná služba není nabízená bez ověření; nevyskakuje
  pracovníkům bez práva „mcp",
- statistiky propojení bez obsahu volání,
- Grady: žádný kus odpovědi není vidět před dokončením,
  Zastavit a chyba fungují, čtečka čte jednou,
- web: odpovídá návrhu, ceny z katalogu, FAQ pravdivé,
  snímky bez skutečných údajů, funguje bez JavaScriptu
  a s vypnutým pohybem, signupEnabled obě větve,
- migrace jen přidávací, bun run lint, test, build a e2e projdou.
```

=== KONEC

---

## Krok 2 — V `docs/progress.md`

a) Řádek `- [ ] STOP | Konec fáze 37. …` označ jako hotový (`- [x]`) a na jeho konec připiš: ` · 2027-01-01 Ondřej rozhodl: další firma zatím zdarma pod tarifem člověka (viz 38.1).`

b) Tyhle řádky vlož těsně PŘED řádek začínající `- [ ] 23.4 | RUČNĚ`:

=== ZAČÁTEK
- [ ] 38.0 | designer |
- [ ] 38.1 | architect |
- [ ] 38.2 | designer |
- [ ] 38.3 | builder |
- [ ] 38.4 | builder |
- [ ] 38.5 | designer |
- [ ] K38 | reviewer |
- [ ] STOP | Konec fáze 38. Marketing: přečti marketing/2026-53/PREHLED.md, pusť si tři videa, a až je Váša schválí, nahraj je na Disk do Gradus – videa / Videa / 2026-53 a odkaz vlož do komentáře úkolu. Firmy: v přepínači firem dej Přidat firmu, založ SwiftStudio a ověř, že v ní nevidíš data z první firmy. Propojení: projdi nové okno (v nové firmě a v anonymním okně s novým účtem), zkus návod pro svou AI a přečti docs/mcp-klienti.md. V administraci otevři Propojení AI. Grady: zeptej se ho na krátkou i dlouhou věc a sleduj tečky. Web: otevři úvodní stránku vedle návrhu na počítači i telefonu, počkej na sloupce, chat s Gradym, klikni na Připomenout zítra v 9:00 a zaškrtni poslední úkol ve hře; zkontroluj ceny a otázky v „Než začneš". Co nesedí, napiš Claude Code rovnou, pak /pokracuj.
=== KONEC

---

## Krok 3 — Dokončení

Ověř, že existuje `docs/navrhy/uvodni-stranka-2027-01.png` a `docs/marketing-t53.md` (když ne, zastav se a napiš to). Ověř `git check-ignore -v .env.local`, commitni (včetně návrhu a rozpracované změny v `docs/plan.md`), pushni a napiš uživateli česky, kolik položek přibylo a že může spustit `caffeinate -i bash scripts/noc.sh --bez-zastavek`. První poběží 38.0.
