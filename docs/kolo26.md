# Kontakty s vlastníkem, ceníky a nabídky, víc firem pod jedním účtem — kolo 26

Instrukce pro Claude Code. Proveď kroky 1 až 3 přesně a doslova. Obsah k vložení je vždy mezi řádky `=== ZAČÁTEK` a `=== KONEC`. Prompty samotné neprováděj — provedou se příkazem `/pokracuj` (nebo nočním během `scripts/noc.sh`).

---

## Krok 1 — Do `docs/plan.md` přidej tohle PŘED sekci `## Odloženo` (když tam není, na konec)

=== ZAČÁTEK

---

# FÁZE 36 — Kontakty s vlastníkem, ceníky a nabídky, víc firem (schůzka s Vášou 13. 12.)

*Gradus už reálně používají Ondřej, Váša, Honzík, Iveta a Tomáš. Ondřej teď nabírá dva lidi na cold calling a importuje vlastní databázi 1 500 kontaktů, kterou nesmí vidět všichni. Váša s Honzíkem poslali přes Gradus první nabídky za 900 000 Kč, ale nabídku zatím musí dělat mimo aplikaci. Cíl fáze: Gradus pokryje to, co lidem dnes dává Raynet (za 2 000 Kč měsíčně), a nic navíc.*

*Pravidla celé fáze:*
- *ŽÁDNÁ UMĚLÁ INTELIGENCE tam, kde není potřeba. Ceníky, nabídky, PDF, řazení, filtry, přidělování kontaktů a přepínání firem jsou čistý kód nad databází: žádné volání Anthropic API, žádný Grady na pozadí, žádné „vygeneruj nabídku" přes model. PDF vzniká vyplněním šablony stejně jako u faktur. Přidej test, který selže, když soubory těchto funkcí importují AI SDK nebo volají AI endpoint. Grady a konektor tyto věci umí jen jako operace (jako tlačítko), ne generováním.*
- *Každá nová akce jde udělat i přes konektor (MCP) a přes Gradyho se stejnými právy: nová operace v katalogu (28.7) = nástroj MCP + schopnost Gradyho. Na konci každého kroku doplň docs/mcp.md, docs/grady-operace.md a test „operace existuje pro každou novou akci".*
- *Jedna databáze pro vývoj i produkci: migrace jen přidávací, stávající data se nesmí změnit ani skrýt (stávající pracovníci vidí po nasazení přesně to, co dnes).*
- *Aplikace už je velká. Nové věci dávej tam, kde je člověk hledá, a nepřidávej nové položky do hlavního menu, když to jde jinak.*
- *Texty do en.json i cs.json (ostatní jazyky skriptem), Vitest + E2E, mobil i počítač.*

## Prompt 36.1 — Vlastník kontaktu a přidělování kontaktů lidem · **Opus 5.5**

