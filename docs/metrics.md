# Katalog metrik Gradusu

Závazný seznam toho, co se měří a jak. Každá metrika odsud musí mít definici v `src/lib/analytics/metrics.ts` a místo v administraci.

## Obecná pravidla

- **Interní účty se nepočítají.** Majitel, demo účet a testovací účty mají `is_internal = true` a jsou ze všech metrik vyloučené, pokud se v administraci výslovně nezapnou.
- **Aktivní uživatel** = aspoň jedna smysluplná akce za období (založení, úprava, přesun, odeslání, dokončení). Samotné přihlášení nebo zobrazení stránky nestačí.
- **Žádný obsah.** Měří se počty, časy, stavy a typy — nikdy jména, telefony, e-maily, názvy firem a obchodů, texty úkolů, zprávy Gradymu ani poznámky.
- **Segmenty** pro všechny metriky: plán (beta / zkušební / solo / pro / tým), režim (hra / běžný), obor, jazyk, země, role (majitel / pracovník), zařízení, týden registrace.
- **Peníze v různých měnách** se nesčítají dohromady. Hodnoty obchodů a transakcí se zobrazují po měnách.

## 1. Růst a uživatelé

- Registrace — nové účty za období, po dnech
- Celkem uživatelů — kumulativně
- Čekací listina — přihlášení, potvrzení, míra potvrzení, převod na účet
- DAU, WAU, MAU — aktivní za den, 7 a 30 dní
- Stickiness — DAU / MAU
- Noví vs. vracející se aktivní
- Rozdělení podle plánu, režimu, oboru, jazyka, země, zařízení, prohlížeče
- Pracovníci — počet, aktivní, průměr na majitele
- Smazané účty a exporty dat (Nastavení → Soukromí a data) — `account_deleted` (počet smazaných souborů, bez uživatele: analytika smazaného účtu zůstává anonymně), `account_data_exported` (počet tabulek a řádků)

## 2. Aktivace

- Trychtýř: registrace → onboarding dokončen → první milník → první splněný úkol → první kontakt → první obchod → první domluvená schůzka → první vyhraný obchod. Procento a medián času mezi kroky.
- Doba do hodnoty — medián času od registrace k první domluvené schůzce
- Onboarding — dokončení a krok, na kterém lidé odpadají
- Gradyho průvodce — dokončen / přeskočen / na kterém kroku (do 20.4; od té doby ho nahradil tutoriál)
- Tutoriál — trychtýř: volba (`tutorial_started`, mode none / quick / full) → kroky (`tutorial_step`, klíč kroku) → dokončení (`tutorial_finished`, podle režimu) nebo ukončení (`tutorial_abandoned`, na kterém kroku); metriky `tutorial_mode`, `tutorial_steps`, `tutorial_finished`, `tutorial_abandoned_at`; pracovník ve firmě (30.2) má `tutorial_started.worker` a počet sekcí, nabídka nově zpřístupněných sekcí `tutorial_access_offer` (shown / accepted / dismissed)
- Aktivovaný uživatel — do 7 dnů od registrace aktivní aspoň 3 různé dny a ve 2 různých sekcích; podíl
- Konverze kód → platba — z účtů, které v období použily promo kód partnera (`promo_redeemed`: kód jen jako hash, odkud, druh výhody), podíl těch, které od té doby zaplatily; metrika `promo_conversion` (`metric_promo_conversion`)
- Konverze registrace → platba — z účtů, které se v období zaregistrovaly (`signup_completed`: odkud web / pricing / invite / code, způsob beta / worker / trial, tarif vybraný na webu, souhlas s novinkami), podíl těch, které od té doby zaplatily; metrika `signup_conversion` (`metric_signup_conversion`, řádek `all` a po zdrojích)

## 3. Retence a zapojení

- Kohortová tabulka — týdny registrace × % aktivních v týdnu 1 až 12
- Retence D1, D7, D30
- Odpadlí — dřív aktivní, 14 dní bez akce
- Relace na uživatele za den a týden, délka relace (medián, p90), čas v aplikaci za den
- Aktivní dny v týdnu — rozdělení 1 až 7
- Kdy aplikaci používají — heatmapa den v týdnu × hodina
- Návraty vyvolané Gradyho bublinou nebo e-mailem
- Gradus na ploše (32.5): kolikrát se ukázal pruh „Přidej si Gradus na plochu“ (`pwa_prompt_shown`: návod podle zařízení, zda šlo nainstalovat tlačítkem) a instalace (`pwa_installed`: zařízení, odkud: pruh / návod / prohlížeč / první spuštění nainstalované aplikace na iOS)

