# Rychlý zápis do historie obchodu a avatary více lidí — kolo 23

Instrukce pro Claude Code. Proveď kroky 1 až 3 přesně a doslova. Obsah k vložení je vždy mezi řádky `=== ZAČÁTEK` a `=== KONEC`. Prompty samotné neprováděj — provedou se příkazem `/pokracuj` (nebo nočním během `scripts/noc.sh`).

---

## Krok 1 — Do `docs/plan.md` přidej tohle PŘED sekci `## Odloženo` (když tam není, na konec)

=== ZAČÁTEK

---

# FÁZE 33 — Obchod: rychlý zápis a lidé na obchodu

## Prompt 33.1 — Rychlý zápis do historie obchodu · **Opus 5.5**

```
V historii obchodu (časová osa v detailu obchodu) chce majitel
sám zapisovat, co se s obchodem dělo — co proběhlo na schůzce,
co klient řekl do telefonu, cokoli. Musí to být nejrychlejší věc
v aplikaci: kliknout, napsat, Enter, jít dál.

1. Zjisti nejdřív, co už existuje (operace add_deal_history_entry
   pro Gradyho a MCP, tabulka historie obchodu) a postav na tom —
   žádná druhá evidence.
2. POLE PRO ZÁPIS. Nahoře v sekci Historie stále viditelné pole
   „Zapiš, co se stalo…" (jednořádkové, při psaní roste). Enter
   uloží, Shift+Enter nový řádek, Esc zruší. Záznam se uloží
   s aktuálním datem a časem a autorem a hned se objeví nahoře
   v časové ose (optimisticky, s vrácením při chybě); pole
   zůstane připravené na další zápis. Rozepsaný text přežije
   zavření okna (koncept na obchod). Klávesa N v otevřeném
   obchodu skočí do pole.
3. NEPOVINNÉ, na jedno kliknutí pod polem (jen když uživatel
   chce): typ záznamu jako štítek — Poznámka (výchozí) · Hovor ·
   Schůzka · E-mail · Jiné (ikona v časové ose); „stalo se
   jindy" — změna data a času (výchozí teď); příloha (soubor,
   obrázek, i vložením ze schránky); @zmínka kolegy (dostane
   oznámení) a čip na kontakt z obchodu. Jednoduché formátování
   (odrážky, tučné, odkaz) přes Markdown zkratky.
4. ČASOVÁ OSA. Vlastní zápisy jsou vizuálně odlišené od
   automatických událostí (změna fáze, úkol, faktura): text je
   hlavní, s fotkou autora a časem („dnes 14:32", po najetí
   přesné datum). Dlouhý zápis se sbalí na 6 řádků s „Zobrazit
   vše". Filtr osy: Vše · Jen zápisy · Jen změny. Vlastní zápis
   jde upravit a smazat (autor a majitel; „upraveno" s časem,
   smazání do koše jako jinde); automatické události měnit
   nejde. Hledání v historii obchodu.
5. ODKUDKOLI. Stejný rychlý zápis: z karty obchodu v pipeline
   (nabídka ⋯ a klávesa N na vybrané kartě → malé okno jen
   s polem), z detailu kontaktu (zapíše se k jeho obchodu;
   má-li víc, výběr), z widgetu Rychlé akce („Zápis k obchodu"
   s hledáním obchodu), přes ⌘K a přes Gradyho („zapiš k obchodu
   Novák, že chtějí slevu"). Po schůzce z kalendáře spojené
   s obchodem nabídne Grady „Zapsat, jak to dopadlo?" s polem.
6. Zápis posune „poslední aktivitu" obchodu (dlaždice a filtry
   ze 17.3), objeví se v Aktivitě ve firmě a u kontaktu
   v jeho historii. Práva: zapisovat smí, kdo smí obchod
   upravovat; vidí, kdo obchod vidí. Hledání (⌘K) prohledává
   i zápisy. Grady je má v kontextu obchodu.
7. Doplň ui-map průvodce a tutoriál obchodu. Vitest, E2E:
   napsat + Enter → záznam s časem nahoře; zápis z karty
   v pipeline; úprava; koncept přežije zavření.
```

