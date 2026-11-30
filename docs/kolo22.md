# Po hovoru s Vášou 30. 11.: práva, menu, zprávy, odměna majitele, FAQ, instalace na plochu — kolo 22

Instrukce pro Claude Code. Proveď kroky 1 až 3 přesně a doslova. Obsah k vložení je vždy mezi řádky `=== ZAČÁTEK` a `=== KONEC`. Prompty samotné neprováděj — provedou se příkazem `/pokracuj` (nebo nočním během `scripts/noc.sh`).

---

## Krok 1 — Do `docs/plan.md` přidej tohle PŘED sekci `## Odloženo` (když tam není, na konec)

=== ZAČÁTEK

---

# FÁZE 32 — Po hovoru s Vášou 30. 11.

*Váša už Gradus používá s Honzíkem a přidává dalšího člověka. Všechno v této fázi vychází z toho, na co při skutečné práci narazil. Tarify se dál neřeší. Migrace jen přidávací, texty do en.json i cs.json, Vitest + E2E, doplnit CLAUDE.md, docs/funkce.md, ui-map průvodce a katalog operací.*

## Prompt 32.1 — Práva, která jsou jasná napoprvé · **Opus 5.5**

```
Váša povolil pracovníkovi sekci Milníky, ale pracovník milníky
neviděl: pod sekcí je ještě jemné právo, které zůstalo vypnuté
(„Milníky 0 z 1"). Musel to hledat. Netrpělivý uživatel to vzdá.

1. PRAVIDLO: zapnutí sekce = všechno v ní. Přepínač sekce má tři
   polohy: Vypnuto · Vše · Vybrané. Klik na přepínač sekce zapne
   VŠECHNA jemná práva sekce (stav „Vše", bez nutnosti cokoli
   rozklikávat) a pracovník sekci hned vidí a může v ní všechno,
   co katalog pro sekci nabízí. „Vybrané" se nastaví samo, když
   uživatel některé jemné právo vypne; počítadlo „3 z 5" jen ve
   stavu Vybrané. Stav „zapnutá sekce s 0 právy" nesmí existovat:
   najdi, proč vznikl (výchozí hodnoty při zapnutí? šablona?
   migrace 19.3?), oprav příčinu a migrací oprav existující
   řádky, kde je sekce povolená a jemná práva prázdná (→ Vše).
   Nahoře editoru dvě velká tlačítka: „Všechno" (celá aplikace
   kromě věcí jen pro majitele) a „Vybrat podle šablony".
   Dole lidské shrnutí: „Honza uvidí: Milníky (vše), Kontakty
   (jen číst)… Neuvidí: Finance, Správa firmy."
   „Zobrazit jako Honza": náhled aplikace očima pracovníka
   (jen čtení, zřetelný pruh nahoře) — majitel si ověří, co
   pracovník opravdu vidí.
2. ROZSAH DAT. Nová jemná práva, která omezují, KTERÉ záznamy
   pracovník vidí, ne jen co s nimi smí:
   - Cold Calling a Kontakty: „Které tabulky vidí" — vše nebo
     vybrané tabulky (např. jen Neoslovení a Nezvedá), zvlášť
     „kam smí přesouvat"; kontakt, který pracovník přesune do
     tabulky, kterou nevidí, mu zmizí s potvrzením „přesunuto".
     Volitelně „jen kontakty přiřazené jemu".
   - Pipeline: vše / jen jeho obchody (už existuje — sjednoť
     ovládání), vybrané fáze.
   - Úkoly, kalendář: vše / jen jeho (sjednoť).
   Vynucené v RLS a serverových dotazech (ne jen v rozhraní),
   platí i pro hledání, Gradyho, MCP, widgety, exporty a zprávy
   s odkazy na záznamy. Šablona „Cold caller": vidí jen tabulky
   Neoslovení, Nezvedá, Ozvat se; přesouvat smí kamkoli.
3. PROSTŘEDÍ PRACOVNÍKA. V dashboardu pracovníka (Správa firmy)
   záložka „Jeho prostředí": majitel mu poskládá přehled
   z widgetů (už jde — přesuň sem i odkaz) a menu (pořadí,
   skryté položky; viz 32.2) jako výchozí; pracovník si pak
   může upravit sám.
4. Průvodce: když pracovník otevře adresu sekce, kterou nemá,
   uvidí „K téhle části nemáš přístup. Požádat <majitele>?"
   (pošle oznámení) místo 404. Majitel dostane žádost s
   tlačítkem Povolit (zapne sekci = Vše).
E2E: zapnout sekci jedním klikem → pracovník ji hned vidí
a může vše; cold caller vidí jen povolené tabulky i přes API,
hledání a Gradyho; náhled „jako pracovník" odpovídá skutečnosti.
```