## 4. Funkce

U každé sekce: adopce (% aktivních, kteří ji použili), počet akcí, akce na uživatele, trend.

**Milníky** — vytvořené (z kapitoly / vlastní), dokončené, míra a medián doby dokončení, úkoly a podúkoly vytvořené a splněné, hloubka stromu, podíl pohledů Seznam / Mapa / Cesta, vyplněná odměna (%), vyžádané AI hodnocení, importy myšlenkových map (`mindmap_imported`: formát, počet uzlů, přidat / nahradit / nový milník, zploštění) a exporty (`mindmap_exported`: formát, z mapy / ze seznamu / záloha)

**Poznámky** — založené (prázdné / ze šablony, podle klíče šablony a oboru, odkud: seznam, úkol, milník, Grady), smazané, uživatelé s aspoň jednou poznámkou, propojení s úkoly a milníky (připojená / zapsaná, podle šablony), uložené odpovědi Gradyho (nová / připojená), představení Poznámek Gradym (zobrazeno / otevřeno / zavřeno), smazání podle místa (otevřená poznámka / popelnice v seznamu / klávesa), odkazy na záznamy v textu (kontakt / obchod / událost / pracovník, napsáním @ / tlačítkem) a jejich otevření z čipu, myšlenkové mapy v poznámkách (založené mapy podle `kind`, převody text ↔ mapa v místě / jako nová, importy a exporty z poznámky, návrhy větví od Gradyho a podíl ponechaných / smazaných) (z `note_created`, `note_converted`, `note_map_suggested`, `note_map_suggestion_resolved`, `note_template_used`, `note_deleted`, `note_linked`, `note_unlinked`, `note_saved_from_jarvis`, `note_mention_added`, `note_mention_opened`, `jarvis_notes_intro`; nikdy názvy ani obsah)

**Pipeline** — obchody vytvořené, přesuny, výhry, prohry, míra výhry, průměrná a celková hodnota po měnách, medián času ve fázi, uživatelé s upravenými fázemi, použité „znovu oslovit"

**Kontakty** — přidané ručně / vygenerované, přesuny mezi tabulkami, vytvořené vlastní tabulky a pole, vyplněnost e-mailu, telefonu a webu (%), zachycené duplicity, zaznamenané aktivity

**Generování kontaktů** — dávky, vyžádáno / uloženo / duplicity, chybovost podle kódu chyby, uživatelé na denním a měsíčním stropu (%), nejčastější hledané obory jako souhrn normalizovaných klíčových slov (top 20, bez vazby na uživatele)

**Cold Calling** — odvolané hodiny celkem a na uživatele, relace časovače, automatické pauzy (%), oslovení (přesuny z Neoslovených), konverze oslovení → schůzka, → neúspěch podle důvodu, schůzky na hodinu volání

**Kalendář** — události podle typu, připojený Google (%), chyby synchronizace

**Finance** — transakce, vystavené faktury, automatické platby

**Správa firmy** (dříve Pracovníci, sekce `workers`) — pozvánky odeslané / přijaté / vypršelé (`worker_invited` nese, zda má nadřízeného, kolik skupin a zda pozvánka čeká na existující účet v aplikaci, nebo je to odkaz pro nového člověka; `worker_invite_accepted` při registraci / v aplikaci, `worker_invite_declined`), odchody pracovníků z firmy (`space_left`), aktivní pracovníci, zadané a splněné úkoly, schválené výdělky (od 28.2 `reward_entries_reviewed` s `action = approve`); plány odměn (`reward_plan_created` se šablonou, `reward_rule_saved` / `_deleted` jen s druhem pravidla, `reward_template_applied`), ruční odměny a srážky (`reward_manual_added`), schválení a zamítnutí (`reward_entries_reviewed`: akce, počet, odkud), výplaty (`reward_payout_recorded`: počet odměn, odkud; `reward_payouts_exported`) a ceny u úkolů, obchodů a milníků (`reward_price_set`) — nikdy částky; přesuny ve stromu (`worker_moved`: odkud — seznam / mapa / nabídka, hloubka, přímo pod majitele), skupiny založené / upravené / smazané (`worker_group_created` / `_updated` / `_deleted`, jen počty členů), volba seznam / mapa (`view_selected` s `screen = company`)

