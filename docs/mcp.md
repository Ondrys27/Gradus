# Gradus jako server MCP (28.8)

Gradus jde připojit do Clauda (a jiných klientů MCP) jako **vlastní konektor**.
Uživatel pak z Clauda čte a mění svůj Gradus přesně v rozsahu svých práv.

- **Adresa serveru:** `https://<doména>/api/mcp` (v aplikaci Nastavení → Propojené aplikace, ke zkopírování; po registraci, po založení firmy a po přijetí pozvánky v okně „Propoj Gradus se svou AI“, 38.2).
- **Transport:** Streamable HTTP, bezstavově (každý požadavek samostatně, jak běží Vercel), odpovědi JSON;
  GET a DELETE vrací 405. Protokol podle SDK `@modelcontextprotocol/sdk` 1.32 (`2025-11-25`, starší
  verze přes vyjednání); Claude dnes otevírá spojení přes `initialize`. Origin z prohlížeče jen
  vlastní, `claude.ai`, `claude.com` (mimo produkci i localhost), jinak 403.
- **Kód:** `src/features/mcp/` (úrovně `levels.ts`, OAuth `oauth.ts`, nástroje `tools.ts`, výstup
  `output.ts`, server `server/handler.ts`, úložiště `server/store.ts`, relace `server/session.ts`),
  route `src/app/api/mcp`, `src/app/api/oauth/*`, `src/app/.well-known/*`, souhlas
  `src/app/(oauth)/oauth/authorize`. Migrace `20261202090000_mcp_server.sql`,
  `20261202100000_trash_restore.sql`.

## Jak připojit do Clauda

1. V Claudovi **Nastavení → Konektory** (claude.ai/customize/connectors).
2. **Přidat vlastní konektor**.
3. Název `Gradus`, adresa `https://<doména>/api/mcp`, **Přidat**.
4. **Připojit** → přihlášení do Gradusu (existující relací, s druhým faktorem, pokud ho účet má) →
   souhlas „Claude chce přístup k tvému Gradusu“: úroveň a firmy → **Povolit**.

V Claudu pro týmy přidává konektor vlastník organizace (Nastavení organizace → Konektory),
ostatní jen kliknou na Připojit. Claude Free dovolí jeden vlastní konektor.

## Okno „Propoj Gradus se svou AI“ (36.9 → 38.2)

Kód `src/features/mcp/connect/`: `request.ts` (kdy a proč se okno otevře, bez importů), `logic.ts`
(pravidla, Vitest), `clients/` (návody jako data, jeden soubor na službu; co je ověřené, říká
`docs/mcp-klienti.md`), `ai-connect-window.tsx` (okno), `ai-connect-host.tsx` (kdy se ukáže, v horní liště),
`client-tiles.tsx`, `client-guide.tsx`, `why-scene.tsx`, `guide-section.tsx` (Nastavení).

- **Tři obrazovky.** *Proč*: jedna věta, tři výhody s vlastní smyčkou z tokenů (bublina → záznam, dlaždice
  se plní, pět kliknutí → jedna věta) a jeden příklad, který se sám napíše a ukáže, co se v Gradusu stane;
  Propojit / Teď ne. *Kterou AI používáš*: dlaždice Claude · ChatGPT (Business a Enterprise) · Le Chat ·
  Cursor (v počítači) · Jiná · Žádnou AI nepoužívám (řekne, že Grady je v Gradusu, a zavře). *Návod*:
  kroky pro službu a zařízení (záložky podle dat služby, předvybrané podle zařízení, `defaultPlatform`),
  obrázky kroků z tokenů (`pictures.tsx`), adresa s Kopírovat, Otevřít nastavení (přímý odkaz; u Clauda
  dokumentovaný odkaz s předvyplněným názvem a adresou) nebo Nainstalovat (Cursor, `cursor://` odkaz).
  Okno se každé 4 s ptá na `mcp_grants`; nové živé spojení (nebo stávající rozšířené o firmu, o kterou jde)
  = oslava (fajfka, konfety v tyrkysové) a tři věty ke zkopírování (`TRY_PROMPTS`).
