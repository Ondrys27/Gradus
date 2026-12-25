# Víc vlastních firem pod jedním účtem (36.5)

Stav: **návrh, neprovedeno.** V kroku 36.5 je hotový jen nový přepínač firem (bod 3 promptu). Založení druhé vlastní firmy, pozvánky a nástroje Gradyho čekají na rozhodnutí níže. Důvod je v oddílu „Proč se to v 36.5 zastavilo“.

## Jak je to dnes

**Prostor = účet majitele.** Firma nemá vlastní identitu. Je to `auth.users.id` majitele, kterému se v SQL říká `user_id`, `owner_id` nebo `space_id`. Od kroku 22.4 se nic nepřejmenovalo.

- **Data.** Každý sdílený řádek nese `user_id` = id majitele. Do `auth.users` vede 233 cizích klíčů z veřejného schématu. Druhá firma proto nemůže mít jiný klíč než id nějakého účtu.
- **Členství.** Tabulka `memberships` má řádek `owner` pro každý účet a řádky `worker` pro firmy, kde účet pracuje. Kontrola `memberships_role_shape` vynucuje, že `owner` platí jen pro `user_id = space_id`. Majitel tedy může být jen jeden, a to účet, jehož id je id prostoru.
- **Ochrana řádků.** Pravidla na sdílených tabulkách mají tvar `(select auth.uid()) = user_id or user_id = any(section_spaces(…))`. Majitel tam vystupuje doslova jako `auth.uid() = user_id`, pracovník přes členství. Výsledky rozboru celého schématu v PGlite (všechny migrace do 20270107):
  - 353 pravidel na 185 tabulkách s RLS, z toho 289 obsahuje `auth.uid()`,
  - 122 pravidel na 67 tabulkách je jen pro majitele (žádné `member_spaces` / `section_spaces` / `permitted_spaces` / `has_*`), například `user_settings`, `invoice_profiles`, `notes`, `worker_groups`, `subscriptions`, Gradyho konverzace,
  - 264 funkcí čte `auth.uid()`, 83 z nich ho porovnává přímo s majitelem nebo prostorem (`has_section_access`, `has_permission`, `is_space_member`, `member_spaces`, `section_spaces`, `permitted_spaces`, `current_plan`, `deal_set_assignees`, `company_can_edit_worker`, `chat_set_muted_all` a další).
- **Aktivní prostor.** Cookie `active_space` → hlavička `x-gradus-space` → `current_workspace_id()`, které hlavičku přijme jen od člena. Ochrana řádků podle aktivního prostoru nejde nikdy, jen podle členství.
- **Co patří účtu a ve skutečnosti by mělo patřit firmě:**
  - `profiles`: název, logo, obor, onboarding, cesta, režim hry,
  - `user_settings`: měna, jazyk, pásmo, formáty,
  - `subscriptions` a `current_plan(user_id)` včetně zkušebky, kterou trigger zakládá každému novému účtu,
  - `invoice_profiles` a `invoice_counters` (číselná řada),
  - `billing_customers`, tedy zákazník ve Stripe,
  - stropy AI na uživatele i prostor,
  - poznámky („vždy vlastní prostor“).
- **Aplikace.** „Jsem majitel“ znamená `spaceId === user.id` nebo `session.worker === null`. Takových míst je v kódu přes 18 (`requireOwner`, předplatné, promo kódy, Grady, nástěnka, tutoriál…), k tomu `loadAccount` (`spaceId: worker?.ownerId ?? userId`) a e-maily majiteli na e-mail účtu.

## Možné cesty

### A. Firma jako technický účet, přepnutí = přihlášení za něj (zamítnuto)

Každá další firma by byla samostatný účet bez hesla. Přepínač by na serveru vystavil relaci tohoto účtu stejně jako Ukázka (27.4, `verifyOtp`). Pravidla RLS by se neměnila.