```
Ondřej (majitel) chce databázi, kterou vidí jen on, a lidem
na cold calling chce dávat kontakty po dávkách: volačka vidí
třeba jen 15 svých z 88 neoslovených, a když je vyřeší, majitel
jí přidělí další. Dnes jde omezit jen celé tabulky (rozsah dat
z 32.1), ne jednotlivé kontakty.

1. DATA. U kontaktu: vlastník (owner_id, člen prostoru; výchozí
   ten, kdo kontakt založil nebo importoval) a přidělení lidé
   (tabulka contact_assignees: kontakt, člověk, kdo a kdy
   přidělil). Stávající kontakty: vlastník = created_by, nebo
   majitel prostoru. Majitel firmy vidí a smí vše vždy.
2. ROZSAH. Do rozsahu dat pracovníka (32.1, Práva → Kontakty
   a Cold calling) přidej volbu „Které kontakty vidí":
   Všechny (výchozí, jako dnes) / Jen své (vlastní nebo
   přidělené). Platí v kontaktech, cold callingu, vyhledávání,
   obchodech (obchod s cizím kontaktem vidí, jen když je na
   obchodu přidělený), exportu, widgetech, Gradym i konektoru.
   Rozhoduje databáze (restriktivní politiky jako v 32.1),
   ne jen obrazovka. „Zobrazit jako…" (32.1) to musí ukázat.
3. PŘIDĚLOVÁNÍ. V tabulce kontaktů výběr řádků (zaškrtávátka,
   Shift pro rozsah, „vybrat všech N podle filtru") a akce
   „Přidělit…" / „Odebrat přidělení" / „Změnit vlastníka".
   V detailu kontaktu řádek „Vlastník" a „Přidělení" s avatary
   (AvatarGroup z 33.2). Rychlá akce „Přidělit dalších N
   neoslovených" u člověka v Správě firmy (vybere N kontaktů
   z vybrané tabulky, které ještě nikdo nemá). Volitelně
   u pracovníka „Automaticky doplňovat na N kontaktů z tabulky X"
   (výchozí vypnuto): když vyřeší kontakt (přesune ho z tabulky
   pryč), dostane další. Přidělenému přijde upozornění v aplikaci,
   souhrnně (jedno za dávku, ne za každý kontakt).
4. IMPORT. Import z Excelu/CSV v aplikaci dostane volbu
   „Vlastník" a „Přidělit komu" pro celý soubor. Pro konektor
   nová operace import_contacts (až 500 kontaktů na volání,
   s vlastníkem, přidělením, tabulkou a kontrolou duplicit jako
   při ručním importu, vrátí počty založeno / duplicita / chyba)
   a assign_contacts (podle seznamu id, nebo podle filtru:
   tabulka, město, štítek, „nepřidělené", limit). Ondřej chce
   říct Claudovi: „vlož těchto 300 kontaktů a vlastníkem
   bude Honzík".
5. OCHRANA DATABÁZE. Pracovník s rozsahem „Jen své" nesmí
   exportovat víc než své kontakty a hromadné čtení přes
   konektor vrací jen jeho kontakty. Připomeň v Právech
   u takového pracovníka, že propojení s Claudem jde vypnout
   (právo „mcp" z 28.8, už existuje).

Nejdřív v souhrnu popiš, jak dnes funguje rozsah tabulek
a kde přesně se nové pravidlo napojí, a ověř, že stávající
pracovníci po nasazení vidí totéž co předtím.
```

## Prompt 36.2 — Kontakty: řazení, filtry a sloupce · **Sonnet 5.5**

```
Váša s Ondřejem nenašli v kontaktech řazení a filtrování.
Ondřej potřebuje filtrovat podle města (ne ulice), Váša řadit
podle posledního kontaktu a jména.

1. ŘAZENÍ. Klik na hlavičku sloupce: vzestupně / sestupně /
   bez řazení. Jde řadit podle každého sloupce včetně vlastních
   polí tabulky (contact_table_fields) a podle „Poslední
   kontakt" (poslední aktivita z contact_activities), „Založeno"
   a „Vlastník". Řadí databáze, ne prohlížeč (tabulky budou mít
   tisíce řádků).
2. FILTRY. Tlačítko Filtr nad tabulkou: podmínky podle sloupce
   (text obsahuje / je / je prázdné, výběr z hodnot, datum od–do,
   číslo od–do), víc podmínek najednou. Město nabídne seznam
   měst, která v tabulce opravdu jsou, s počty. Rychlé filtry:
   Moje, Nepřidělené, Bez kontaktu 30+ dní. Řazení a filtr si
   tabulka pamatuje pro každého uživatele zvlášť a jsou v adrese
   (jde poslat odkaz). Počet „Zobrazeno 15 z 88".
3. SLOUPCE. Ověř, že vlastní pole tabulky (Upravit tabulku)
   jde přidat, přejmenovat, přeřadit a smazat a že jsou vidět
   jako sloupce. Přidej „Sloupce" pro skrytí a pořadí sloupců
   v zobrazení (osobní, nemění pole tabulky). Váša si myslel,
   že vlastní pole zatím nejdou: udělej je v Upravit tabulku
   viditelnější (tlačítko „Přidat pole" nahoře, ne dole).
4. Totéž řazení a filtr v cold callingu a výběru kontaktu
   v obchodu; operace list_contacts / search_records pro
   konektor přijímají řazení a filtr se stejnými poli.
```