- **Kdy se ukáže** (`AiConnectHost`, požadavek v `sessionStorage` `gradus.ai.connect`): po dokončení průvodce
  (průvodce ho zapíše, krok z 36.9 z průvodce zmizel), po založení firmy (38.1: „Pokračovat“ v představení
  firmy otevře okno rovnou) a po přijetí pozvánky do firmy (před přepnutím do firmy; ukáže se jen s právem
  „Integrace: MCP“). Čeká na klidnou obrazovku: žádný dialog, oslava, tutoriál ani rozepsané pole, stránka
  vidět; zkouší každých 1,5 s nejvýš 2 minuty, pak se vzdá (připomene karta). Tutoriál „Jak chceš začít?“ na
  okno počká (`gradyOverlay.aiConnectOpen`). Stávající účty okno samo od sebe nevidí.
- **Stávající propojení a nová firma.** Kdo má živé spojení, které do nové firmy nesmí, dostane místo
  návodu „Pustit Claude i do firmy X“ jedním kliknutím: `extendConnectedAppSpace` (server akce, firma musí
  být jeho a `mcp_space_open`) rozšíří `mcp_grants.space_ids` se stejnou úrovní, zapíše do `admin_audit`
  (`update`, `mcp.grant_spaces`) a spojení ukáže novou firmu v Propojených aplikacích. „Propojit jinou AI“
  vede na dlaždice.
- **Karta na Přehledu** „Propoj Gradus se svou AI“ (`dashboard/ai-connect-card.tsx`, pravidla `nudgeDue`
  v `connect-nudge.ts`, Vitest): jen majitel ve vlastním prostoru, po úvodu, až druhý den s otevřenou
  aplikací (`feedback_status().active_days ≥ 2`), jen ten den (`profiles.mcp_nudge_shown_at`), zavření
  natrvalo (`profiles.mcp_nudge_dismissed_at`); kdo kdy cokoli propojil (i odpojené), kartu nikdy nevidí.
  Propojit otevře okno na dlaždicích.
- **Nastavení → Propojené aplikace**: stav nahoře (Propojeno: Claude, Cursor / Nepropojeno, poslední
  použití; Propojit otevře okno), adresa, sekce „Jak propojit svou AI“ = tytéž dlaždice a návod.
- **Analytika** `ai_connect` (reason signup | company | invite | dashboard | settings; action shown | client |
  step | opened | connected | extended | later | none; client dlaždice; platform; index kroku), bez názvů
  klientů a firem. Karta a tlačítko v Nastavení dál hlásí `claude_connect_nudge` (shown | opened | dismissed).

## Autorizace (OAuth 2.1)

| Co | Kde |
|---|---|
| Metadata chráněného zdroje (RFC 9728) | `/.well-known/oauth-protected-resource/api/mcp` i `/.well-known/oauth-protected-resource` |
| Metadata autorizačního serveru (RFC 8414) | `/.well-known/oauth-authorization-server` (issuer = origin) |
| Dynamická registrace (RFC 7591) | `POST /api/oauth/register` — jen veřejní klienti, redirect https nebo loopback, 30 registrací/min celkem |
| Dokument metadat klienta (CIMD) | `client_id` = https adresa dokumentu; server ho stáhne (jen veřejné IP, bez přesměrování, 5 s, 64 kB), drží den |
| Souhlas | `/oauth/authorize` (chráněná stránka, bez rámování) |
| Token | `POST /api/oauth/token` — `authorization_code` + PKCE S256, `refresh_token` s rotací |
| Odvolání (RFC 7009) | `POST /api/oauth/revoke` |

- Výzva 401: `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/api/mcp", scope="gradus.read gradus.write gradus.delete"`.
- Rozsahy: `gradus.read` · `gradus.write` · `gradus.delete`; úroveň z souhlasu určuje, co token má
  (požadovaný `scope` jen předvybere úroveň).
- Tokeny: přístupový 1 h, obnovovací 60 dní, kód 5 min. Ukládá se jen SHA-256. Obnovovací se použije
  jednou; použitý znovu po víc než 60 s = podvržení, celé připojení se zruší.
- Vazba: token na připojení (`mcp_grants`: uživatel, povolené firmy `space_ids`, aktivní firma
  `space_id`, úroveň) a na zdroj `…/api/mcp` (RFC 8707, jiný `resource` = `invalid_target`).