Proti:
- **Vystavování relací cizího účtu by se stalo trvalou součástí aplikace.** Každá chyba v ověření vazby účet → firma znamená převzetí účtu.
- Pracovní členství, XP a nastavení patří hlavnímu účtu. V druhé firmě by člověk byl „někdo jiný“: jiný e-mail, jiné jméno ve zmínkách, jiné připojení konektoru.
- E-maily majiteli (pozvánky přijaty, zprávy, kopie faktur, upozornění plateb) by odcházely na vymyšlenou adresu.
- Každá firma by dostala vlastní zkušebku a vlastní strop AI, takže by šly obcházet. Administrace by firmy počítala jako uživatele.
- **Nedá se na ní postavit 36.6** („Všechny firmy“ najednou, každý dotaz s RLS dané firmy). Jedna relace vidí jen jednu firmu.

### B. Firma jako technický vlastník a vlastnictví přes členství (doporučeno)

Firma dostane technický `auth.users` řádek. Ten nejde přihlásit a slouží jen jako klíč pro 233 cizích klíčů. Skutečný člověk je jejím **majitelem přes `memberships`** (`role = 'owner'`, `user_id ≠ space_id`). Stávající řádky se nemění: stará firma má dál `user_id = id účtu` a nová firma nové řádky s id technického vlastníka.

Kroky, každý samostatná migrace a samostatný commit:

1. **Pomocníci bez změny chování.**
   - Přidat `owned_spaces()` (dnes vrací `{auth.uid()}`) a `is_space_owner(_space)` (dnes `_space = auth.uid()`).
   - Přidat test ekvivalence v PGlite: pro každé pravidlo a funkci porovná výsledky staré a nové podoby na matici účtů (majitel, pracovník s různými právy, cizí účet, prázdná hlavička, podvržená hlavička). Ten test je pojistka všech dalších kroků.
2. **Pravidla RLS.** Ve všech 289 pravidlech nahradit `(select auth.uid()) = user_id` za `user_id = any((select public.owned_spaces())::uuid[])`. Generuje se skriptem po tabulkách, `drop policy` + `create policy` se stejným jménem projde nočním během. Po každé dávce musí zůstat zelený `spaces-schema.test.ts` i test ekvivalence. Přibude kontrola „spolumajitel vidí a smí totéž co majitel“.
   - **Hotovo v 37.2:** 216 pravidel na 68 tabulkách ve čtyřech migracích `20270112090*_owner_policies_*.sql` (skript `scripts/owner-rewrite-policies.ts`). Osobní tabulky (Gradyho soubory, návrhy a rozbory, vlastní připojené a odebírané kalendáře, odkazy a zmínky poznámek, „čí kalendář“ u události) zůstaly u `auth.uid()`, seznam s důvody je v `owner-equivalence.test.ts`.
3. **Funkce.** Přepsat 83 funkcí, které porovnávají majitele s `auth.uid()`, a projít zbylých ~180, kde je `auth.uid()` aktérem (ten zůstává). Patří sem i `current_workspace_id()`, `default_space_id()`, `my_spaces()` a triggery, které dosazují `user_id`.
   - **Hotovo v 37.3:** 85 funkcí ve čtyřech migracích `20270113090*_owner_functions_*.sql` (jen `create or replace` se stejnou hlavičkou a právy). Porovnání majitele jde přes `is_space_owner(x)`, seznamy vlastních prostorů přes `owned_spaces()`; funkce, které pracují ve vlastní aktivní firmě (cesta, tutoriál, XP, pravidla odměn, odebrání pracovníka), zapisují do ní místo do `auth.uid()`. Klasifikátor přehlédl `search_matches()` (proměnná `_uid` je tam prostor), přepsaná je taky. Zůstalo 11 funkcí, kde je „vlastník“ člověk (vlastník poznámky, čí je kalendář, kdo vede kontakt, jazyk zakladatele konceptu faktury), a `current_workspace_id()`, které majitele neporovnává. U každé funkce je výsledek ve sloupci 37.3 v [vic-firem-seznam.md](vic-firem-seznam.md). `owner-equivalence.test.ts` porovnává každou přepsanou funkci se starou definicí na matici účtů a všech hlaviček (`owner-function-probes.ts`, i zápisy a triggery).
   - **Pro krok 4 zbývá:** `owned_spaces()` a `is_space_owner()` přepnout na členství `owner` (dnes vrací jen vlastní účet); `default_space_id()` a `replace_reward_rules()` berou první z `owned_spaces()`, takže s víc firmami potřebují pořadí (třeba podle založení). Data, která dnes nesou id majitele jako člověka, zůstala: oznámení majiteli (`account_notifications.user_id` = prostor), majitel jako příjemce odměny (`_worker = _space`), majitel jako člen chatu a „kdo vede kontakt“ bez pracovníka (`contacts.owner_id` = prostor), `profiles` a `user_settings` firmy (cesta, režim hry, jazyk, měna, pásmo) a `presence_people()` (majitel = id prostoru).
