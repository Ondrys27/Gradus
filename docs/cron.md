# Naplánované úlohy

Všechny úlohy spouští Vercel Cron podle `vercel.json`. Běžíme na **Vercel Hobby**: každá úloha smí běžet nejvýš jednou denně a Vercel ji spustí kdykoli během zadané hodiny (ne přesně v minutu). Častější běh vrátit až po přechodu na Vercel Pro.

## Zabezpečení

- Každá úloha jde přes `runCron()` (`src/lib/analytics/instrument.ts`), který nejdřív ověří hlavičku `Authorization: Bearer <CRON_SECRET>` (`src/lib/cron/verify.ts`, porovnání v konstantním čase). Bez ní odpoví `401` a nic nespustí.
- **Bez nastaveného `CRON_SECRET` neproběhne nic.** Proměnnou nastav ve Vercelu (Production); Vercel ji sám posílá v hlavičce.
- Každý běh se zapíše do analytiky (`cron_run`: úloha, výsledek, doba, počet). Chyba úlohy jde do `error_events` a majiteli e-mailem jako každá jiná chyba.
- Hlídá to test `src/lib/cron/cron.test.ts`: každá route v `src/app/api/cron/*` jde přes `runCron`, každá je ve `vercel.json`, žádná neběží častěji než jednou denně a každá je v tomhle dokumentu.

## Přehled

Časy jsou v UTC (Vercel Cron jinak neumí). V Česku je to v zimě +1 h, v létě +2 h.