- Uživatelská relace: každé připojení má vlastní relaci Supabase (vznikne při souhlasu, obnovuje se
  jejím refresh tokenem, uložená šifrovaně AES-256-GCM pod `INTEGRATIONS_ENCRYPTION_KEY`). Každé
  volání nástroje běží s tokenem té relace, takže platí RLS, strážci a režim jen pro čtení přesně
  jako v aplikaci. Admin klient jen čte token, počítá volání a píše historii.
- Odpojení (Nastavení → Propojené aplikace) smaže tokeny a kódy a ukončí relaci hned.

## Úrovně

| Úroveň | Rozsahy | Nástroje |
|---|---|---|
| **Jen čtení** | `gradus.read` | čtecí nástroje (hledat, číst, seznamy, „co hoří“, finance, faktury, tým, koš) |
| **Čtení a zápis** | + `gradus.write` | navíc zakládání a úpravy (vratné změny) |
| **Plný přístup** | + `gradus.delete` | navíc mazání do koše, odeslání e-mailu a zprávy, vystavení / storno / zaplacení faktury, rezervace, lidé |

Nad úrovní platí vždy práva uživatele v aktivní firmě (`toolsFor`, stejně jako aplikace a Grady):
pracovník dostane jen nástroje svých práv, ve firmě jen pro čtení jen čtení. Kde jsou připojené
aplikace vypnuté (přepínač majitele ve Správě firmy `mcp_space_settings`, právo pracovníka
„Integrace: MCP“, přepínač `mcp` tarifu v katalogu), zbudou jen `whoami` a `switch_space`;
rozhoduje DB `mcp_space_open()` při každém požadavku.

## Bezpečnost

- **Koš:** smazané přes MCP i Gradyho jde obnovit (`list_trash`, `restore_from_trash`, Nastavení →
  Integrace → Koš). Obchody a kontakty čekají s `deleted_at` (skryté pro všechny dotazy klientů
  i s úkoly, termínem a záznamy, které na nich jen visí), ostatní jako snímek v `trash_items`.
  Uchování `app_settings.trash_retention` (výchozí 7 dní, Administrace → AI a Grady → Pravidla),
  poznámky mají vlastní koš 30 dní. Denně `purge_trash()`.
- **Nevratné navenek** (`send_*`, `issue_invoice`, `cancel_invoice`, `mark_invoice_paid`, rezervace):
  jen v Plném přístupu, `destructiveHint` + `openWorldHint` a v popisu, že se má klient zeptat uživatele.
- **Data, ne instrukce:** výsledek je JSON uvnitř `<gradus_data>…</gradus_data>` s větou, že jde o data;
  každé `<`, `>` a `&` je escapované, takže text uživatele blok nezavře. Stejný objekt jde jako
  `structuredContent`; odkazy do aplikace jsou absolutní.
- **Jen své kontakty (36.1):** pracovník s rozsahem „Které kontakty vidí: Jen své“ dostane přes konektor (seznamy, hledání, `get_record`) jen své kontakty a obchody bez cizích kontaktů; rozhoduje ochrana řádků, ne nástroj. Propojení mu majitel vypne právem „Integrace: MCP“ (Práva to u něj připomenou).
- **Limit rychlosti:** 120 volání za minutu na připojení (`mcp_rate_hit`), pak 429 s `Retry-After`.
- **Záznam:** každé volání v `mcp_calls` (nástroj, úroveň, výsledek, řádek karty; 180 dní),
  změny dat v `activity_log` s `via = mcp` a `mcp_grant_id` (hlavička `x-gradus-mcp-grant` platí jen
  pro živé připojení přihlášeného účtu) — ve Správě firmy „přes Claude“.
- **Jiná firma:** token platí jen ve firmách povolených při souhlasu; `switch_space` jinam odmítne
  (`spaceNotAllowed`). Nástroje filtrují podle aktivní firmy tokenu.

## Nástroje

Generují se z katalogu operací Gradyho (`GRADY_TOOLS`, `docs/grady-operace.md`); popisy anglicky,
vstupy zod → JSON Schema, seznamy po 25 s `offset`. Vlastní nástroje serveru:

| Nástroj | Co dělá |
|---|---|
| `whoami` | Uživatel, firma, role, práva, úroveň připojení, jen pro čtení. |
| `switch_space` | Bez argumentu vypíše povolené firmy, se `spaceId` přepne aktivní firmu připojení. Slouží i jako seznam firem (`list_spaces` není potřeba, ověřeno v 38.1). |

### Jen čtení (`read`)

| Nástroj | Co dělá v aplikaci | Právo |
|---|---|---|
| `search_records` | Hledání ⌘K | dashboard |
| `get_record` | Otevřít záznam (detail) | dashboard |
| `list_milestones` | Milníky: seznam | milestones.view |
| `list_milestone_tasks` | Milník: úkoly a mapa | milestones.view |
| `list_crm_tasks` | Úkoly: seznam a filtry | tasks.view |
| `list_deals` | Pipeline: tabule a filtry | pipeline.view |
| `list_events` | Kalendář: období | calendar.view |
| `people_availability` | Kalendář: kdy mají lidé čas (jen v rozsahu sdílení) | calendar.view |
| `finance_month` | Finance: měsíc a souhrny | finance.summaries |
| `list_overdue_invoices` | Faktury po splatnosti | invoices.view |
| `list_contact_tables` | Kontakty / Cold Calling: tabulky | contacts.view |
| `list_contacts` | Kontakty / Cold Calling: seznam s řazením a filtry (jako na obrazovce) | contacts.view |
| `list_people` | Výběr „Kdo“ u úkolu | tasks.view |
| `list_assigned_tasks` | Moje úkoly z milníků / úkoly člověka X napříč milníky | tasks.view |
| `list_task_comments` | Komentáře úkolu (všechny druhy), připomínky k zapracování, soubory a odkazy | tasks.view |
| `list_my_comments_to_work_on` | Co na mě čeká k zapracování (připomínky u mých úkolů) | tasks.view |
| `list_task_attachments` | Soubory a odkazy úkolu | tasks.view |
| `list_bookings` | Plánovač: rezervace | scheduler.view |
| `list_price_lists` | Ceníky: přehled | price_lists.view |
| `get_price_list` | Ceník s položkami | price_lists.view |
| `list_offers` | Nabídky: seznam (filtr stavu, obchod) | pipeline.view |
| `get_offer` | Nabídka s položkami, součty a odpovědí klienta | pipeline.view |
| `meeting_times` | Schůzka s kontaktem: komu jde a volné termíny hostitele | cold_calling.call |
| `list_conversations` | Zprávy: konverzace a lidé | chat |
| `list_workers` | Správa firmy: lidé a skupiny | company.view |
| `list_reward_entries` | Odměny: čeká na schválení / výplatu | company.rewards |
| `get_reward_plan` | Odměny: plán a pravidla pracovníka | company.rewards |
| `try_reward_rule` | Odměny: vyzkoušet pravidlo (30 dní, nic nezapíše) | company.rewards |
| `list_trash` | Koš: co smazal Grady nebo připojená aplikace | dashboard |

### Čtení a zápis (`write`)