---

## Prompt 33.2 — Lidé na obchodu: avatary, které se nepřekrývají špatně · **Fable 5.1**

```
Když jsou na obchodu dva a víc lidí, jejich „bubliny" (avatary)
se překrývají tak, že to vypadá jako chyba. Oprav to všude,
kde se zobrazuje víc lidí vedle sebe. Skill frontend-design.

1. Najdi všechna místa se skupinou avatarů: karta obchodu
   v pipeline, hlavička a sekce Kontakty a Tým v detailu
   obchodu, úkoly, události kalendáře, sdílené poznámky
   (kdo má přístup, kdo je přítomen), zprávy (skupiny),
   skupiny pracovníků, widgety Tým a Aktivita, plánovač.
   Snímky před do docs/avatary/before/ (1440 a 390 px,
   1, 2, 3, 5 a 12 lidí).
2. Jedna sdílená komponenta AvatarGroup (nad Avatarem z 30.5):
   záměrný překryv o čtvrtinu s tenkým okrajem v barvě pozadí,
   na kterém stojí (ne průhledným), správné pořadí vrstev
   (první nahoře), nejvýš 3–4 viditelní podle místa a „+N"
   ve stejném tvaru; při najetí nebo klepnutí seznam všech
   se jmény a rolí na obchodu; tečka online stavu nesmí být
   překrytá sousedem (posuň ji nebo ji ve skupině ukaž jen
   v seznamu). Varianty velikostí (XS v kartě, S, M), varianta
   „vedle sebe bez překryvu" pro místa, kde je místo.
   Iniciály čitelné, konzistentní barva na člověka.
3. Rozliš druhy lidí na obchodu: kdo má obchod na starosti
   (pracovník, výrazně a zvlášť) a kontakty klienta (druhá
   skupina, jiný tvar nebo popisek) — dnes splývají. V kartě
   pipeline: vlevo řešitel, vpravo kontakty, nic se nesmí
   dotýkat částky ani názvu; dlouhý název se zalomí dřív, než
   by se cokoli překrylo.
4. Nahraď všechna vlastní řešení touhle komponentou. Zkontroluj
   světlé i tmavé vzhledy a vlastní vzhled s nízkým kontrastem
   okraje. Přidej případ do mobilního testu překryvů (31.2).
   Snímky po, E2E projdou.
```

---

## Kontrola fáze 33 · **Opus 5.5**

```
Zkontroluj fázi 33: zápis do historie respektuje práva a rozsah
dat z 32.1 (kdo nevidí obchod, nevidí zápis ani přes hledání,
Gradyho a MCP), přílohy s podepsanými odkazy, úprava jen autor
a majitel, žádná duplicita při dvojím Enteru; AvatarGroup
použitá všude, žádné zbylé vlastní překryvy; migrace jen
přidávací, bun run lint, test, build a e2e projdou.
```

=== KONEC

---

## Krok 2 — Do `docs/progress.md` vlož tyhle řádky těsně PŘED řádek začínající `- [ ] 23.4 | RUČNĚ`

=== ZAČÁTEK
- [ ] 33.1 | architect |
- [ ] 33.2 | designer |
- [ ] K33 | reviewer |
- [ ] STOP | Konec fáze 33. Otevři obchod, napiš do historie tři zápisy za sebou jen klávesnicí, jeden z karty v pipeline klávesou N a jeden přes Gradyho. Přidej na obchod tři lidi a zkontroluj avatary v pipeline i v detailu na počítači a telefonu. Co nesedí, napiš Claude Code rovnou, pak /pokracuj.
=== KONEC

---

## Krok 3 — Dokončení

Ověř `git check-ignore -v .env.local`, commitni, pushni a napiš uživateli česky, kolik položek přibylo a že může spustit `caffeinate -i bash scripts/noc.sh --bez-zastavek`.