## Prompt 36.3 — Ceníky · **Sonnet 5.5**

```
Podnikatel si jednou udělá ceník (třeba „Servis oken",
„Dronová reklama") a z něj pak skládá nabídky. Ceníky patří
k obchodům, ne do poznámek (tam by se ztratily).

1. MÍSTO. V Pipeline v hlavičce vedle tlačítka „Nový obchod"
   tlačítko „Ceníky". Otevře přehled ceníků prostoru a editor.
   Žádná nová položka hlavního menu.
2. DATA. price_lists (název, měna z 16 — všechny měny světa,
   poznámka, pořadí, archivováno) a price_list_items (název,
   popis, jednotka: ks / hod / m² / km / den / vlastní, cena
   za jednotku, sazba DPH v %, kód, pořadí, archivováno).
   Ceny i DPH podle nastavení firmy (plátce / neplátce DPH jako
   u faktur). Položku jde přesunout mezi ceníky a duplikovat.
3. EDITOR. Tabulka jako chytrá tabulka v Excelu: psaní rovnou
   do buněk, Enter na další řádek, přetažení pořadí, vložení
   více řádků ze schránky (zkopírované z Excelu nebo Google
   Sheets), import CSV/XLSX, export. Hledání v položkách.
4. PRÁVA. Nová sekce práv „Ceníky" (číst / upravovat), výchozí
   pro pracovníky: číst. Majitel vždy vše.
5. KONEKTOR A GRADY. Operace list_price_lists, get_price_list,
   save_price_list, save_price_list_items (hromadně, až 500),
   archive_price_list_item. Ondřej chce říct Claudovi „vytvoř
   ceník Servis oken z tohohle textu".
6. Prázdný stav s jedním tlačítkem „Vytvořit první ceník"
   a ukázkovým ceníkem k vložení (jde smazat).
```

## Prompt 36.4 — Nabídky z obchodu · **Opus 5.5**

```
Postup, který chce Váša: volačka domluví schůzku a označí
obchodníka, obchod se objeví obchodníkovi v Pipeline, po
schůzce obchodník v obchodu klikne „Vytvořit nabídku", vybere
ceník a z něj položky, nabídku pošle, klient ji přijme a obchod
je úspěšný. Celé bez umělé inteligence: pevná šablona, do které
se doplní data, a PDF jako u faktur.

1. NASTAVENÍ NABÍDEK (Nastavení → Firma → Nabídky, nebo
   z editoru nabídky odkazem): logo, hlavička (údaje firmy
   převzaté z fakturačních údajů), úvodní a závěrečný text,
   platnost nabídky (výchozí 14 dní), číselná řada (např.
   N-2026-0001), barva, patička, podpis (jméno, funkce,
   telefon). Jedna šablona, která vypadá profesionálně; žádný
   editor šablon. Náhled vpravo se mění při psaní.
2. EDITOR NABÍDKY (z detailu obchodu tlačítko „Vytvořit
   nabídku", také z Pipeline na kartě obchodu): klient
   předvyplněný z kontaktu obchodu (jde změnit), řádky:
   „Přidat z ceníku" otevře výběr — nejdřív ceník, pak položky
   s hledáním (víc najednou) — nebo „Vlastní položka" (prázdný
   řádek). U řádku počet, jednotka, cena (předvyplněná z ceníku,
   jde přepsat, změněná cena je označená), sleva v % nebo
   částce, DPH. Sleva na celou nabídku. Mezisoučty, DPH
   po sazbách, celkem. Volitelné skupiny řádků (např. „Etapa 1")
   a volitelné položky, které si klient může zaškrtnout.
   Změna ceny v ceníku nemění už vytvořené nabídky.
3. PDF A ODESLÁNÍ. PDF stejnou cestou jako faktury (stejný
   renderer, ne AI). „Odeslat e-mailem" (Resend, jako faktury:
   předmět a text jde upravit, PDF v příloze, kopie odesílateli)
   a „Stáhnout PDF". V e-mailu i odkaz na veřejnou stránku
   nabídky (/n/<token>, neuhodnutelný, bez přihlášení), kde
   klient nabídku vidí, stáhne PDF a klikne „Přijmout" nebo
   „Odmítnout" (s volitelnou zprávou a jménem). Ochrana proti
   botům a opakovanému odeslání.
4. STAVY: Koncept / Odesláno / Zobrazeno (klient otevřel
   stránku) / Přijato / Odmítnuto / Vypršelo. Verze: úprava
   odeslané nabídky vytvoří verzi 2 a stará zůstane v historii.
   Každá změna stavu jde do historie obchodu (záznamy z 33.1)
   a upozorní obchodníka. Při přijetí se v aplikaci nabídne
   „Označit obchod jako úspěšný?" (nepřesouvej automaticky,
   jen nabídni; přesun pak spustí odměny z 29.1 jako dnes)
   a hodnota obchodu jde jedním klikem nastavit na částku
   nabídky. „Vystavit fakturu z nabídky" předvyplní fakturu
   řádky nabídky.
5. PŘEHLED. V detailu obchodu sekce Nabídky (seznam se stavy).
   V Pipeline na kartě obchodu malý odznak stavu poslední
   nabídky. Ve Financích nebo Fakturách záložka Nabídky se
   všemi nabídkami a filtrem stavu (vyber jedno místo, které
   dává smysl vedle faktur, a nepřidávej položku menu).
6. PRÁVA. Kdo smí upravovat obchod, smí na něm dělat nabídky;
   odeslání e-mailem pod stejným právem jako odeslání faktury.
7. KONEKTOR A GRADY. create_offer (obchod, ceník, položky
   s počty, slevy), update_offer, send_offer, get_offer,
   list_offers (filtr stav, obchod), offer_to_invoice. Žádná
   generace textu modelem; text e-mailu je šablona.
8. Do docs/sklad.md zapiš (jen zapiš, nestav), jak se na
   nabídky později napojí sklad: položka ceníku může být
   skladová, přijatá nabídka a úspěšný obchod zboží vyskladní.
   Struktury dat navrhni tak, aby to později šlo bez přestavby.
```