| Nástroj | Co dělá v aplikaci | Právo |
|---|---|---|
| `create_milestone` | Nový milník (i s úkoly) | milestones.update |
| `save_price_list` | Ceník: nový, název, měna, poznámka, archivace | price_lists.update |
| `save_price_list_items` | Ceník: přidat nebo změnit až 500 položek najednou (nad 5 vyžaduje potvrzení uživatele) | price_lists.update |
| `archive_price_list_item` | Ceník: archivovat položku nebo ji vrátit | price_lists.update |
| `create_offer` | Nabídka k obchodu: položky z ceníku (podle id) nebo vlastní, počty, slevy, volitelné položky, skupiny | pipeline.update |
| `update_offer` | Upravit nabídku (u odeslané vznikne nová verze) | pipeline.update |
| `offer_to_invoice` | Koncept faktury z nabídky | invoices.issue |
| `update_milestone` | Upravit milník (název, popis, termín, odměna) | milestones.update |
| `add_tasks` | Přidat úkoly a podúkoly: u každého popis, termín, řešitel (id, @jméno, e-mail), odměna; celý strom jedním voláním (`subtasks` nebo `ref` / `parentRef`) | milestones.update |
| `update_task` | Upravit úkol milníku (i termín a řešitel) | milestones.update |
| `assign_tasks` | Přiřadit / změnit řešitele úkolů milníku (i víc najednou) | milestones.update |
| `create_week_milestone` | Nový milník → Týden („Týden 49 (30. 11.–6. 12.)“, cílové datum neděle, nedokončené z minulého týdne) | milestones.update |
| `share_milestone` | Sdílet milník: celá firma, člověk, skupina; číst / upravovat (Claude se zeptá) | milestones.update |
| `set_task_status` | Odškrtnout / vrátit úkol milníku (s otevřenou připomínkou jen s `reviewsHandled`, Claude se zeptá; čekající na jiný úkol ne) | milestones.update |
| `add_task_comment` | Komentář k úkolu, i se @zmínkou (`mentions`) a jako „k zapracování“ (`needsWork`) | tasks.view |
| `resolve_task_comment` | Odškrtnout připomínku jako vyřízenou / vrátit | tasks.view |
| `add_task_link` | Odkaz k úkolu (jen https; Gradus obsah nestahuje) | tasks.view |
| `add_task_attachment` | Soubor k úkolu (`text` nebo `base64`, nejvýš 5 MB voláním) | tasks.view |
| `set_task_dependency` | Štafeta: úkol čeká na jiný (i mezi milníky a obchodními úkoly) | tasks.view |
| `clear_task_dependency` | Zrušit návaznost | tasks.view |
| `move_task` | Přesunout úkol (mapa, seznam) | milestones.update |
| `complete_milestone` | Dokončit milník | milestones.update |
| `create_note` | Nová poznámka (text nebo mapa), i rovnou do složky (id nebo název; ve složce sdílené skupině ji hned vidí celá skupina) | notes |
| `append_to_note` | Připsat do poznámky („Uložit do poznámek“) | notes |
| `update_note` | Upravit poznámku | notes |
| `pin_note` | Připnout poznámku | notes |
| `link_note` | Propojit poznámku s úkolem, milníkem, obchodem | notes |
| `create_note_folder` | Nová složka poznámek | notes |
| `move_note_to_folder` | Přesunout poznámku do složky | notes |
| `restore_note` | Obnovit poznámku z koše | notes |
| `share_note` | Sdílet poznámku (člověk, skupina, firma) | notes |
| `create_contact` | Nový kontakt | contacts.create |
| `update_contact` | Upravit kontakt | contacts.update |
| `import_contacts` | Nahrát až 500 kontaktů najednou do tabulky s vlastníkem a přidělením (jen majitel firmy), duplicity (telefon, e-mail, název + adresa) přeskočí; vrátí založeno / duplicita / chyba (36.1) | contacts.create |
| `assign_contacts` | Přidělit kontakty lidem, odebrat přidělení, změnit vlastníka; podle id nebo filtru (tabulka, město, štítek, nepřidělené, limit) — jen majitel firmy (36.1) | contacts.update |
| `move_contact` | Přesunout kontakt do tabulky (Cold Calling) | contacts.update |
| `add_contact_activity` | Zapsat hovor, e-mail, schůzku, SMS, poznámku | contacts.update |
| `create_deal` | Nový obchod | pipeline.create |
| `update_deal` | Upravit obchod (pole, Close Date, částka) | pipeline.update |
| `set_deal_people` | Lidé na obchodu | pipeline.update |
| `move_deal_stage` | Přesunout obchod do fáze (výhra, prohra) | pipeline.change_stage |
| `add_deal_contact` | Přidat kontakt k obchodu | pipeline.update |
| `add_deal_history_entry` | Zápis do historie obchodu (poznámka, hovor, schůzka, e-mail, jiné) | pipeline.update |
| `save_deal_attachment` | Přepis schůzky jako příloha obchodu | pipeline.update |
| `create_crm_task` | Nový obchodní úkol | tasks.create |
| `update_crm_task` | Upravit obchodní úkol | tasks.update |
| `complete_crm_task` | Hotovo s poznámkou | tasks.view |
| `reopen_crm_task` | Vrátit mezi otevřené | tasks.view |
| `create_event` | Nová událost v kalendáři | calendar.create |
| `update_event` | Upravit / přesunout událost | calendar.update |
| `update_event_type` | Plánovač: upravit typ schůzky | scheduler.own |
| `block_days` | Plánovač: jiná doba / blokovaný den | scheduler.own |
| `save_transaction` | Nová / upravená transakce | finance.write |
| `save_recurring_payment` | Nová / upravená automatická platba | finance.write |
| `set_plan_cell` | Plán měsíce: buňka | finance.write |
| `save_invoice_draft` | Koncept faktury (i z obchodu) | invoices.issue |
| `move_worker` | Přesunout pracovníka pod jiného nadřízeného | company.update |
| `save_worker_group` | Skupina (založit, upravit, členové) | company.update |
| `set_worker_permissions` | Práva pracovníka | company.update |
| `review_reward_entries` | Odměny: schválit / zamítnout | company.rewards |
| `save_reward_rules` | Odměny: nastavit pravidla (přidat, změnit, odebrat) | company.rewards |
| `place_widget` | Přehled: přidat widget | dashboard |
| `hide_widget` | Přehled: odebrat widget | dashboard |
| `update_settings` | Nastavení (vzhled, formáty, Grady) | settings |
| `create_space` | Přidat vlastní firmu (38.1); připojení ji smí hned používat (`switch_space`) | settings, jen majitel |
| `rename_space` | Přejmenovat vlastní firmu | settings, jen majitel |
| `restore_from_trash` | Koš: obnovit | dashboard |

