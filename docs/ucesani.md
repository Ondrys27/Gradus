# Učesání Gradusu (36.10) — návrh, nic se nemění

Váša má pocit, že je Gradus zahlcený. Tohle je průchod aplikací očima dvou
lidí, kteří ji vidí poprvé, a seznam návrhů seřazený od největšího efektu.
O každém rozhodne Ondřej; v kódu se zatím nic neměnilo.

**Jak se procházelo.** Dva čerstvé účty (e2e-…@gradus.local, po průchodu
smazané) na 1440 a 390 px, čeština, tmavý vzhled:

- **Majitel** — podnikatel s jednou firmou, bez zaměstnanců, nástrojový
  režim (`owner-*`), a totéž v herním režimu na úrovni 1 (`game-*`).
- **Pracovník na cold calling** — šablona práv „Cold caller“: jen Cold
  Calling (zobrazit, volat), vlastní úkoly, Správa firmy (svá větev)
  (`worker-*`).

Snímky jsou v `docs/ucesani/` a dělá je `bun scripts/ucesani-shots.ts
[owner|game|worker] [název]` nad běžícím dev serverem. Odhad práce:
**S** = do půl dne, **M** = 1–2 dny, **L** = 3 a víc dní (včetně e2e a snímků
widgetů). Efekt: kolik věcí zmizí z první obrazovky nového člověka a kolika
lidí se to týká.

---

## Co nový člověk vidí (čísla)

| Co | Majitel bez zaměstnanců | Pracovník na cold calling |
|---|---|---|
| Položek v levém menu | 12 ve 4 skupinách | 7 (Přehled, Úkoly, Cold Calling, Poznámky, Správa firmy, Zprávy, Odměny) |
| Widgetů na prázdném Přehledu | 13 (z toho 11 ukazuje nulu nebo pomlčku) + záložky přehledů „+“ a „Upravit“ | 6 |
| Stránek nastavení | 10 skupin, ~42 karet, ~60 hledatelných položek | 8 skupin |
| Záložek ve Financích | 6 (Měsíc · Transakce · Automatické platby · Faktury · Nabídky · Přehled) | — |
| Záložek ve Správě firmy | 5 (Lidé · Skupiny · Odměny a výplaty · Aktivita · Přehledy), i když je ve firmě sám | 2 |
| Štítků tabulek nad Kontakty / Cold Callingem | 8 / 7 + hledání + Filtr · Sloupce · Moje · Nepřidělené · Bez kontaktu 30+ dní + řazení | 7 + totéž |
| Polí v dialogu Nový kontakt / Nová událost / Nový milník | 8 / 8 / 6 (pravidlo z 30.9 říká nejvýš 5) | — |
| Cest, jak založit úkol / kontakt / obchod | 6 / 10 / 7 | — |
| Cest, jak spustit průvodce nebo tutoriál | 7 | — |
| Věcí, které v prvním týdnu samy vyskočí | 8 druhů (průvodce 9 kroků, volba tutoriálu, představení Poznámek, nabídka ukázky v každé sekci, souhrn dne, karta Claude, pruh Přidat na plochu, proaktivní Grady) | 4 |

Hlavní dojem: **všechno je vidět hned**, i to, co dává smysl až s daty, s
lidmi ve firmě nebo po měsíci používání. Žádná jednotlivá obrazovka není
špatně; dohromady jich je na první týden moc.

---

## Návrhy od největšího efektu

| # | Návrh | Efekt | Práce |
|---|---|---|---|
| 1 | Start s menšími menu: sekce se zapínají používáním | 12 → 7 položek menu (pracovník 7 → 4) | M |
| 2 | Prázdný Přehled bez nul: 13 → 5 widgetů, další přibudou s daty | nejvíc nul zmizí z první obrazovky | M |
| 3 | Firemní věci až s prvním pracovníkem | ~15 prvků na 8 obrazovkách | M |
| 4 | Finance: 3 záložky místo 6, Transakce první | 6 → 3 záložky | S–M |
| 5 | Cold Calling vs. Kontakty: jedna tabulka, pravý sloupec až s daty | polovina obrazovky Cold Callingu | M (L při sloučení) |
| 6 | Dialogy do 5 polí: kontakt, událost, milník | 22 → 10 polí napoprvé | S |
| 7 | Tři cesty k jedné věci: nechat hlavičku, prázdný stav, ⌘K a Gradyho | −12 vstupů, které dělají totéž | S |
| 8 | Nastavení: 10 skupin → 6, Práce bez formuláře faktur | 10 → 6 stránek, Práce o 2/3 kratší | M |
| 9 | První týden: jedna nabídka denně | 8 → 4 věci, co samy vyskočí | S–M |
| 10 | Texty: jedna věta na popisek, zbytek do „?“ | ~30 textů nad 150 znaků zkrácených | S |
| 11 | Pipeline bez dlaždic „Co hoří“ a Ceníků, dokud není obchod | 3 dlaždice + 1 tlačítko | S |
| 12 | Herní režim: zamčené sekce v jednom řádku | 7 zamčených řádků → 1 | S |
| 13 | Pracovník: Odměny, Správa firmy a Poznámky až když mají obsah | 7 → 4 položky | S |
| 14 | Telefon: Kontakty a Cold Calling nad obsahem, panel Více jako seznam | obsah o obrazovku výš | S |