**Vyhledávání** — hledání, otevřené výsledky, míra hledání bez výsledku, ⌘K vs. kliknutí, použité rychlé akce

**E-mail** — odeslané, vyžádané a použité AI návrhy

**Nastavení** — rozdělení jazyka, měny, země, motivu; vypnuté animace, zvuky a Gradyho iniciativa; vzhled během dne (`theme_schedule_saved`: zapnuto, režim dnů, počet bloků, s vlastním vzhledem), přechody bloků (`theme_transition_played`: přehráno / přeskočeno / tiše po 5 min, denní doba, kolik sekund čekal, omezený pohyb, náhled), vlastní vzhledy (`custom_theme_saved`: nový / upravený / duplikát / import, základ, z jedné barvy, počet oprav kontrastu; `custom_theme_deleted`, `custom_theme_shared` kódem / odkazem) — nikdy názvy, barvy ani popisky

## 5. AI a Grady

- Volání podle funkce (chat, hodnocení milníku, noční analýza, hlídání, návrh e-mailu, rozbor schůzek, nastavení odměn) a podle modelu
- Tokeny vstup / z mezipaměti / výstup, míra zásahu mezipaměti
- Náklady v USD a Kč — celkem, na aktivního uživatele, na funkci, 10 nejnákladnějších uživatelů (identifikátor a plán; administrace k nim dosadí jméno z profilu nebo e-mail, export CSV má jméno i ID)
- Náklady podle prostoru — 10 prostorů s nejvyšší útratou AI (`ai_top_spaces`: prostor = majitel, jeho plán, kolik účtů v něm volalo, volání, náklad); do prostoru se počítá každé volání v něm, i pracovníka z jiného účtu (platí majitel). Jméno dosadí administrace, export CSV má jméno i ID (jen majitel)
- Konverzace a zprávy na uživatele, délka konverzace
- Latence p50 a p95, chybovost podle kódu
- Soubory — počet, typy, velikost, odmítnuté a proč
- Proaktivní bubliny — zobrazeno, Udělat, Ukázat, Později, Zavřít, bez reakce; míra přijetí podle typu (postřeh / návrh / otázka)
- Automatické akce Gradyho a kolik z nich uživatel vrátil
- Změny od Gradyho na pokyn v chatu (`grady_actions`): hotové změny podle sekce a rizika (instant / confirm) z `grady_action_done`, potvrzené / zrušené návrhy (`grady_action_confirmed`, `grady_action_rejected`), vrácené (`grady_action_undone`) a neúspěšné podle kódu chyby (`grady_action_failed`); jen název nástroje a sekce, nikdy vstup, názvy ani texty
- Zápis ze schůzky (28.7): otevřené dialogy podle místa (`meeting_notes_opened`: obchod / kontakt / schůzka), návrhy (`meeting_notes_analyzed`: počet částí přepisu, navržených úkolů a kontaktů, zda fáze, pole obchodu a poznámka) a potvrzené (`meeting_notes_applied`: počet změn, úkolů, kontaktů, zda fáze a příloha, kód chyby); podíl potvrzených z navržených a vrácených jedním Zpět (`grady_action_undone` s `tool = meeting_notes`); nikdy text schůzky, jména ani částky
- Aktivita ve firmě (28.7): otevření a filtry Správa firmy → Aktivita (`company_activity_viewed`: podle člověka, skupiny, druhu, období); data samotná jsou v `activity_log` (180 dní), ne v analytice
- Hodnocení odpovědí palcem nahoru / dolů
- Uživatelé na AI stropu (%)
- Propojení AI (MCP, 38.3): podíl účtů aktivních za 30 dní, které mají platné propojení (`mcp_connected_share`), a těch, jejichž AI za 30 dní zavolala nástroj (`mcp_used_share`); denní metriky v `metrics_daily` (zpětně od prvního propojení, volání jen 180 dní), v administraci po týdnech. Dál rozdělení podle AI a úrovně, trychtýř okna z události `ai_connect` (`metric_mcp_funnel`: lidé podle kroku a AI) a cena vestavěného Gradyho na aktivní účet s propojením a bez něj (`metric_mcp_adoption`; srovnání dvou skupin, ne důkaz). Jen počty a identita účtu, nikdy obsah volání

## 6. Hra