---

## Prompt 32.2 — Menu podle sebe · **Fable 5.1**

```
Menu je od 30.9 ve skupinách (kategoriích). Váša chce mít možnost
seřadit si položky po svém: nahoře Přehled, pod ním Úkoly,
Milníky, Pipeline, Zprávy, pak zbytek. Skupiny mají zůstat jako
výchozí. Nesmí to přidat nic do samotného menu — nastavuje se
jen v Nastavení. Skill frontend-design.

1. Nastavení → Vzhled → Menu: dvě volby nahoře jako přepínač
   s náhledem: „Po skupinách" (výchozí, jak je teď) a „Vlastní
   pořadí". Vlastní pořadí = jeden plochý seznam všech položek,
   přetažením se řadí, okem se skrývají; volitelně jde vložit
   vlastní oddělovač s názvem („Denně", „Občas") a přetáhnout
   ho kamkoli — tím si člověk udělá vlastní skupiny, když chce,
   a nemusí, když nechce. V režimu Po skupinách jde měnit pořadí
   položek uvnitř skupin, pořadí skupin, přejmenovat skupinu
   a skrýt položku. Živý náhled menu vedle. „Obnovit výchozí".
   Ukládá se samo, platí hned, na všech zařízeních. Totéž řídí
   sbalené menu a spodní lištu na telefonu (první čtyři viditelné
   položky + Více; v nastavení zvýrazni, které čtyři to jsou).
2. Pracovník vidí jen položky, na které má právo; nově povolená
   sekce se zařadí na konec své skupiny (nebo seznamu) a jednou
   se zvýrazní tečkou. Výchozí menu pro pracovníka může nastavit
   majitel (32.1, bod 3) — pracovník si ho může změnit.
3. Průvodce (ui-map) a tutoriály hledají položky menu podle
   klíče, ne podle pozice — ověř po přeskládání.
4. Úprava jde spustit i z menu pravým tlačítkem / dlouhým
   stiskem na položce → „Upravit menu" (vede do nastavení),
   jinak v menu nic nového.
E2E: vlastní pořadí přežije odhlášení a platí na telefonu;
skrytá položka je dál dostupná přes ⌘K.
```

---

## Prompt 32.3 — Zprávy, odměna majitele, dotazník, FAQ · **Opus 5.5**