| Úloha | Cesta | Kdy (cron) | Kdy (Česko, zima) | Co dělá a proč |
|---|---|---|---|---|
| Denní souhrn administrátorům | `/api/cron/admin-digest` | `0 2 * * *` | 3:00 | Po metrikách složí každému administrátorovi souhrn „Gradus včera“ a předá ho Resendu na jeho hodinu (`scheduled_at`, výchozí 6:00 v jeho pásmu); kde ta hodina už minula, pošle hned. Jeden na člověka a den (`admin_digest_sends`), „jen když je co hlásit“ klidný den vynechá (30.1). |
| Metriky | `/api/cron/metrics-daily` | `45 1 * * *` | 2:45 | Uloží denní metriky za včerejšek (a předvčerejšek kvůli opožděným událostem) do `metrics_daily`, ať administrace načte rok najednou. Dnešek se počítá živě. |
| Graf času volání | `/api/cron/call-time-stats` | `30 2 * * *` | 3:30 | Přepočítá sdílený graf nejlepšího času volání (`refresh_call_time_stats`). Z jednoho uživatele započítá nejvýš 30 pokusů na hodinu a den; v `call_time_stats` jsou jen země, den, hodina, pokusy, schůzky. |
| Automatické platby | `/api/cron/recurring-payments` | `0 3 * * *` | 4:00 | Zaúčtuje splatné opakované platby (`post_due_recurring_payments`) — jedna transakce na splatný den v pásmu uživatele, takže dvojí běh nic nezaúčtuje dvakrát. Pak měsíční pevné odměny pracovníků (`reward_run_monthly`, 28.2): pro aktuální měsíc v plánu, skončený měsíc vydělaný (čeká na schválení, nebo rovnou schválený); dvojí běh nic nezdvojí. Pak srovná předplatná se Stripe (`reconcile.ts`): nejvýš 200 běžících řádků s `provider=stripe` v režimu klíče, nejdéle nesrovnané první, načte předplatné ze Stripe a opraví odchylky po zmeškaném webhooku (DB nedovolí přepsat novější stav) a počet pracovníků navíc od dalšího období; souhrn (zkontrolováno, opraveno, pracovníci, chyby) do logu i odpovědi. Nakonec pošle majiteli aplikace souhrn prvních plateb a předplatných ukončených po posledním neúspěšném pokusu, které čekají (`billing_alerts_claim`, nejvýš jeden e-mail denně). Bez klíče Stripe jen zaúčtuje platby. |
| Odebírané kalendáře | `/api/cron/calendar-subscriptions` | `20 3 * * *` | 4:20 | Znovu stáhne tajné odkazy ICS odebíraných kalendářů (Nastavení → Kalendář), nejdéle nestažené první, nejvýš 200 za běh, po čtyřech najednou; uloží jen obsazené časy na 60 dní dopředu (`calendar_subscriptions.busy`), nikdy události. Zdroj, který selže, nechá poslední obsazené časy a zapíše kód chyby. Mimo cron se kalendář obnoví při otevření rezervační stránky (24.4) a v náhledu typu schůzky, když je starší než 10 minut. Potom rezervace (24.4): smaže vypršená držení termínu a počty návštěv starší dvou dnů (`scheduler_cleanup()`) a naplánuje v Resendu připomínky potvrzených schůzek, které byly při rezervaci dál než 30 dní a teď se do okna dostaly (nejvýš 500 rezervací za běh). Nakonec obousměrné propojení (28.10): obnoví kanály notifikací Googlu, kterým zbývají méně než 2 dny (žijí nejvýš týden), přečte všechna propojení Google a Apple (nejdéle nesynchronizovaná první, nejvýš 200; Apple celé okno, kvůli výskytům, které do něj vklouzly) a pošle čekající změny. |
| Úklid analytiky | `/api/cron/analytics-retention` | `15 4 * * *` | 5:15 | Smaže události, relace, záznamy využití a statistiky klíčových slov starší než 13 měsíců (`purge_analytics`) a aktivitu ve firmě starší než 180 dní (`purge_activity_log`); u serveru MCP vypršelé kódy a tokeny, staré čítače, volání starší než 180 dní a nepoužité klienty (`purge_mcp`). |
| Koš poznámek | `/api/cron/notes-trash` | `30 4 * * *` | 5:30 | Natrvalo smaže poznámky, které jsou v koši 30 dní (`purge_deleted_notes`), a co smazal Grady nebo připojená aplikace po době koše z administrace, výchozí 7 dní (`purge_trash`). |
| Přílohy zpráv | `/api/cron/chat-attachments` | `45 4 * * *` | 5:45 | Přílohy Zpráv, které nikdo rok neotevřel, přesune do koše (`trash/…` v bucketu, majitel je může obnovit); smaže soubory smazaných zpráv a nahrané soubory, které žádná zpráva neodeslala (`chat_attachments_due`, `chat_orphan_uploads`). Zprávy samy se nemažou. |
| Ranní shrnutí Gradyho | `/api/grady?task=briefing` | `0 5 * * *` | 6:00 (v létě 7:00) | Napíše ranní shrnutí (Sonnet) uživatelům, kterým je v jejich pásmu 6–10 h a souhrn je podle frekvence dnes na řadě (denně; týdně první den týdne; měsíčně 1.), ne v den onboardingu a ne když ho dnes už vyřídil první příchod. Prázdný den = žádné volání modelu. Po vyčerpání rozpočtu AI se nepíše. Od 28.9 jdou shrnutí jednou dávkou přes Message Batches API (poloviční cena), běh na dávku čeká do konce svého času; co do té doby nepřišlo, vezme zpět (nezaplatí se) a napíše se až při prvním příchodu. |
| Chyby: souhrn a úklid | `/api/cron/error-alerts` | `0 7 * * *` | 8:00 | V režimu souhrnu pošle jeden e-mail s chybami, které čekaly; smaže záznamy chyb a log e-mailů starší než 13 měsíců (`purge_error_events`, `purge_email_log`). |
| Kurzy měn | `/api/cron/exchange-rates` | `15 16 * * *` | 17:15 | Stáhne kurzy proti EUR z ECB (frankfurter.app, ~30 měn) a pro ostatní z open.er-api.com (~160 měn), oba bez klíče, do `exchange_rates`; jak který zdroj dopadl, zapíše do `exchange_rate_sources` (Administrace → Zdraví). Zdroj, který selže, nechá poslední kurzy; kurz starší než 7 dní se pro cenu nepoužije (cena v EUR). Uložené částky nikdy nepřepočítává. |
| Oznámení k úkolům | `/api/cron/task-notifications` | `30 5 * * *` | 6:30 | Zvonek „termín zítra“ a „po termínu“ řešiteli otevřeného úkolu (všechny tři druhy úkolů, jednou na úkol a termín, dny v jeho pásmu, po termínu nejvýš týden zpět; `task_deadline_notifications`). Pak ranní souhrn e-mailem: každému jeden e-mail se vším, co u úkolů čeká (volba „denní souhrn“ v Nastavení → Oznámení a okamžité, které nesebral další krok do 10 minut), nejvýš 300 lidí za běh. Nakonec smaže soubory úkolů, které nemá žádný řádek (`task_orphan_files`, starší než den), a komentáře, odkazy a soubory úkolů smazaných natrvalo (`purge_task_leftovers`). Žádná AI. |
| E-maily kontaktů z webu | `/api/cron/contact-emails` | `30 8 * * *` | 9:30 | Dohledá e-maily, které čekají ve frontě (`contact_email_lookups`, 31.3) a nikdo je nedohledal z otevřeného seznamu: nejstarší první, nejvýš jeden web najednou na doménu a jeden požadavek za sekundu (`contact_email_hosts`), šest webů souběžně, kola po nejvýš 25 s, dokud se vejdou do 45 s. Respektuje robots.txt, jen veřejné adresy, 5 s a 500 kB na stránku. Co se nevejde, počká na další běh nebo otevřený seznam. Úloha, která spadne, se vrátí do fronty, po třech pokusech skončí. Žádná AI ani placená služba. |
| Hlídání příležitostí (noční analýza) | `/api/grady?task=watch` | `0 10 * * *` | 11:00 | Dávková kontrola příležitostí pro všechny účty: zapíše návrhy do `jarvis_suggestions`. Po vyčerpání rozpočtu AI běží jen z pravidel bez modelu. Když není co říct, nic nezapíše. Od 28.9 jde pohled modelu (Haiku) jednou dávkou přes Message Batches API (poloviční cena); nejdřív vybere odpovědi předchozích dávek, co skončí během běhu, použije hned, zbytek vybere úloha Dávky Gradyho. |
| Dávky Gradyho | `/api/grady?task=batches` | `0 12 * * *` | 13:00 | Vybere skončené dávky Message Batches API (28.9, `grady_batches`): návrhy z hlídání příležitostí, které neskončily během jeho běhu, a ranní shrnutí, jejichž zrušení doběhlo pozdě. Každou odpověď zapíše do `ai_usage` za poloviční cenu (`batch`) a použije jako přímé volání; dávka se použije nejvýš jednou. Nic neposílá. |