- Podíl hra / běžný režim, přepnutí oběma směry a kdy po registraci
- Rozdělení úrovní, XP za den, zdroje XP
- Kapitoly — dokončení podle pořadí (kde se lidé zasekávají), podle oboru
- Odemčení sekcí — doba od registrace
- Odznaky — rozdělení, nejvzácnější
- Série — rozdělení délek, zamrazení
- Zobrazené oslavy

## 7. Náklady a ekonomika

- Náklady na AI, Google Places (požadavky × cena z konfigurace), e-maily (počet × cena)
- Platby přes Stripe (23.1, jen ze serveru, nikdy částky u jména ani e-mail):
  - Platící účty — účty, kterým v období prošla platba předplatného (`payment_succeeded`: tarif, období, měna, první platba ano/ne), podle tarifu; metrika `paying_accounts`
  - MRR po měnách — běžící placená předplatná ve Stripe (ostrý režim), roční jako dvanáctina, z `subscriptions.stripe_amount` (cena období bez slev); měny se nesčítají; metrika `mrr` (`metric_mrr`)
  - Konverze zkušebka → platba — zkušební období, která v období skončila, a podíl účtů, které od té doby zaplatily; metrika `trial_conversion` (`metric_trial_conversion`)
  - Neúspěšné platby — pokusy o platbu faktury předplatného, které selhaly (`payment_failed`: číslo pokusu), podle pokusu; metrika `failed_payments`
  - Platby za období — z tabulky `payments` (ostrý režim, bez interních), po měnách, měny se nesčítají: tržby (zaplacené, vrácené se nepočítají), vráceno, platící účty (zaplatily v období), neuhrazené po selhání (faktury, jejichž poslední stav je selhání); metrika `payments` (`metric_payments`)
  - Otevření Stripe Customer Portalu `billing_portal_opened` (odkud: settings / past_due_banner, zda platba visí)
  - Trychtýř placení z událostí `checkout_started` (tarif, období, měna, s kódem, odkud: settings / trial_banner / read_only) → `checkout_completed`, vrácené platby `payment_refunded`
- Náklad na aktivního uživatele za měsíc, podle plánu
- Odhad marže proti ceníku
- Zkušební období — běžící, končící tento týden, vypršelá, klepnutí na „Mám zájem", převod
- Předplatné — změny tarifu podle cílového tarifu (`subscription_change_requested`), zrušení podle důvodu (`subscription_cancelled`)

## 8. Technické zdraví

- Chybovost serverových rout a funkcí, nejčastější chyby
- Latence stránek a rout p50 a p95
- Chyby v prohlížeči podle stránky
- Naplánované úlohy — poslední běh, úspěch, doba
- Integrace — chybovost Google Places, Resend, Google Kalendář, Anthropic

## 9. Zpětná vazba

- Hlášení chyb ze stránky chyby — seznam s kódem chyby (GR-…), hledání podle kódu; událost `bug_report_sent`, kód je i v `client_error`
- Hlášení od testerů (dialog Nahlásit problém) — záložka Hlášení: seznam s filtry (stav, typ, odkud), detail s konzolí a snímkem, změna stavu. Události `bug_report_opened` (odkud: nabídka, panel Více, Grady, zkratka), `bug_report_sent` (typ, snímek, počet řádků konzole), `bug_report_status_changed` (stav, zda šel e-mail autorovi), `welcome_email_sent` (uvítací e-mail po registraci s pozvánkou); nikdy texty
- Nápady od uživatelů — seznam a stav
- Dotazník spokojenosti na Přehledu (po 14 dnech používání, pak 30 dní po odpovědi): spokojenost 1–5, „Co se ti fakt líbí?“ a „Co vylepšit?“ → průměrná spokojenost (`satisfaction_avg`), rozdělení (`satisfaction`), odpovědi s textem. Události `satisfaction_submitted` (známka a zda je vyplněný text, nikdy text) a `satisfaction_dismissed`. Dřívější NPS (0–10) zůstává jen jako historie v `nps_responses`
- Hodnocení Gradyho odpovědí

## 10. Detail uživatele

Plán a stav, registrace, poslední aktivita, obor, režim, úroveň, aktivní dny, časová osa událostí (typy, ne obsah), využití sekcí, spotřeba a náklad AI, generování, pracovníci, zpětná vazba. Bez obsahu kontaktů, obchodů, úkolů a zpráv.

## 11. Průzkumník

Libovolná událost z katalogu × výpočet (počet, unikátní uživatelé, součet nebo průměr číselné vlastnosti) × období × seskupení (den / týden / měsíc) × segment. Pohledy jdou uložit.