4. **Firma jako záznam.**
   - Tabulka `spaces` (id = technický vlastník, `name` povinný, `industry`, `currency`, `locale`, `tone`, `archived_at`, `deleted_at` pro koš).
   - Pro stávající prostory jen čtecí pohled nad `profiles` a `user_settings`, takže se nic nepřepisuje.
   - `create_space()` (SECURITY DEFINER, uživatel ze session, limit na účet) založí technického vlastníka přes admin API na serveru, řádek `spaces`, členství `owner`, výchozí fáze pipeline a tabulky kontaktů.
   - Technický vlastník je vyloučený ze zkušebky, metrik, seznamu uživatelů v administraci i e-mailů.
5. **Aplikace.**
   - „Jsem majitel“ = členství `owner` v aktivním prostoru (`session.role`), ne `spaceId === user.id`.
   - Nastavení firmy (měna, jazyk, údaje na faktury) se čte z firmy.
   - E-maily majiteli jdou na e-mail člověka, ne technického účtu.
6. **Rozhraní (body 2–5 promptu).**
   - „+ Založit novou firmu“ v přepínači: název, obor, měna, jazyk.
   - Krátký úvod firmy (fáze, první milník, pozvánka) místo onboardingu účtu.
   - Přejmenovat, Archivovat a Smazat do koše s potvrzením (smazání až po 30 dnech, jako poznámky).
   - Pozvánky se jménem toho, kdo zve.
   - Nástroje `list_spaces` / `switch_space` / `create_space` pro Gradyho a konektor.

### Rozhodnutí pro Ondřeje (před krokem 4)

- **Platby.** Má druhá firma vlastní tarif, nebo jede pod tarifem člověka (např. Team = až 3 firmy)? Dnes je předplatné řádek na prostor a Stripe zákazník na prostor. Obě varianty jdou, ale každá znamená jinou migraci.
- **Zkušebka.** Nová firma bez vlastní zkušebky (dědí stav člověka), jinak jde zkušebka opakovat.
- **Strop AI.** Počítat na člověka napříč firmami (doporučuji), nebo na firmu.
- **Co zůstává člověku:** XP, odznaky, série, režim hry, poznámky, Gradyho konverzace. Doporučuji vše u člověka, jen podklady firmy (poznámky?) případně později.
- **Limit počtu vlastních firem** na tarif.

## Proč se to v 36.5 zastavilo

Prompt říká: když by cesta mohla rozbít RLS stávajících prostorů, zastavit se v kroku 1.

Cesta A RLS nemění, ale je méně bezpečná: trvale vystavuje relace cizích účtů, posílá e-maily na neexistující adresy, umožňuje obcházet zkušebku a strop AI a nejde na ní postavit 36.6.

Cesta B data nepřepisuje, ale **mění, kdo je majitel, ve 289 pravidlech RLS a desítkách funkcí**. Je to přesně ten zásah, který může rozbít ochranu řádků stávajících firem. Databáze je navíc jedna pro vývoj i produkci, takže se nesmí dělat jedním promptem bez testu ekvivalence a bez rozhodnutí o platbách.

Navrhuji rozdělit B do samostatných promptů podle kroků 1–6 výše. Kroky 1–3 nemají viditelný dopad a jdou udělat v nočním běhu, pokud test ekvivalence projde. Kroky 4–6 až po rozhodnutí o platbách.

## Co je hotové v 36.5 (bod 3)