### 1. Start s menším menu: sekce se zapínají používáním

**Co vidí.** Dvanáct sekcí ve čtyřech skupinách hned první den
(`ucesani/owner-dashboard-1440.png`, `ucesani/owner-more-panel-390.png`).
Podnikatel bez lidí nepotřebuje v prvním týdnu Správu firmy, Zprávy (chat
sám se sebou), Plánovač schůzek (má Kalendář) ani Cold Calling (má
Kontakty). V herním režimu je sedm z dvanácti položek zamčených
(`ucesani/game-dashboard-1440.png`), ale v menu stojí všechny.

**Návrh.** Nový účet začne s menu **Přehled · Úkoly · Kalendář · Kontakty ·
Pipeline · Milníky · Poznámky · Finance** (8; v herním režimu podle
odemykání). Ostatní sekce se objeví samy, když mají důvod: Správa firmy a
Zprávy s první pozvánkou, Cold Calling po prvním spuštění časovače nebo
z Kontaktů tlačítkem „Volat“, Plánovač schůzek po zapnutí v Kalendáři
(„Rezervační stránka“), Odměny pracovníkovi s prvním plánem odměn. Všechno
jde kdykoli zapnout v Nastavení → Vzhled → Menu (to už existuje:
`nav_prefs.hidden`) a najít přes ⌘K. Technicky je to výchozí hodnota
`nav_prefs` pro nový účet + pravidlo „ukaž, když sekce má data“ podobné
`grant_used_sections`. Adresy se nemění, stávající účty se nemění.