```
1. „PÍŠE…" VE ZPRÁVÁCH. Indikátor psaní v konverzaci (tři tečky
   se jménem; ve skupině „Honza a Iveta píšou…") a v seznamu
   konverzací místo poslední zprávy. Přes Realtime broadcast
   na kanálu konverzace (nic se neukládá), odeslání nejvýš
   1× za 2 s při psaní, zmizí 4 s po posledním úhozu nebo
   po odeslání; jen členům konverzace; kdo má vypnutý online
   stav, neposílá ani psaní.
2. ODMĚNA I PRO MAJITELE. V Odměnách a výplatách je majitel
   jako první řádek („Ty"): jde mu nastavit plán odměn stejnými
   pravidly (procento z obchodu, částka za schůzku…) a přidat
   ruční odměnu; u obchodu je vidět rozpad „komu co z obchodu
   patří" (pracovníci, majitel, zbytek firmě). Výplata majiteli
   se do Financí zapisuje jako „Výběr majitele" (zvlášť od
   odměn pracovníků). Výchozí: majitel plán nemá a nic se
   nemění, dokud si ho nenastaví.
3. DOTAZNÍK SPOKOJENOSTI AŽ PRO ZABĚHLÉ. Váša dostal dotazník
   při druhém otevření a zavřel ho. Dotazník a jakákoli žádost
   o názor se ukáže jen uživateli, který je účtem aspoň 30 dní,
   měl aspoň 10 dní s aktivitou za posledních 30 a skutečně
   pracoval (aspoň 5 vlastních záznamů: obchod, úkol, kontakt,
   poznámka); nejdřív 60 dní po předchozím dotazníku; nikdy
   během tutoriálu ani v prvních 2 minutách po otevření. Prahy
   v administraci → Pravidla. Uprav satisfaction-trigger a
   survey-trigger, testy.
4. FAQ Z OTÁZEK NA GRADYHO. Každá otázka do průvodce (30.8)
   i její odpověď se ukládá do guide_questions: normalizovaná
   otázka, sekce, role, jazyk, odpověď (text + kroky), počet
   položení, hodnocení palcem, zda byla z cache — bez uživatele
   a bez údajů z jeho dat (otázka se před uložením očistí od
   jmen, čísel a e-mailů pravidly). Ověř, že cache z 30.8
   opravdu funguje: stejná otázka jinými slovy trefí uloženou
   odpověď (shoda podle normalizace + podobnosti proti uloženým
   otázkám v sekci; při shodě žádné volání modelu) — test s 20
   přeformulovanými otázkami, v souhrnu podíl zásahů.
   Administrace → Produkt → Otázky uživatelů: tabulka podle
   četnosti, filtr sekce a období, u každé odpověď, úprava
   odpovědi a kroků ručně (opravená verze se pak podává všem),
   štítek „častá otázka = nejasné místo" s odkazem na sekci,
   a přepínač „Zveřejnit v nápovědě".
   Veřejná stránka /napoveda (web, CS/EN a další jazyky):
   zveřejněné otázky podle sekcí s hledáním, strukturovaná data
   FAQ pro vyhledávače; v aplikaci tatáž nápověda v nabídce
   otazníku pod polem pro otázku („Lidé se často ptají").
   Nic se nezveřejní samo — jen co administrátor zapne.
E2E: psaní ve dvou prohlížečích; odměna majitele z vyhraného
obchodu; nový účet dotazník nedostane; otázka → záznam →
zveřejnění → /napoveda.
```

---

## Prompt 32.4 — Administrace: kdo co udělal, a modely po ruce · **Opus 5.5**

