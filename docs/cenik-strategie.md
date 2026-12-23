# Ceník — poznámky ze schůzky 13. 12. (jen podklad, nic se nemění)

- Srovnání: Raynet stojí kolem 2 000 Kč měsíčně, umí hlavně evidenci obchodů a používá ho hodně řemeslníků a malých firem. Váša: s nabídkami a rozdělením kontaktů (fáze 36) Gradus pokryje skoro vše, co Raynet.
- Návrh ceny: kolem 799–899 Kč za uživatele měsíčně (dřív 490 Kč / 390 Kč ročně, potom ~600 Kč + 290 Kč za dalšího).
- Model: základ, který stačí většině, a přídavné moduly za příplatek (rezervační systém ~+150 Kč, propojení s e-maily ~+100 Kč, sklad, později další). Případně balíček „vše" za vyšší cenu. Cena každého modulu podle jeho skutečných nákladů (AI, e-maily, úložiště).
- Influenceři: Iveta spravuje sítě a posílá influencerům promo kódy; jak se influencerům platí (provize z platby, jednorázově), se ještě rozhodne.
- Rozhodnutí o cenách a modulech až na konci, před spuštěním prodeje (23.4).

---

# Přídavné moduly — návrh z učesání (36.10, jen podklad)

Vychází z průchodu v `docs/ucesani.md`: co nový podnikatel bez lidí v prvním
týdnu nepotřebuje, je zároveň kandidát na modul. Cíl je heslo ze schůzky
13. 12.: **„Neplať za to, co nepotřebuješ“** — základ, který stačí většině,
a moduly podle potřeby. Ceny jsou orientační k Vášově základu 799–899 Kč
za uživatele měsíčně; rozhoduje se až na konci (23.4).

## Základ (vždy v ceně)

Přehled · Úkoly · Kalendář · Kontakty (ruční, import z CSV) · Pipeline
(obchody, fáze, Co hoří) · Milníky a mapa úkolů · Poznámky · Finance
(transakce, faktury, přehled) · Grady chat s denním souhrnem · ⌘K · Gradus
jako aplikace (PWA) · propojení s Claudem (MCP) pro majitele.

Proč tohle: je to Raynet + faktury + plán, tedy to, co podle Váši pokryje
většinu řemeslníků a malých firem. Faktury a nabídky nechat v základu —
v Česku je to první věc, kterou si podnikatel ověří, a pro generování
PDF nejsou provozní náklady.

## Kandidáti na moduly