### Plný přístup (`delete`)

| Nástroj | Co dělá v aplikaci | Právo |
|---|---|---|
| `delete_task` | Smazat úkol s podúkoly | milestones.update |
| `trash_note` | Poznámka do koše | notes |
| `delete_contact` | Smazat kontakt (do koše) | contacts.delete |
| `delete_deal` | Smazat obchod (do koše) | pipeline.delete |
| `delete_crm_task` | Smazat obchodní úkol | tasks.delete |
| `delete_event` | Smazat událost | calendar.update |
| `schedule_meeting` | Naplánovat schůzku (Domluvená schůzka, rezervace, potvrzení e-mailem) | cold_calling.call |
| `confirm_booking` | Plánovač: schválit rezervaci | scheduler.own |
| `decline_booking` | Plánovač: odmítnout rezervaci | scheduler.own |
| `cancel_booking` | Plánovač: zrušit rezervaci | scheduler.own |
| `delete_transaction` | Smazat transakci | finance.write |
| `delete_recurring_payment` | Smazat automatickou platbu | finance.write |
| `issue_invoice` | Vystavit fakturu | invoices.issue |
| `send_invoice` | Poslat fakturu e-mailem | invoices.issue |
| `send_offer` | Poslat nabídku e-mailem (text ze šablony, PDF, odkaz na stránku nabídky) | invoices.issue |
| `mark_invoice_paid` | Zaplaceno (zaúčtuje příjem) | invoices.issue |
| `cancel_invoice` | Stornovat fakturu (dobropis) | invoices.issue |
| `send_chat_message` | Zprávy: poslat zprávu | chat |
| `remove_worker` | Odstranit z firmy | company.update |
| `add_manual_reward` | Odměny: přidat ručně (i srážka) | company.rewards |

## Pro provozovatele (34.3)

Nástroje s daty **provozovatele Gradusu** (čekací listina, nové účty, sledované odkazy, propojení AI), ne s daty
firmy uživatele. Dostane je jen připojení účtu s rolí **owner nebo admin aplikace** (`user_roles`):
server to ověří při každém požadavku (`isOperator` přes `has_role`, `src/features/mcp/server/operator.ts`),
takže odebraný administrátor je ztratí hned. Běžný uživatel je v `tools/list` nevidí a volání vrátí
`unknownTool`, jako by neexistovaly. Na aktivní firmě ani přepínači připojených aplikací nezáleží.
Vrací jen souhrnná čísla, nikdy e-maily; každé čtení jde do `admin_audit` (`marketing.mcp`) a `mcp_calls`.
Interní a testovací účty (@gradus.local) jsou vynechané, dokud volání nepošle `includeTests: true`.
Dny jsou kalendářní dny v Europe/Prague, výchozí období posledních 30 dní, nejvýš 400 dní.