```
1. LOG: KDO CO UDĚLAL. Administrace → Provoz → Audit dnes ukazuje
   akce administrátorů. Rozšiř na jeden přehled „Změny" se
   zdrojem u každého řádku:
   - Administrátor (jméno) — jako dnes,
   - Nasazení kódu: každé nasazení na produkci jako řádek s
     časem, verzí, seznamem commitů od minulého nasazení
     (zpráva, autor; commity s podpisem Co-Authored-By: Claude
     nebo autorem Claude Code označ štítkem „Claude Code",
     ostatní jménem autora) a počtem změněných souborů. Zdroj:
     při buildu vygeneruj soubor s commity od posledního tagu/
     nasazení (git log v build kroku; na Vercelu z proměnných
     VERCEL_GIT_* + uložený poslední nasazený SHA v databázi)
     a při prvním startu nové verze ho zapiš do tabulky
     deployments. Žádný přístup ke GitHub API není potřeba;
     pokud je repozitář veřejně nedostupný, odkazy na commity
     nedávej,
   - Migrace databáze: které migrace běžely s kterým nasazením,
   - Systém: cron úlohy (souhrn běhu), automatická pravidla
     (úsporný režim AI zapnut, kurzy aktualizovány),
   - Grady / MCP zásahy do nastavení aplikace (pokud nějaké).
   Filtr podle zdroje, člověka, období, hledání; u chyby v logu
   chyb odkaz „poprvé po nasazení X" a opačně u nasazení „nové
   chyby po něm: n". Widget „Poslední změny" na přehled
   administrace. Export CSV.
1b. KDO CHYBU VYVOLAL. V logu chyb (Provoz → Chyby) musí být
   u každé chyby na první pohled vidět původ:
   - „Uživatel": jméno, e-mail a firma toho, komu se stala
     (odkaz na detail uživatele); u skupiny chyb seznam všech
     zasažených lidí s počtem výskytů u každého,
   - „Interní účet": totéž se štítkem (ty, Váša, testovací),
   - „Claude Code / vývoj": chyba vznikla při vývoji nebo
     automatických testech — pozná se podle prostředí (lokální
     běh, build, E2E), účtu @gradus.local nebo hlavičky testu.
     Každý záznam chyby proto ukládá prostředí (production /
     preview / development / test), verzi nasazení a typ
     původce. Zjisti, jestli se dnes chyby z lokálního vývoje
     a E2E testů zapisují do produkčního logu (databáze je
     sdílená) — pokud ano, je to nejspíš velká část dosavadních
     záznamů: nově je označuj jako vývojové, ve výchozím pohledu
     je skryj (přepínač „Zobrazit i vývojové"), nezapočítávej je
     do odznaku, widgetu ani denního souhrnu a staré záznamy
     zpětně označ podle účtu a času,
   - „Nepřihlášený návštěvník" (web, registrace, rezervační
     stránka) se zemí a zařízením,
   - „Systém": cron úloha nebo webhook (která).
   Filtr podle původce; sloupec „Po nasazení" s odkazem na
   záznam nasazení a jeho commity (viz bod 1), takže jde dojít
   od chyby ke změně, která ji nejspíš způsobila, a k tomu,
   kdo tu změnu udělal.
2. MODELY PO RUCE. Volba modelu pro každou AI funkci už existuje
   (AI a Grady → záložka Modely), ale majitelé ji opakovaně
   nenašli. Udělej z ní samostatnou položku menu administrace
   „Modely AI" (stará adresa přesměruje), přidej ji do ⌘K
   („model", „AI model", „změnit model"), do Nápovědy a jako
   widget „Modely AI" (kolik funkcí na kterém modelu, útrata,
   tlačítko Upravit). Na stránce nahoře jednou větou, co to je,
   a tabulka funkcí s výběrem modelu u každé — zkontroluj, že
   v ní jsou VŠECHNY funkce včetně nových (guide_answer,
   meeting_notes, reward_setup, souhrn přílohy z 31.1) a že
   změna platí do minuty. Přednastavení Úsporné / Vyvážené /
   Kvalitní a „Porovnat modely" (28.9) na téže stránce.
3. Přihlášení do administrace: volba „Důvěřovat tomuto zařízení
   7 dní" při zadání kódu z aplikace (heslo se zadává dál,
   druhý faktor na důvěryhodném zařízení 7 dní ne). Výchozí
   VYPNUTO, zapíná ji jen majitel v Nastavení → Zabezpečení
   administrace; seznam důvěryhodných zařízení s odebráním;
   citlivé akce (administrátoři, zveřejnění tarifů, výplaty)
   chtějí kód vždy. Zdokumentuj v docs/admin-roles.md.
```

---

## Prompt 32.5 — Gradus na ploše telefonu a počítače · **Opus 5.5**