## Prompt 36.5 — Víc firem pod jedním účtem · **Opus 5.5**

```
Jako na YouTube víc kanálů pod jedním účtem: kdo má víc firem,
nemá se přepínat mezi účty. Dnes má člověk jednu vlastní firmu
(„Moje firma") a může být pracovníkem v dalších, ale vlastní
druhou firmu založit nejde.

1. Nejdřív v souhrnu popiš, jak je dnes svázaný prostor
   s majitelem (data podle user_id majitele?), a navrhni
   nejbezpečnější cestu k víc vlastním firmám na jednom účtu
   bez přepisu stávajících dat a s přidávacími migracemi.
   Napiš návrh do docs/vic-firem.md a pak ho proveď. Když by
   cesta vyžadovala přepis existujících řádků nebo by mohla
   rozbít RLS stávajících prostorů, zastav se v kroku 1,
   udělej jen návrh a přepínač z bodu 3 a v souhrnu napiš proč.
2. ZALOŽENÍ FIRMY. V přepínači firem „+ Založit novou firmu":
   název (povinný), obor, měna, jazyk; po založení jsi v ní
   jako majitel a projdeš krátký úvod firmy (ne celý onboarding
   účtu). Firmu jde přejmenovat a archivovat (ne smazat bez
   potvrzení a koše).
3. PŘEPÍNAČ. Přesuň přepínač firem do horní lišty mezi hledání
   a otazník nápovědy (na mobilu do menu profilu). Ukazuje
   název firmy a její barvu (proužek z existujícího
   SpaceStripe), seznam vlastních a cizích firem odděleně,
   u cizích i roli. Klávesová zkratka. Firmy bez názvu
   přestanou existovat: při přepnutí do nepojmenované vlastní
   firmy se nabídne pojmenování.
4. POZVÁNKY. Pozvánka ukazuje název firmy a jméno toho, kdo
   zve (dnes ukazuje „majitel" a tým „Někdo"). Projdi všechna
   místa, kde se zobrazuje zástupné „Někdo", a ukaž skutečné
   jméno, kde je známé. Čekající pozvánky vidí pozvaný i
   v aplikaci (zvonek a přepínač firem: „Pozvánka do firmy X
   — Přijmout"), ne jen v e-mailu. Majitel u čekající pozvánky
   může „Poslat znovu" a vidí, do kdy platí.
5. Grady a konektor: list_spaces, switch_space (existuje,
   ověř), create_space.
```