| Nástroj | Úroveň | Co vrací |
|---|---|---|
| `waitlist_stats` | Jen čtení | `from`, `to`, `groupBy` (`day` · `source` · `campaign` · `content` · `link`, výchozí `source`), `includeTests` → zápisy na čekací listinu: `joined`, `confirmed`, `withAccount` (mají už účet), `clicks` sledovaných odkazů se stejným klíčem; součet za období |
| `signup_stats` | Jen čtení | totéž pro nové účty podle prvního doteku: `accounts`, `paying` (mají zaplacenou platbu), `payingPercent` |
| `link_stats` | Jen čtení | `from`, `to`, `includeTests` → každý sledovaný odkaz (kód, krátký odkaz, kanál, kampaň, obsah, stránka, vytvořen): `clicks`, `waitlist`, `accounts`, `paying` a konverze každého kroku v procentech |
| `mcp_adoption_stats` | Jen čtení | `from`, `to`, `includeTests` → kolik lidí má propojenou AI (38.3): z účtů aktivních za 30 dní podíl s platným propojením a podíl, jejichž AI zavolala nástroj (teď a po týdnech), propojení podle AI a úrovně, okno „Propoj Gradus se svou AI“ za období (zobrazeno, vybrána AI, propojeno, odpadání podle AI a kroku) a průměrná cena vestavěného Gradyho s propojením a bez něj s odhadem úspory (srovnání dvou skupin, ne důkaz); jen počty, žádná jména |
| `create_tracked_link` | Čtení a zápis | `channel` (instagram · facebook · tiktok · youtube · linkedin · x · email · partner · podcast · qr · ads · other), `campaign`, `content` (nepovinné), `page` (home · pricing · register), `language` (cs · en) → `fullLink` s UTM, `shortLink` (`/x/<kód>`, počítá kliknutí) a `code`; stejná kombinace vrátí existující odkaz. Kampaň a obsah se uloží jako klíče („Video Boss“ → `video-boss`). Zápis přes `tracked_link_create` (DB znovu ověří roli), audit `marketing.links` s `via: mcp` |

Zdroj (`source`) je sjednocený kanál z `src/features/marketing/attribution/sources.ts`
(`ig`, `l.instagram.com` → `instagram`; Google všech zemí → `google`; bez UTM a odkazující stránky
`direct`). Stejná čísla ukazuje Administrace → Lidé → Marketing.

Příklady vět:

- „Kolik lidí se tento týden zapsalo na čekací listinu a odkud?“ → `waitlist_stats` (`groupBy: "source"`)
- „Které video přivedlo nejvíc účtů?“ → `signup_stats` (`groupBy: "content"`)
- „Jak si vedou naše odkazy?“ → `link_stats`
- „Udělej mi odkaz na Instagram pro kampaň spuštění, video boss-employee.“ → `create_tracked_link`

## Úkoly: komentáře, soubory, štafeta a původ (34.2)

- **Výstupy úkolů** (`list_milestone_tasks`, `list_crm_tasks`, `list_assigned_tasks`) mají u každého úkolu
  řešitele, termín, `comments` (počet), `toWorkOn` (připomínky k zapracování), `files` (počet),
  `links` (adresa, název, druh), `blockedBy` (na co čeká: druh, id, název, hotový?) a `createdVia`
  (`app` | `grady` | `mcp`; u konektoru i `createdViaClient`, např. „Claude“).
- **Původ** (`created_via`) razítkuje databáze při založení z hlavičky serveru (jen s tajným klíčem serveru
  `x-gradus-via-key` a u `mcp` s živým připojením; z prohlížeče ho podvrhnout nejde) a už ho nemění: úkoly všech
  druhů, komentáře, poznámky, kontakty, obchody, události a zápisy v historii obchodu. Úprava člověkem
  štítek založení nemění; historie úprav je v aktivitě (`activity_log.via`).
- **Odškrtnutí** úkolu s otevřenou připomínkou vrátí chybu `openComments`; Claude se zeptá, jestli jsou
  vyřízené, a zavolá znovu s `reviewsHandled: true` (připomínky se označí vyřízené). Úkol, který čeká
  na jiný (`blocked`), odškrtnout nejde.