| Modul | Co obsahuje | Pro koho | Co stojí nás (náklad) | Cena (orientačně) | Jak se zapne technicky |
|---|---|---|---|---|---|
| **Tým** (Správa firmy + Zprávy + Odměny + práva + sdílený kalendář + Všechny firmy) | pracovníci, hierarchie, skupiny, práva, chat, plán odměn a výplaty, sdílení kalendáře, firemní přehledy | firmy s aspoň jedním člověkem | Realtime, e-maily o zprávách, úložiště příloh chatu | už existuje: `included_workers` + `per_worker` v katalogu (290 Kč / 12 € za pracovníka). Modul = „první pracovník zapne Tým“; cena za sedadlo zůstává | `hasTeam` z `company_tree()`; sekce se objeví s první pozvánkou (učesání #1, #3). Žádný nový příznak |
| **Volání** (Cold Calling) | časovač, statistiky volání, nejlepší čas a obory (sdílený graf), přesuny s otázkami, denní XP | obchodníci, call centra, realitky, agentury | `call_time_stats` cron, nic drahého | +100–150 Kč / uživatel | příznak modulu v `subscriptions.add_ons` (`ADD_ON_KEYS` z 24.1, dnes jen `no_branding`); sekce v menu a `/app/cold-calling` jen s ním; RLS a práva se nemění (data jsou tytéž tabulky jako Kontakty) |
| **Hledání firem** (Generovat kontakty + Najít e-maily) | Google Places, limity denně a měsíčně, hledání e-mailů na webu firmy | kdo si buduje seznam od nuly | **Places API** (platí se za volání) + scraping e-mailů | podle spotřeby: v ceně Pro N kontaktů měsíčně, balíček navíc (+200 Kč / 300 kontaktů); nebo modul +250 Kč | limity už jsou v katalogu (`daily_contacts`, `monthly_contacts`, `email_lookups`); modul = limit 0 v základu, > 0 s modulem. Nic nového v DB |
| **Rezervace** (Plánovač schůzek + veřejná stránka + odebírané kalendáře + odkaz pro odběr) | typy schůzek, dostupnost, veřejná stránka `/s/<handle>`, držení termínu, potvrzení a připomínky e-mailem, iCal odběry oběma směry | služby (kadeřnice, koučové, poradci), obchodníci se schůzkami z webu | e-maily (Resend) za rezervaci a připomínky, cron odběrů | +150 Kč (Váša) | limit `scheduler_types` už existuje (Solo 1, jinak bez limitu); modul = 0 v základu; menu položka Plánovač až s modulem. Rezervační systém pro služby (odloženo) by na tom stál |
| **Plán cash flow** (Finance → Měsíc + Automatické platby + Vývoj kapitálu + Gradyho `cashLow`) | tabulka plánu po týdnech, přenos měsíce, import/export XLSX, graf kapitálu, upozornění na pokles pod rezervu | kdo řídí peníze dopředu (e-shopy, firmy s výdaji napřed) | nic (čisté výpočty), Grady jen pravidla | +100 Kč, nebo v ceně Pro | záložky Měsíc, Automatické platby a Přehled → graf kapitálu jen s modulem (učesání #4); `finance_plan_*` tabulky zůstávají, RLS beze změny |
| **Grady naplno** (proaktivní návrhy, hlídání příležitostí, rozbor schůzek, soubory, práce na pokyn, týdenní rozbor) | vše, co volá model mimo chat | kdo chce asistenta, ne jen chat | **Anthropic** — jediný náklad, který roste s používáním | dnes řeší `ai_calls` / `ai_files` v tarifu; nechat jako stupně tarifu, ne modul. Případně „Grady Plus“ +200 Kč = vyšší `ai_calls` a Opus pro rozbory | limity v katalogu, strážce rozpočtu (`budget.ts`) už existuje |
| **Nabídky a ceníky** (36.3, 36.4) | ceníky jako tabulka, nabídka z ceníku, PDF, veřejná stránka s přijetím, převod na fakturu | kdo prodává z ceníku (řemesla, služby) | e-mail odeslání (Resend), PDF na serveru | v základu (viz výše); kdyby bylo potřeba, +100 Kč | právo `price_lists` existuje; tlačítko Ceníky a záložka Nabídky by šly podmínit |
| **Myšlenkové mapy** (mapa úkolů, mapové poznámky, import/export MindNode a spol., návrhy větví) | — | plánovači, koučové | návrhy větví = model | nedělat modul: je to jiný pohled na úkoly a poznámky, ne funkce navíc | — |
| **Vzhledy a hra** (témata, vlastní téma, úrovně, odznaky) | — | — | nic | nedělat modul: je to motivace, ne užitek, zpoplatnění by ji zabilo | — |

## Doporučení

1. **Tři moduly, ne osm:** Tým (už vlastně existuje přes cenu za pracovníka),
   Volání + Hledání firem (jeden modul „Akvizice“, protože Cold Calling bez
   kontaktů z Google je poloviční a oba mají stejnou cílovku) a Rezervace.
   Plán cash flow nechat v Pro jako důvod pro vyšší tarif; Grady řídit
   limity volání, ne modulem.
2. **Základ 799 Kč** s Kontakty, Pipeline, fakturami, nabídkami, Grady
   chatem a Claudem. Solo (490 Kč) by pak nemusel existovat, nebo by byl
   základ bez pracovníků a bez modulů.
3. **Balíček „Vše“** = Pro + všechny moduly za cenu, která je o něco nižší
   než součet (třeba 1 290 Kč); Team = Vše + pracovníci v ceně.
4. **Technicky** je to malé: `subscriptions.add_ons` + `hasAddOn()` + limity
   v katalogu už umí zapnout funkci na účet; chybí jen: klíče modulů v
   `ADD_ON_KEYS`, podmínka v menu (`navItemsFor` / `nav_prefs`), ochrana
   serverových rout modulu (`/api/scheduler/*`, `/api/generate-contacts`,
   časovač) podle `current_plan()` a karta modulů v Nastavení → Předplatné
   (`AddOnsCard` z 24.1 to umí, zapnutí doúčtuje zbytek období). RLS a
   práva pracovníků se **nemění**: modul je vrstva nad právy, ne místo nich;
   po vypnutí modulu data zůstanou, jen se nekreslí (jako jen pro čtení po
   zkušebce). Odhad 3–5 dní na mechanismus + den na každý modul.
5. **Co se musí rozhodnout dřív než ceny:** zda sekce vypnutá modulem
   zmizí z menu úplně, nebo zůstane se štítkem „modul“ a jedním klikem na
   zapnutí (lepší pro prodej: člověk vidí, co existuje). Doporučení: zůstat
   v Nastavení → Vzhled → Menu a v ⌘K jako „Zapnout modul Rezervace“,
   v hlavním menu ne.