## Prompt 36.6 — Pohled „Všechny firmy" · **Opus 5.5**

```
Kdo pracuje pro víc firem, potřebuje vidět úkoly a termíny
ze všech najednou, ne přepínat.

1. V přepínači firem volba „Všechny firmy". Platí jen pro
   Přehled, Úkoly (sekce i úkoly z milníků přiřazené mně),
   Kalendář a upozornění. Každý řádek nese štítek firmy
   s barvou a filtr „Firmy" (zaškrtnout jen některé).
   Klik na záznam přepne do jeho firmy a otevře ho.
2. Ostatní sekce (kontakty, obchody, finance, správa firmy)
   v pohledu „Všechny firmy" nabídnou výběr firmy, nemíchají
   data. Žádný záznam z firmy, kde člověk nemá právo, se
   neukáže; každý dotaz běží s právy dané firmy (RLS), ne
   obecně.
3. Grady v tomto pohledu odpovídá za všechny firmy jen
   na čtení a před akcí se zeptá, ve které firmě ji udělat.
```

## Prompt 36.7 — Drobnosti ze schůzky · **Sonnet 5.5**

```
1. PŘÍTOMNOST. V Správě firmy svítí „Aktivní" i u lidí, kteří
   v aplikaci nejsou (Tomáš, Iveta), a Váša si to vyložil jako
   online. Stav členství přejmenuj na „Člen" / „Čeká na
   přijetí" / „Odebraný" a „online" ukazuj jen podle
   přítomnosti (presence, 10 minut bez dotyku = pryč, potom
   „naposledy před X"). Ověř, že se přítomnost ukončí při
   zavření karty a na mobilu při přechodu aplikace do pozadí.
2. MYŠLENKOVÁ MAPA. Zpět a znovu (⌘Z / ⌘⇧Z a tlačítko
   v liště) už existuje, ale Váša ho nenašel: šipky zpět
   a dopředu dej viditelně do horní lišty mapy vedle sebe
   (i na mobilu), s nápovědou zkratky. Ověř, že se vrací
   i přesun uzlu, smazání větve a import, a že po omylu
   smazaný uzel jde vrátit i po zavření mapy (obnovení
   z historie verzí nebo koše, podle toho, co existuje).
3. WIDGETY. Časovač se po přidání ukazoval rozbitě. Projdi
   VŠECHNY widgety (aplikace i administrace) ve všech
   velikostech, prázdném stavu, se spoustou dat, při chybě,
   ve světlém i tmavém režimu a na mobilu: Playwright
   snímky do docs/widgety/ a oprav vše, co přetéká, se ořezává
   nebo je nečitelné. Test, který při přidání nového widgetu
   tyto snímky vyžaduje.
```

## Prompt 36.8 — Denní přehled administrace, kterému je rozumět · **Sonnet 5.5**

```
Váša si denní e-mail z administrace vykládal tak, že každý
den nastala chyba („proměnné prostředí selhává"), a děsil se.

1. Předmět e-mailu podle stavu: „Gradus: vše v pořádku"
   nebo „Gradus: 2 věci potřebují pozornost". Nahoře jedna
   věta, co se děje, pak čísla dne.
2. Každá položka „pozornosti" lidsky: co přesně (název
   proměnné, ne „proměnné prostředí"), co kvůli tomu nefunguje
   (např. „bez INTEGRATIONS_ENCRYPTION_KEY nejde připojit
   kalendář Google"), kdo to má udělat a jak (odkaz na místo
   ve Vercelu nebo administraci). Stejný text ve Zdraví
   systému v administraci.
3. Starou neřešenou chybu neposílej každý den znovu jako
   novou: „trvá od 4. 12." a po týdnu jen jednou týdně, dokud
   ji někdo neoznačí jako řešenou nebo neodloží.
4. V seznamu chyb v administraci je stav každé chyby vidět
   v řádku (nová / řeší se / vyřešeno / odloženo) a jde ho
   změnit přímo v řádku, i na malém displeji.
5. Každý admin si v administraci vybere, jestli denní e-mail
   chce (Váša ho možná nechce).
```