```
Gradus má jít přidat na plochu jako aplikace (PWA) a uživatel má
dostat návod, jak na to.

1. PWA. Web app manifest (název, krátký název, ikony z loga ve
   všech velikostech včetně maskable, barvy podle výchozího
   vzhledu, display standalone, start_url /app, zkratky: Nový
   úkol, Nový kontakt, Kalendář, Grady), apple-touch-icon a meta
   pro iOS, úvodní obrazovky pro iPhone/iPad. Service worker
   jen minimální: instalovatelnost a offline stránka „Jsi
   offline" s tlačítkem Zkusit znovu — žádné ukládání dat ani
   stránek aplikace do cache (aby nikdo neviděl stará data);
   po novém nasazení se nová verze převezme bez zaseknutí.
   Ve standalone režimu: bezpečné okraje, žádné dvojité lišty,
   odkazy ven se otevírají v prohlížeči, přihlášení drží.
2. NÁVODY. Nastavení → „Gradus jako aplikace" a stránka webu
   /aplikace: návod podle rozpoznaného zařízení a prohlížeče,
   s obrázky kroků: iPhone/iPad Safari (Sdílet → Přidat na
   plochu), iPhone Chrome, Android Chrome (tlačítko Instalovat
   přes beforeinstallprompt, jinak ⋮ → Přidat na plochu),
   Samsung Internet, Mac Safari (Soubor → Přidat do Docku),
   Chrome/Edge na počítači (ikona instalace v adresním řádku).
   Ostatní návody dostupné přepínačem. CS/EN a další jazyky.
3. NABÍDKA. Jednou, po třetím dni používání na telefonu
   (ne dřív, ne v tutoriálu): nenápadný pruh „Přidej si Gradus
   na plochu" → návod nebo přímá instalace; „Teď ne" = zeptat
   se za 30 dní, „Už nenabízet". Na počítači jen v nastavení.
   Když už běží jako nainstalovaná aplikace, nic nenabízej.
4. Oznámení v telefonu (web push) NEDĚLEJ, jen připrav místo
   v nastavení „Oznámení v telefonu — připravujeme"; přijde
   samostatně.
5. Průvodce (ui-map) a Grady umí odpovědět „jak si dám Gradus
   na plochu". Analytika: pwa_installed, pwa_prompt_shown.
   E2E: manifest validní, offline stránka, pruh se neukáže
   v nainstalované aplikaci.
```

---

## Kontrola fáze 32 · **Opus 5.5**

```
Zkontroluj fázi 32:
- práva: neexistuje povolená sekce bez práv; rozsah dat
  (tabulky, „jen jeho") vynucený v RLS i pro hledání, Gradyho,
  MCP, widgety, exporty; náhled „jako pracovník" nic nezapíše,
- menu: skrytá položka zůstává dostupná, práva mají přednost
  před uloženým pořadím,
- psaní se neukládá a nejde odebírat mimo konverzaci,
- odměna majitele se nepočítá dvakrát a zapisuje se odděleně,
- guide_questions bez osobních údajů; nic se nezveřejní bez
  administrátora; cache nevrací odpověď jiné roli s jinými právy,
- log změn: žádná tajemství z prostředí ani obsah commitů nad
  rámec zprávy; důvěryhodné zařízení nejde zneužít k obejití
  druhého faktoru u citlivých akcí,
- PWA: service worker necachuje data aplikace,
- migrace jen přidávací, bun run lint, test, build a e2e projdou.
```

=== KONEC

---

## Krok 2 — Do `docs/progress.md` vlož tyhle řádky těsně PŘED řádek začínající `- [ ] 23.4 | RUČNĚ`

=== ZAČÁTEK
- [ ] 32.1 | architect |
- [ ] 32.2 | designer |
- [ ] 32.3 | architect | env: ANTHROPIC_API_KEY
- [ ] 32.4 | architect |
- [ ] 32.5 | architect |
- [ ] K32 | reviewer |
- [ ] STOP | Konec fáze 32. Zapni pracovníkovi sekci jedním klikem a ověř přes „Zobrazit jako…", že ji vidí celou; nastav cold callerovi jen tabulku Neoslovení. Přeskládej si menu ve vlastním pořadí a zkontroluj telefon. Napiš si s Vášou a sleduj „píše…". Nastav si vlastní odměnu z obchodu. V administraci projdi Změny (nasazení a commity), Modely AI a Otázky uživatelů; jednu otázku zveřejni a otevři /napoveda. Přidej si Gradus na plochu telefonu podle návodu. Co nesedí, napiš Claude Code rovnou, pak /pokracuj.
=== KONEC

---

## Krok 3 — Dokončení

Ověř `git check-ignore -v .env.local`, commitni, pushni a napiš uživateli česky, kolik položek přibylo a že může spustit `caffeinate -i bash scripts/noc.sh --bez-zastavek`.