## Co v seznamu není a proč

- **Fakturoid**: napojení bylo odstraněno, faktury jsou jen v aplikaci (CLAUDE.md → Faktury). Žádná úloha pro Fakturoid neexistuje a nemá se přidávat.
- **Nepotvrzené e-maily čekací listiny** starší 30 dní maže každé nové přihlášení na čekací listinu (`waitlist-actions.ts`), vlastní úlohu nepotřebují.
- **Půlnoční nulování časovače** neexistuje záměrně: denní součty se počítají z úseků oříznutých na den.

## Ruční spuštění

Pro kontrolu na produkci (nahraď tajemství a doménu):

```bash
curl -i -H "Authorization: Bearer $CRON_SECRET" https://<doména>/api/cron/notes-trash
```

Bez hlavičky musí přijít `401 {"error":"unauthorized"}`. Ve Vercelu je ruční spuštění i v Settings → Cron Jobs → Run.

## Nová úloha

1. Route `src/app/api/cron/<název>/route.ts`, jen `GET`, celé tělo v `runCron("<job>", request, …)`.
2. Název úlohy do `CRON_JOBS` v `src/lib/analytics/events.ts`.
3. Záznam do `vercel.json` s během nejvýš jednou denně.
4. Řádek do tabulky výše (test kontroluje cestu i čas).