## Prompt 36.9 — První přihlášení: propojit s Claudem · **Fable 5.2**

```
Váša s Ondřejem zjistili, že propojení s Claudem (konektor
MCP) je pro lidi nejsilnější věc Gradusu: Ondřej si nechal
nahrát data, udělat myšlenkovou mapu a Váša má marketingového
agenta. Lidi k tomu je potřeba nenápadně dotlačit hned
na začátku. Hra teď není priorita, nic z ní nepřidávej
a v úvodu ji netlač.

1. Po registraci je propojení s Claudem jeden z prvních
   kroků úvodu: krátké vysvětlení, co to umí („Řekni Claudovi:
   nahraj moje kontakty z Excelu", „…připrav mi úkoly
   na týden"), tři příklady a návod krok za krokem pro
   Claude na webu, v desktopu a na mobilu (jde přeskočit).
2. Když to člověk přeskočí, při druhém přihlášení se mu
   jednou ukáže nenápadná karta na Přehledu „Propoj Gradus
   s Claudem" (jde zavřít natrvalo). Po propojení karta
   zmizí a v úvodu se krok odškrtne.
3. Stav propojení (připojeno / nepřipojeno, poslední použití)
   v Nastavení → Propojené aplikace. Žádná nová položka menu.
4. Vlastní ilustrace nebo animace kroku ve vzhledu Gradusu,
   v souladu s pohybem z fáze 35.
```

## Prompt 36.10 — Učesání aplikace (jen návrh) · **Fable 5.2**

```
Váša má pocit, že je Gradus zahlcený. Nic neměň, jen připrav
návrh, o kterém rozhodne Ondřej.

Projdi aplikaci jako nový uživatel (podnikatel s jednou firmou,
bez zaměstnanců) a jako pracovník na cold calling. Do
docs/ucesani.md napiš: které sekce a tlačítka nový člověk
v první týden nepotřebuje, co je zdvojené, kde jsou tři cesty
k jedné věci, které texty jsou zbytečně dlouhé, a co by šlo
schovat za „Více" nebo zapnout až později. Ke každému návrhu
snímek obrazovky, dopad a odhad práce. Seřaď od největšího
efektu. Zvlášť napiš, co by se dalo nabízet jako přídavné
moduly (do docs/cenik-strategie.md, viz níže), aby základ
zůstal jednoduchý.
```

## Kontrola fáze 36 · **Opus 5.5**

```
Zkontroluj fázi 36:
- žádná část ceníků, nabídek, PDF, řazení, filtrů, přidělování
  a přepínání firem nevolá AI (test z úvodu fáze běží a prochází),
- vlastník kontaktu: pracovník s rozsahem „Jen své" nevidí cizí
  kontakt nikde (kontakty, cold calling, vyhledávání, obchody,
  export, widgety, Grady, konektor, veřejné stránky);
  vyzkoušej i přímým dotazem do databáze s jeho tokenem;
  stávající pracovníci vidí po nasazení totéž co předtím,
- import_contacts a assign_contacts respektují práva a limity,
- veřejná stránka nabídky: token neuhodnutelný, ukazuje jen
  tu nabídku, žádná jiná data firmy ani kontaktu; přijetí
  nejde odeslat dvakrát ani robotem,
- čísla nabídek bez děr a duplicit i při souběhu,
- víc firem: žádná data neprotečou mezi firmami jednoho
  majitele ani v pohledu „Všechny firmy"; RLS stávajících
  prostorů beze změny,
- každá nová akce má operaci pro Gradyho i nástroj MCP,
- migrace jen přidávací, bun run lint, test, build a e2e projdou.
```

=== KONEC

---

## Krok 1b — Do `docs/plan.md` do sekce `## Odloženo` přidej na konec