**Dopad.** Menu na počítači 12 → 8, na telefonu panel Více 7 → 3 dlaždice.
Pracovník místo 7 položek 4 (viz #13). Riziko: člověk, který Cold Calling
hledá, ho nenajde v menu; proto tlačítko „Volat“ v Kontaktech a ⌘K.

**Práce.** M: výchozí `nav_prefs`, pravidla zobrazení, úprava e2e 30.9
(menu) a tutoriálu (kroky, které sekci ukazují, ji musí umět zapnout).

### 2. Prázdný Přehled bez nul

**Co vidí.** Třináct widgetů, jedenáct z nich ukazuje 0, „—“ nebo „Zatím
nic“: Čeká na tebe 0, Splněné úkoly –, Úkoly po termínu 0, Co hoří 0 · 0 · 0,
Pipeline 0, Finance měsíce 0 Kč, Úspěšnost –, Cold Calling 0 min, Nové
kontakty 0 (`ucesani/owner-dashboard-full-1440.png`). Nad tím záložky
přehledů s „+“ a tlačítko Upravit. Na telefonu je první obrazovka jen nadpis
a karta Dnes (`ucesani/owner-dashboard-390.png`).

**Návrh.** Výchozí rozložení pro účet bez dat: **Dnes · Milníky a postup ·
Grady · Rychlé akce** (+ Úroveň v herním režimu). `systemDefault()` v
`features/dashboard/widgets/defaults.ts` už filtruje podle oboru a práv;
přidat filtr „má data“: Pipeline a Co hoří až s prvním obchodem, Finance
měsíce s první transakcí, Cold Calling s prvním úsekem časovače, Nové
kontakty s prvním kontaktem, Úspěšnost po 90 dnech. Widget se přidá sám
(jako dnes „Doporučené“ v galerii), uživatel si ho může odebrat. Záložky
přehledů a „+“ ukázat až od druhého přehledu nebo jen v režimu Upravit.

**Dopad.** První obrazovka nového účtu má 4–5 karet, všechny s obsahem nebo
jasnou akcí. Totéž pro firemní výchozí přehledy pracovníků.

**Práce.** M: pravidlo v `defaults.ts` + dotaz na počty (jeden RPC), snímky
widgetů (`widgets-snapshots.test.ts`), e2e přehledu.

### 3. Firemní věci až s prvním pracovníkem

**Co vidí** majitel, který je ve firmě sám:

- Správa firmy: 5 záložek a panel „Propojené aplikace ve firmě“ nad prázdným
  stavem „Ve firmě jsi zatím sám“ (`ucesani/owner-company-1440.png`);
  záložka Odměny a výplaty se čtyřmi dlaždicemi 0 Kč, tabulkou „Ty — Bez
  plánu se ti nic nepočítá“, přepínačem „Zobrazit i bývalé“ a Historií výplat
  s Export CSV (`ucesani/owner-company-rewards-1440.png`).
- Kalendář: panel Kalendáře s „Lidé: Zatím nevidíš ničí kalendář“, „Požádat
  o sdílení kalendáře“ a „Najít společný čas“ (`ucesani/owner-calendar-1440.png`).
- Kontakty a Cold Calling: štítky **Moje** a **Nepřidělené** (36.1; bez lidí
  je všechno moje) (`ucesani/owner-contacts-1440.png`).
- Nastavení → Účet: Firma (název a logo „Tvoji pracovníci ho uvidí v
  přepínači firem“), Jak tě najdou (krátké ID + QR, uživatelské jméno
  podruhé) (`ucesani/owner-settings-account-1440.png`).
- Nastavení → Práce: „Komu jdou schůzky z volání“, „Volající smí typ změnit“
  (`ucesani/owner-settings-work-1440.png`); Nastavení → Kalendář: Sdílení,
  „Vidím obsazenost svých lidí“ (`ucesani/owner-settings-calendar-1440.png`);
  Nastavení → Grady: blok Zprávy (e-mail a zvuk nové zprávy)
  (`ucesani/owner-settings-grady-1440.png`).
- Dialog úkolu: pole Kdo s jedinou volbou „Já“ (`ucesani/owner-task-new-1440.png`).

**Návrh.** Jeden příznak `hasTeam` (firma má aspoň jednoho aktivního nebo
pozvaného pracovníka; `company_tree()` ho umí) a podle něj: Správa firmy bez
záložek, jen prázdný stav a Pozvat; panel Propojené aplikace ve firmě,
sdílení kalendáře, Moje / Nepřidělené, Kdo v úkolu, Firma v Účtu, nastavení
volajících a Zprávy v Nastavení skryté. Vše se objeví s první pozvánkou.
Je to totéž pravidlo, které už dělá Plánovač („Všichni“ jen majitel) a
Kalendář (přepínač Odebírané kalendáře jen když nějaký je).

**Dopad.** Asi 15 prvků na 8 obrazovkách zmizí všem, kdo podnikají sami
(podle Váši většina cílovky). Nic se nemaže, jen se nekreslí.

**Práce.** M: příznak v `useWorkspace()`, podmínky v 8 komponentách, e2e
Správy firmy (30.2, 36.7) počítá se záložkami hned.

### 4. Finance: tři záložky místo šesti, Transakce první

**Co vidí.** Výchozí záložka Měsíc chce „Založit prosinec“ (plán cash flow
po týdnech), tedy první obrazovka Financí je prázdný plánovací nástroj
(`ucesani/owner-finance-month-1440.png`). Záložka Nabídky říká „Nabídku
vytvoříš v detailu obchodu v Pipeline“ (`ucesani/owner-finance-offers-1440.png`):
je to seznam věcí, které vznikají jinde. Automatické platby jsou
podmnožina transakcí.

**Návrh.** Výchozí záložka **Transakce**, vedle **Faktury** a **Přehled**.
Měsíc (plán) a Automatické platby za „⋯ Další“ nebo jako modul Plán cash
flow (viz `cenik-strategie.md`), zapnutý až na vyžádání; po zapnutí se
Měsíc vrátí na první místo, protože pro toho, kdo plánuje, je to hlavní
pohled. Nabídky nechat jen v Pipeline (filtr nebo záložka nad tabulí;
Pipeline už má tlačítko Ceníky, patří k sobě).

**Dopad.** 6 → 3 záložky, první obrazovka Financí je „Přidej příjem nebo
výdaj“, což je to, co nový podnikatel čeká.

**Práce.** S pro pořadí a skrytí, M s modulem (pamatovaná volba v
`user_settings`, přesun Nabídek do Pipeline).

### 5. Cold Calling vs. Kontakty

**Co vidí.** Obě sekce mají stejný přepínač tabulek, hledání, Filtr,
Sloupce, Moje, Nepřidělené, Bez kontaktu 30+ dní a řazení (sdílené
komponenty `TableSwitcher`, `ContactViewBar`). Cold Calling k tomu přidá
pravý sloupec: časovač, Statistiky se dvěma prázdnými grafy, Nejlepší čas
pro volání („V zemi Česko je zatím jen 38 hovorů“), Nejlepší obory („Zatím
nemáš žádné vygenerované kontakty“) a nahoře čtyřřádkové upozornění na
pracovní dobu (`ucesani/owner-cold-calling-full-1440.png`). Na telefonu je
seznam lidí až pod časovačem a statistikami
(`ucesani/worker-cold-calling-390.png`). Prázdný stav posílá do Kontaktů i
pracovníka, který Kontakty v menu nemá (`ucesani/worker-cold-calling-full-1440.png`).

**Návrh.** Dvě možnosti:

- **Menší (M):** Cold Calling zůstane sekcí, ale pravý sloupec má jen
  časovač; Statistiky, Nejlepší čas a Nejlepší obory se ukážou, až je z
  čeho počítat (první úsek časovače / 200 hovorů v zemi / vygenerované
  kontakty), do té doby jedna věta „Statistiky se objeví po prvním dni
  volání“. Upozornění na pracovní dobu zkrátit na jednu větu (#10). Prázdný
  stav pracovníka bez Kontaktů: „Majitel ti zatím nepřidělil nikoho k
  zavolání“, bez tlačítka.
- **Větší (L):** Cold Calling jako **režim Kontaktů** („Volat“ v hlavičce
  Kontaktů spustí časovač a otevře panel volání u řádku), jedna sekce
  místo dvou. Pracovník s právem jen volat vidí Kontakty v režimu volání.
  Mění adresy, tutoriál, práva v katalogu (zůstala by stejná, jen jinak
  pojmenovaná) a e2e 05/11. Spíš po spuštění.

**Dopad.** Polovina obrazovky Cold Callingu je dnes prázdná data; po
úpravě je první obrazovka seznam lidí a tlačítko Spustit.

**Práce.** M (menší), L (sloučení).

### 6. Dialogy do pěti polí

**Co vidí.** Nový kontakt 8 polí (Firma, Jméno, Příjmení, Telefon, E-mail,
Web, Adresa, Město) (`ucesani/owner-contact-new-1440.png`); Nová událost 8
(Název, typ, Celý den, Začátek, Konec, Kontakt, Obchod, Popis), na 1440 px
se nevejde do okna (`ucesani/owner-calendar-new-1440.png`); Nový milník 6
(Název, Popis, Kategorie, Cílové datum, Štítek, Odměna)
(`ucesani/owner-milestone-new-1440.png`). Nový obchod má 6 (Částka a Měna
jsou dvě pole) (`ucesani/owner-deal-new-1440.png`). Jen Nový úkol drží
pravidlo z 30.9: 5 polí a „Přidat popis“ (`ucesani/owner-task-new-1440.png`).

**Návrh.** Stejný vzor jako u úkolu:

- Kontakt: **Firma nebo jméno** (jedno pole, rozdělí se až v detailu),
  **Telefon**, **E-mail** + „Přidat adresu, web…“ (Jméno/Příjmení, Web,
  Adresa, Město). Enter uloží.
- Událost: **Název**, typ, **Začátek** (datum + čas), **Trvání** (30 / 60 /
  vlastní místo pole Konec) + „Přidat kontakt, obchod, popis“. Celý den jako
  čip u typu Termín.
- Milník: **Název**, **Cílové datum** + „Přidat popis, štítek, odměnu“;
  Kategorie Pracovní / Osobní jako čip.
- Obchod: Částka s měnou v jednom poli (měna z nastavení, změna za klikem),
  Fáze jen když není výchozí (přidává se do fáze, odkud člověk klikl).

**Dopad.** 22 → 10 polí napoprvé; první kontakt a první schůzka jsou tři
pole a Enter.

**Práce.** S na dialog (4 × S), e2e 04/06/07 počítají s poli.

### 7. Tři cesty k jedné věci

**Co vidí.** Počet míst, odkud jde jedna věc udělat (jen rozhraní, bez
Gradyho nástrojů a MCP):

| Věc | Kudy | Kolik |
|---|---|---|
| Nový úkol | hlavička Úkolů, prázdný stav, odkaz „Nový úkol“ v widgetu Dnes, Rychlé akce, detail obchodu, detail kontaktu, zkratka PWA | 7 |
| Nový kontakt | hlavička, prázdný stav, ⌘K (+ „založit ‚jméno‘“), Rychlé akce, widget Nové kontakty, zkratka PWA, průvodce, import, generování, vložené založení v obchodu a události, „uložit do kontaktu“ na faktuře | 10+ |
| Nový obchod | hlavička, prázdný stav, „+“ v každé fázi, Rychlé akce, ⌘K, z kontaktu, z Cold Callingu (přesun do tabulky) | 7 |
| Nová událost | hlavička, klik do dne, Rychlé akce, ⌘K, „Naplánovat schůzku“ z obchodu, kontaktu a přesunu v Cold Callingu | 6 |
| Spustit ukázku / tutoriál | volba po onboardingu, Nastavení → Grady, ikona v hlavičce panelu Gradyho, „?“ v horní liště, nabídka při první návštěvě sekce, „Nevíš si rady?“, karta pokračování | 7 |
| Nahlásit problém | nabídka u avatara, panel Více, ⌘⇧B, hlavička panelu Gradyho, v odpovědi Gradyho | 5 |
| Otevřít Gradyho | tlačítko vpravo dole, widget Grady, `?grady=open`, karty průvodce, proaktivní bublina | 5 |
| Propojené aplikace | Nastavení → Propojené aplikace, Správa firmy → Lidé (panel), krok průvodce, karta na Přehledu | 4 |

**Návrh.** Pravidlo: **hlavička sekce, prázdný stav, ⌘K a Grady**; detail
záznamu smí založit jen to, co k němu patří (úkol u obchodu). Vyškrtnout:
widget Rychlé akce z výchozího přehledu (dělá totéž co ⌘K a hlavičky; v
galerii zůstane), odkaz „Nový úkol“ ve widgetu Dnes (hned vedle je Úkoly),
ikonu tutoriálu z hlavičky Gradyho (je v „?“ a v Nastavení), Nahlásit
problém z panelu Více a z hlavičky Gradyho (zůstane u avatara a ⌘⇧B),
panel Propojené aplikace ve firmě ze Správy firmy (patří do Nastavení →
Propojené aplikace jako karta „Ve firmě“, viz #3). „+“ u každé fáze pipeline
nechat: je to jediná cesta „obchod rovnou do téhle fáze“.

**Dopad.** O 12 vstupů méně, hlavně na Přehledu a v chromu aplikace;
člověk má pro každou věc jedno místo a jednu klávesu.

**Práce.** S.

### 8. Nastavení: 10 skupin → 6, Práce bez faktur

**Co vidí.** Rozcestník s 10 skupinami (`ucesani/owner-settings-1440.png`).
Práce je nejdelší stránka aplikace: režim hry, pipeline, Cold Calling (včetně
dvou firemních voleb) a celý formulář dodavatele faktur (12 polí, ARES, účet,
patička), pod ním Nabídky (`ucesani/owner-settings-work-1440.png`). Tentýž
formulář přitom má průvodce „Než vystavíš první fakturu“ při první faktuře.
Účet má uživatelské jméno dvakrát (Profil a Jak tě najdou) a krátké ID s QR
(`ucesani/owner-settings-account-1440.png`). Vzhled má 6 témat + Vytvořit
vlastní + Importovat od kolegy, Vzhled během dne, Zvuk, Pohyb, celé Menu,
Region a formáty a Živou ukázku na jedné stránce
(`ucesani/owner-settings-appearance-1440.png`). Kalendář má Google
(„připravujeme“), Apple, Sdílení, Odběr přes odkaz s formulářem rovnou
otevřeným a Odkaz pro odběr (`ucesani/owner-settings-calendar-1440.png`).

**Návrh.**

| Dnes | Potom |
|---|---|
| Účet | **Účet** (Profil, Přihlášení, Jazyk; Firma a Jak tě najdou až s `hasTeam`, uživatelské jméno jednou) |
| Předplatné | **Předplatné** |
| Grady, Oznámení | **Grady a oznámení** (Sám od sebe, E-maily; Zprávy až s `hasTeam`; Tutoriál jen tlačítko) |
| Vzhled a formáty | **Vzhled** (Téma, Zvuk, Region a formáty; Menu, Pohyb, Vzhled během dne, vlastní téma, Živá ukázka za „Další možnosti“) |
| Práce, Kalendář | **Práce** (Hra, Pipeline, Cold Calling, Kalendář — sdílení a odběry; „Faktury“ jen odkaz na Finance → Faktury → Údaje dodavatele; Nabídky odkaz do Pipeline) |
| Propojené aplikace, Gradus jako aplikace, Soukromí a data | **Aplikace a data** (Claude, Přidat na plochu, Online stav, Tvoje data, Smazání účtu) |

Formulář dodavatele faktur přesunout k fakturám (Finance → Faktury → ⋯ →
Údaje dodavatele), kde ho průvodce už dnes otevírá; v Nastavení zůstane
odkaz. Odběr kalendáře přes odkaz nemít rozbalený formulář, ale tlačítko
„Přidat kalendář“. Google Kalendář „připravujeme“ nekreslit, dokud není.

**Dopad.** 10 → 6 stránek, Práce z ~2 500 px na ~800 px; hledání v
nastavení a ⌘K dál najdou všechno (položky `SETTINGS_ITEMS` zůstávají).

**Práce.** M: `features/settings/groups.ts`, přesun karty faktur, přesměrování
starých adres (`/app/nastaveni/oznameni` → `grady`…), help-index, e2e 31.x.

### 9. První týden: jedna nabídka denně

**Co vidí** majitel v prvním týdnu (pořadí podle kódu, viz
`features/onboarding`, `features/tutorial`, `components/grady`,
`features/pwa`, `features/mcp/connect-nudge.ts`): průvodce o 9 krocích
(včetně kroku Propojit s Claudem z 36.9), hned po něm volba „Jak chceš
začít?“, pak oslava, po ní představení Poznámek, při první návštěvě každé
sekce nabídka „Mám ti ji ukázat?“, druhý den souhrn dne od Gradyho + karta
Propoj Gradus s Claudem na Přehledu, třetí den na telefonu pruh „Přidej si
Gradus na plochu“ a každých 6 hodin může přiletět Grady s návrhem (lišta
zkušebky je jen v posledních 3 dnech, ta v prvním týdnu neruší). Pracovník: volba tutoriálu, nabídky v sekcích, souhrn,
Grady.

**Návrh.** Rozpočet: **nejvýš jedna nevyžádaná věc denně** (souhrn dne se
nepočítá, přichází na první příchod a je to obsah). Pořadí: den 1 průvodce
+ volba tutoriálu (Claude jako poslední krok průvodce s „Teď ne“ zůstává,
ale karta na Přehledu až den 7 a jen když člověk krok přeskočil); den 2
souhrn dne; představení Poznámek sloučit do rychlé ukázky (má krok Poznámky)
a jinak ho nedávat; nabídku ukázky v sekci jen při první návštěvě sekce,
ne po 30 s nečinnosti („Nevíš si rady?“ nechat jen v „?“); pruh Přidat na
plochu až po souhrnu dne, ne ve stejný den jako karta Claude.

**Dopad.** 8 → 4 druhy věcí, které samy vyskočí; první týden má rytmus
místo náporu. Netýká se obsahu Gradyho, jen kdy se objeví.

**Práce.** S–M: jeden „rozpočet nabídek“ v `localStorage` + `profiles`
(podobný `offer.ts` z PWA), úprava 5 míst, Vitest na pravidla.

### 10. Texty: jedna věta na popisek

**Co vidí.** V `cs.json` je mimo marketing, administraci a tutoriál 96
textů delších než 140 znaků; většina jsou věty se skloňováním (v pořádku),
ale ~30 jsou popisky pod nadpisem nebo nápověda, které člověk čte na každé
návštěvě:

| Klíč | Znaků | Kde | Návrh |
|---|---|---|---|
| `grady.callWindow.closed.*` (upozornění skládané ze tří vět) | ~190 | nad Cold Callingem, nástěnka | „Teď je po pracovní době, lidé to většinou nezvedají. Zkus to v 8:00.“ |
| `coldCalling.timer.idleHint` („Sám se zastaví po 15 minutách…“) | 93 | pod časovačem, pořád | ukázat jen jednou po prvním spuštění |
| `scheduler.editor.video.help` | 354 | editor typu schůzky | do „?“ u pole; v poli jen „Trvalý odkaz = stejná místnost pro všechny“ |
| `milestones.tasks.move.listInstructions` / `mapInstructions` | 277 / 236 | nad seznamem a mapou úkolů | jedna věta + klávesy do „?“ |
| `finance.plan.help` | 254 | pod tabulkou plánu | tři krátké body za „Jak se zadává“ |
| `contacts.emailLookup.legal` | 225 | pruh v Kontaktech | jedna věta + odkaz na podmínky |
| `subscription.workers.rule` | 204 | Předplatné | jen s `hasTeam` |
| `settings.menu.description` | 198 | Vzhled → Menu | „Připni, skryj nebo přesuň sekce. Lišta na telefonu bere první čtyři.“ |
| `settings.calendar.subscriptionsHint` | 196 | Nastavení → Kalendář | „Vlož tajnou adresu iCal. Ukládáme jen obsazené časy.“ |
| `feedback.autoAttached` | 193 | dialog hlášení | „Přiložíme adresu stránky, prohlížeč a poslední chyby. Nic z tvých dat.“ |
| `settings.grady.proactiveHint`, `tutorial.guide.settings.hint`, `settings.chat.emailHint` (tři řádky každý) | 97–128 | Nastavení → Grady | jedna věta každý |
| `dashboard.summary.empty` („…Dobrá chvíle oslovit pár nových kontaktů.“), `dashboard.widgets.today.emptyHint` („…krok v milníku“) | 66 / 42 | Přehled pracovníka bez Kontaktů a bez Milníků | věta podle práv, nebo jen „Dnes na tebe nic nečeká.“ |
| Podtitulky sekcí | ok | — | nechat, jsou jednovětné |

**Návrh.** Pravidlo do CLAUDE.md: popisek pod nadpisem nejvýš jedna věta
(~90 znaků); návod s klávesami a výjimkami patří do „?“ (průvodce 30.8 už
má „Všechno o této sekci“). Nápověda, která je pravdivá jen jednou (časovač,
první faktura), se ukáže jednou.

**Dopad.** Každá obrazovka o 1–3 řádky kratší, hlavně na telefonu.

**Práce.** S: jen překlady a pár podmínek; žádná logika.

### 11. Pipeline bez „Co hoří“ a Ceníků, dokud není obchod

**Co vidí.** Tři zelené dlaždice 0 · 0 · 0 „V pořádku“ nad prázdným stavem
„Zatím žádné obchody“ a pod ním 6 prázdných sloupců; v hlavičce vedle Nový
obchod ještě Ceníky (36.3) a ⋯ (`ucesani/owner-pipeline-1440.png`).

**Návrh.** Dlaždice až s prvním obchodem (nástěnka totéž, viz #2). Ceníky
do ⋯ a do editoru nabídky (tam se používají); v hlavičce zůstane jedna
hlavní akce, jak říká pravidlo z 30.9. Prázdný stav místo šesti sloupců:
sloupce se vykreslí až s prvním obchodem, nebo jen první tři.

**Dopad.** Prázdná Pipeline = nadpis, jedna věta, jedno tlačítko.

**Práce.** S.

### 12. Herní režim: zamčené sekce v jednom řádku

**Co vidí.** Na úrovni 1 je v menu 7 zamčených položek se zámkem
(`ucesani/game-dashboard-1440.png`, `ucesani/game-more-panel-390.png`); na
telefonu je ve spodní liště Pipeline i Kalendář zamčené.

**Návrh.** Zamčené sekce sbalit do jednoho řádku „Odemkneš milníky · 7“
(rozbalí seznam s tím, který milník co odemkne), spodní lišta bere první
čtyři odemčené. Stejně v panelu Více.

**Dopad.** Herní účet začíná se 4 položkami v menu místo 11; zámek zůstává
viditelná motivace, ale ne jako 7 šedých řádků.

**Práce.** S (sidebar, bottom-nav, `use-nav.ts`), e2e 03 (odemykání).

### 13. Pracovník: menu podle toho, co má obsah

**Co vidí** pracovník na cold calling: Přehled, Úkoly, Cold Calling,
Poznámky, Správa firmy, Zprávy, Odměny (`ucesani/worker-dashboard-full-1440.png`).
Správa firmy je jeho větev o jednom člověku s filtrem „Aktivní a pozvaní“,
přepínačem Seznam / Mapa a záložkou Aktivita (`ucesani/worker-company-1440.png`).
Odměny ukazují 0 Kč bez plánu odměn. Nastavení má 8 skupin včetně Kalendáře
(odběry iCal) a Propojených aplikací (`ucesani/worker-settings-1440.png`).
Rychlé akce na Přehledu mají jen Nový úkol; prázdný stav Cold Callingu ho
posílá do Kontaktů, které nemá.

**Návrh.** Pracovník začíná s **Přehled · Úkoly · Cold Calling (nebo co mu
majitel otevřel) · Zprávy**. Odměny až když má plán odměn nebo první odměnu;
Správa firmy až když má pod sebou někoho (do té doby jeho profil v nabídce
u avatara); Poznámky až když mu někdo něco sdílí nebo si je zapne. Nastavení
pracovníka: Účet, Grady, Vzhled, Aplikace a data (Kalendář a Propojené
aplikace jen s právem `integrations: mcp` a `scheduler: own`). Prázdný stav
Cold Callingu podle práv (#5). Přehled pracovníka bez Co hoří a Pipeline, když
pipeline nevidí (dnes už vypadávají, ok).

**Dopad.** 7 → 4 položky v menu, 8 → 4 skupiny nastavení; nic, co mu říká
0 Kč nebo „jsi tu sám“.

**Práce.** S (navItemsFor + settings groups podle práv a obsahu).

### 14. Telefon: ovládání nad obsahem

**Co vidí.** Kontakty na 390 px: ⋯ + Nový kontakt, řádek štítků tabulek
(posouvá se do strany), hledání, Filtr · Sloupce · Moje · Nepřidělené · Bez
kontaktu 30+ dní (dva řádky), „Zobrazeno 0 z 0“, řazení — a teprve pak
obsah (`ucesani/owner-contacts-390.png`). Cold Calling: upozornění (4 řádky),
časovač, statistiky s grafem, a seznam lidí až pod nimi
(`ucesani/worker-cold-calling-390.png`). Panel Více: dlaždice po dvou, 7
sekcí = 4 řádky + skupinové nadpisy, Profil a Nastavení až po posunu
(`ucesani/owner-more-panel-390.png`).

**Návrh.** Na telefonu jeden řádek: hledání s ikonou Filtr (otevře panel se
štítky, Moje, Nepřidělené, Bez kontaktu, řazení), tabulky jako jeden
rozbalovací prvek „Neoslovení klienti ▾“. Cold Calling na telefonu: časovač
jako přilepená lišta nahoře (čas + Spustit), statistiky za záložkou. Panel
Více jako prostý seznam řádků (ikona + název), ne mřížka dlaždic.

**Dopad.** Obsah o celou obrazovku výš; na telefonu to je hlavní stížnost
„zahlcené“.

**Práce.** S–M (hlavně `ContactViewBar` a `BottomNav`).

---

## Co nechat, jak je

Věci, které při průchodu fungovaly a učesání by je nemělo rozbít:

- Jedna hlavní akce v hlavičce a ⋯ (30.9), prázdné stavy s „Rychlá ukázka ·
  1–2 min“ — ano, jen je dotáhnout i do Pipeline (Ceníky) a Financí.
- Dialog úkolu (5 polí, Enter uloží) je vzor pro ostatní dialogy.
- Menu ve skupinách a Nastavení → Vzhled → Menu: mechanismus na #1 a #13 už
  existuje, stačí jiné výchozí hodnoty.
- Grady vpravo dole, „?“ v liště, ⌘K: tři vstupy, které stačí.
- Plánovač schůzek má dobrou úvodní kartu „Tři věci a rezervační stránka je
  hotová“; jen nemusí být sekce od prvního dne (#1, modul).

## Otázky pro Ondřeje

1. **Start s menším menu (#1):** sekce zapínat používáním, nebo nechat
   všech 12 a jen přeskládat? Co s tutoriálem, který dnes ukazuje všechny?
2. **Cold Calling (#5):** samostatná sekce s menším pravým sloupcem, nebo
   režim Kontaktů? Druhé je čistší a odpovídá tomu, že obě sekce čtou tytéž
   tabulky, ale mění adresy a e2e.
3. **Claude v prvním přihlášení (36.9 vs. #9):** krok v průvodci zůstává?
   Pro Vášu je propojení nejsilnější věc, pro nového člověka je to desátý
   dialog prvního dne. Návrh: krok ano, karta na Přehledu až den 7.
4. **Moduly (`cenik-strategie.md`):** co z toho, co se schová, má být
   placené, a co jen vypnuté do kliknutí.

## Doporučené pořadí

1. Před spuštěním (do 1. 12.): #2, #3, #6, #7, #10, #11, #12, #13 — samé S a
   M, bez změny adres a dat, dohromady ~6–8 dní.
2. Hned po spuštění: #1, #4, #8, #9, #14 — mění výchozí hodnoty a strukturu
   nastavení, chtějí e2e a druhý pohled testerů, ~8–10 dní.
3. Později, s moduly: #5 (sloučení Cold Callingu), Plán cash flow a
   Plánovač jako moduly.