- **Umístění.** Přepínač je v horní liště mezi hledáním a otazníkem nápovědy. Na telefonu je v nabídce profilu (avatar), z panelu Více zmizel.
- **Obsah.** Název firmy, logo a barva jako proužek ve stejném tónu jako `SpaceStripe`: tyrkysová v cizí firmě, fialová ve vlastní. Seznam zvlášť „Tvoje firmy“ a „Kde pracuješ“. U cizích je role, tedy pozice `workers.job_title`, jinak „Pracovník“, a jméno majitele.
- **Zkratka.** ⌘⇧F / Ctrl+Shift+F otevře a zavře přepínač na počítači.
- **Firmy bez názvu.** Po přepnutí do vlastní firmy bez názvu (ani v profilu, ani v údajích na faktury) se nabídne pojmenování „Jak se tvoje firma jmenuje?“. Totéž je v přepínači jako „Pojmenovat firmu“. Název se uloží do `profiles.company_name`, stejného pole jako v Nastavení → Účet. Nabídka se neukáže před dokončeným onboardingem. Událost `settings_changed` se `setting = company_name` a `value` offer | menu (bez názvu).
- **Bez migrace.** Pozice pracovníka čte `loadAccount` souběžně s ostatním z vlastních řádků `workers` (RLS).

## Bod 4 (37.4, hotovo)

- **Pořadí jména** `personName` / `personOnly` v `src/lib/person-name.ts`: zobrazované jméno, jinak @uživatelské jméno, jinak název firmy, až pak „Někdo“. `my_worker_invites()` (`owner_name`), `space_person_name()` a `chat_member_names()` mají totéž (migrace `20270114090000`), takže štítky oznámení, e-maily o úkolech a zprávách i pozvánka jméno znají. Majitel vidí u čekající pozvánky „platí do“ (`SeatChip`). Zbývá: jména z `calendar_share_*` a `chat_people()` mají vlastní výrazy v DB.

## Bod 5 (nezačatý)

- **„Někdo“.** Zástupné jméno je v překladech zhruba na 18 místech (`invites.someone`, `inbox.someone`, „Někdo z firmy“, „Někdo tě zmínil“ a další). Část míst jméno zná, jen ho nečte: například `my_worker_invites()` vrací jen `display_name` majitele, a když ho majitel nevyplnil, ukáže se „Někdo“, i když uživatelské jméno (34.4) má každý účet. Oprava je nezávislá na víc firmách a jde udělat samostatně.
- **Konektor.** `switch_space` existuje a bez `spaceId` vypíše firmy (ověřeno v `src/features/mcp/tools.ts`). `list_spaces` by byl jen jeho alias. `create_space` čeká na krok 4. Grady nástroje pro firmy nemá.

## Všechny firmy (36.6)

Hotové bez migrace a bez změny RLS, protože jde jen o pohled, ne o nový prostor.

- **Stav.** Cookie `space_view=all` vedle `active_space`, která se nemění. Zapíná ho jen `POST /api/space` s `{ space: "all" }` a jen pro účet ve víc firmách (`enterAllSpaces`). Každé přepnutí do firmy ho vypne, i odkaz `/app/prostor/<id>`. `loadAccount` ho dává do `session.allSpaces`.
- **Čtení.** Po firmách v `src/features/account/all-spaces/data.ts`, vždy klientem uživatele, s `.eq("user_id", firma)` a hlavičkou `x-gradus-space` té firmy (`setHeader`). RLS tak rozhoduje podle členství v dané firmě. Firma, jejíž čtení selže, chybí a obrazovka ji vypíše jménem.
- **Kde platí.** Přehled, Úkoly, Kalendář a zvonek. Ostatní sekce ukážou výběr firmy (`allSpacesPage`, `SectionGuard`). Nastavení a pozvánky běží dál nad aktivní firmou.
- **Grady.** V chatu dostane `<all_companies>` místo situace jedné firmy, žádné nástroje, potvrzení a vrácení akcí odmítne (`readOnly`). Před akcí se zeptá na firmu. Souhrn a proaktivní návrhy počkají, až bude člověk zase v jedné firmě.