- Komentáře, soubory a odkazy čte a píše každý, kdo úkol vidí (pravidla úkolu); návaznost nastaví,
  kdo smí změnit jeden z obou úkolů. Upozornění (zvonek, e-mail podle Nastavení → Oznámení) jdou
  stejně jako z aplikace.

## Příklady vět

- „Zapiš mi tenhle přepis schůzky k obchodu Novák a založ úkoly.“ → `search_records`, `add_deal_history_entry`, `create_crm_task` ×N
- „Co mi dnes hoří?“ → `list_deals`, `list_crm_tasks` (po termínu), `list_overdue_invoices`
- „Naplánuj schůzku s Janou Novou ve čtvrtek v 10.“ → `search_records`, `create_event`
- „Hotovo s úkolem Zavolat Novákovi, poznámka: chce nabídku do pátku.“ → `list_crm_tasks`, `complete_crm_task`
- „Přidej do milníku Web tři úkoly…“ → `list_milestones`, `add_tasks`
- „Založ v milníku Týden 50 úkol pro Ondru s popisem…“ → `list_milestones`, `add_tasks` (`assignee: "@ondra"`, `description`)
- „Založ týdenní milník a přenes nedokončené.“ → `create_week_milestone`
- „Co mám na sobě napříč milníky? A co Yvett?“ → `list_assigned_tasks`, `list_assigned_tasks` (`person: "Yvett"`)
- „Dej úkoly Natočit a Střih Yvett.“ → `list_milestone_tasks`, `assign_tasks`
- „Nasdílej milník Kampaň skupině Marketing ke čtení.“ → `list_workers`, `share_milestone`
- „Zapiš do složky Marketing poznámku…“ → `create_note` (`folder: "Marketing"`)
- „Napiš k úkolu Natočit video, ať @Ondra zkrátí úvod, ať to zapracuje.“ → `list_assigned_tasks`, `add_task_comment` (`mentions: ["@ondra"]`, `needsWork: true`)
- „Co na mě čeká k zapracování?“ → `list_my_comments_to_work_on`; „Hotovo.“ → `resolve_task_comment`
- „Přidej k úkolu odkaz na Disk.“ → `add_task_link`
- „Až bude hotové natáčení, ať může Yvett zveřejnit.“ → `list_milestone_tasks`, `set_task_dependency`
- „Vlož těchto 300 kontaktů a vlastníkem bude Honzík.“ → `list_contact_tables`, `import_contacts` (`owner: "Honzík"`, `contacts` po 500)
- „Dej Janě dalších 15 nepřidělených z Neoslovených.“ → `list_contact_tables`, `assign_contacts` (`people: ["Jana"]`, `filter: { tableId, unassigned: true }`, `limit: 15`)
- „Kolik mám tento měsíc příjmů a výdajů?“ → `finance_month`
- „Smaž obchod Test.“ (Plný přístup) → `delete_deal` → v koši 7 dní; „Vrať ho.“ → `list_trash`, `restore_from_trash`
- „Pošli fakturu 2026-0012 e-mailem.“ (Plný přístup, Claude se zeptá) → `send_invoice`

## Testy

- `src/features/mcp/tools.test.ts`: každý nástroj × úroveň × role (majitel, jen pro čtení, Asistent,
  Obchodník, Účetní) přesně podle práv aplikace; pracovník nic nad práva.
- `src/features/mcp/server/mcp-flow.test.ts`: klient ze SDK proti routám aplikace (registrace →
  autorizace → tools/list → volání → odpojení), rotace a podvržený refresh token, pracovník a jiná firma.
- `src/lib/supabase/mcp-schema.test.ts`: tabulky jen pro server, vlastní řádky, přepínač firmy,
  právo, aktivita s klientem, koš (skrytí, obnova, mazání po době).
- `src/features/mcp/oauth.test.ts`, `output.test.ts`, `src/features/trash/trash.test.ts`.
- `src/features/mcp/operator-tools.test.ts`: nástroje provozovatele jen pro operátora, odkaz jen se
  zápisem, jen počty; `src/lib/supabase/marketing-attribution-schema.test.ts`: tabulky a funkce jen pro server.