=== ZAČÁTEK
- **Sklad** (Váša, 13. 12.): skladové položky v ceníku, stav zásob, vyskladnění při úspěšném obchodu, potřeba materiálu u obchodu. Napojení popsané v docs/sklad.md (36.4). Až po nabídkách a prvních platících.
- **Přídavné moduly a nový ceník** (Váša, 13. 12.): základ Gradusu kolem 799–899 Kč za uživatele, k tomu moduly za příplatek podle potřeby (rezervační systém pro kadeřníky, propojení s e-maily, sklad), případně balíček „vše". Heslo „Neplať za to, co nepotřebuješ". Rozhodnutí o cenách až na konci (tarify jsou schválně poslední). Připraveno v docs/cenik-strategie.md.
- **Rezervační systém jako modul** pro služby (kadeřníci a podobně), postavený na plánovači schůzek z fáze 16.
- **Administrace v mobilu**: přehled leadů, registrací a plateb na jedné obrazovce telefonu.
- **Hra**: až bude systém hotový a vyladěný, hru na něj napasovat znovu. Teď nic nepřidávat.
=== KONEC

## Krok 1c — Vytvoř soubor `docs/cenik-strategie.md` s tímhle obsahem (když existuje, přidej na konec)

=== ZAČÁTEK
# Ceník — poznámky ze schůzky 13. 12. (jen podklad, nic se nemění)

- Srovnání: Raynet stojí kolem 2 000 Kč měsíčně, umí hlavně evidenci obchodů a používá ho hodně řemeslníků a malých firem. Váša: s nabídkami a rozdělením kontaktů (fáze 36) Gradus pokryje skoro vše, co Raynet.
- Návrh ceny: kolem 799–899 Kč za uživatele měsíčně (dřív 490 Kč / 390 Kč ročně, potom ~600 Kč + 290 Kč za dalšího).
- Model: základ, který stačí většině, a přídavné moduly za příplatek (rezervační systém ~+150 Kč, propojení s e-maily ~+100 Kč, sklad, později další). Případně balíček „vše" za vyšší cenu. Cena každého modulu podle jeho skutečných nákladů (AI, e-maily, úložiště).
- Influenceři: Iveta spravuje sítě a posílá influencerům promo kódy; jak se influencerům platí (provize z platby, jednorázově), se ještě rozhodne.
- Rozhodnutí o cenách a modulech až na konci, před spuštěním prodeje (23.4).
=== KONEC

---

## Krok 2 — Do `docs/progress.md` vlož tyhle řádky těsně PŘED řádek začínající `- [ ] 23.4 | RUČNĚ`

=== ZAČÁTEK
- [ ] 36.1 | architect |
- [ ] 36.2 | builder |
- [ ] 36.3 | builder |
- [ ] 36.4 | architect | env: RESEND_API_KEY
- [ ] 36.5 | architect |
- [ ] 36.6 | architect |
- [ ] 36.7 | builder |
- [ ] 36.8 | builder |
- [ ] 36.9 | designer |
- [ ] 36.10 | designer |
- [ ] K36 | reviewer |
- [ ] STOP | Konec fáze 36. Kontakty: dej jednomu pracovníkovi rozsah „Jen své", přiděl mu 15 kontaktů a přes „Zobrazit jako…" ověř, že vidí jen je; vyfiltruj tabulku podle města a seřaď podle posledního kontaktu. Zkus z Clauda: „nahraj tyhle kontakty a vlastníkem bude Honzík". Ceníky: v Pipeline vytvoř ceník, vlož do něj řádky z Excelu. Nabídky: z obchodu vytvoř nabídku z ceníku se slevou, pošli si ji e-mailem, otevři odkaz v anonymním okně, přijmi ji a vystav z ní fakturu. Firmy: založ druhou vlastní firmu, přepni se, zkus „Všechny firmy" v úkolech. Přečti docs/vic-firem.md a docs/ucesani.md a rozhodni, co z učesání udělat. Co nesedí, napiš Claude Code rovnou, pak /pokracuj.
=== KONEC

---

## Krok 3 — Dokončení

Ověř `git check-ignore -v .env.local`, commitni, pushni a napiš uživateli česky, kolik položek přibylo a že může spustit `caffeinate -i bash scripts/noc.sh --bez-zastavek`. První poběží 36.1 (po dokončení fáze 35).
