# Sklad a nabídky (návrh napojení, zatím se nestaví)

Zapsáno u kroku 36.4 (cenové nabídky). Sklad zatím neexistuje; tenhle dokument říká, jak se
na nabídky a ceníky později napojí, aby to šlo bez přestavby dat.

## Co už dnes existuje a sklad na tom postaví

- **Položka ceníku** (`price_list_items`, 36.3) má stabilní `id`, kód (`code`), jednotku a cenu.
  Je to místo, kde se zboží jednou pozná jako skladové.
- **Řádek nabídky** (`offers.items`, JSON) je kopie položky v okamžiku přidání a nese
  `source = { price_list_id, item_id, price, code }`. Podle `source.item_id` se dá kdykoli
  zjistit, které zboží řádek prodává, i když se mezitím změnila cena nebo název v ceníku.
  Každý řádek má vlastní stabilní `id` (zůstává i v nové verzi nabídky).
- **Množství a jednotka** jsou na řádku (`quantity` se 3 desetinnými místy, `unit`).
- **Volitelné položky** mají `optional` a po odpovědi klienta `selected`; co klient nevybral,
  se nevydává. Které řádky se „počítají“, říká jediná funkce `itemCounts()`
  (`src/features/offers/totals.ts`) a v DB `offer_totals()`.
- **Přijetí nabídky** je jeden okamžik v DB: `offer_public_decide()` nastaví `status = accepted`
  a `decided_at`. **Úspěšný obchod** je přesun do fáze `is_won` (`deals.won_at`, `deal_events`).
- **Verze**: platí jen poslední odeslaná verze (`superseded_by` u starších), přijmout jde jen ji.

## Jak se sklad napojí (budoucí krok)

1. **Skladová položka ceníku.** Nový sloupec `price_list_items.stock_item_id uuid null`
   (odkaz na novou tabulku `stock_items`: kód, název, jednotka, sledovat zásobu ano/ne).
   Položka bez odkazu je služba nebo zboží mimo sklad; nic dalšího se nemění.
2. **Rezervace při přijetí nabídky.** Po `status = accepted` (trigger na `offers` nebo konec
   `offer_public_decide`) se pro každý počítaný řádek se `source.item_id`, jehož položka má
   `stock_item_id`, zapíše pohyb `stock_movements` druhu `reserve` s `offer_id`,
   `offer_line_id` (= `id` řádku), množstvím a jednotkou. Rezervace snižuje volnou zásobu,
   ne skutečnou. Klíč (`offer_id`, `offer_line_id`, druh) je unikátní, takže opakované přijetí
   ani nová verze nic nezdvojí.
3. **Vyskladnění při úspěšném obchodu.** Přesun obchodu do fáze `is_won` (stejné místo, kde dnes
   startují odměny 29.1) převede rezervace přijaté nabídky obchodu na pohyb `issue`
   (vyskladnění). Obchod bez přijaté nabídky nevyskladní nic (nebo jen ručně).
4. **Zrušení.** Prohra obchodu nebo odmítnutí / nahrazení nabídky rezervace uvolní (pohyb
   `release`); vrácení obchodu z výhry vytvoří opačný pohyb, nikdy se nic nemaže.
5. **Jednotky.** Řádek nabídky drží jednotku textem; sklad ji porovná se `stock_items.unit`
   a při neshodě pohyb nezapíše a ukáže upozornění (žádný automatický převod).
6. **Faktura z nabídky** (`offer_to_invoice`) sklad nemění; vyskladnění řídí obchod, ne faktura.

## Proč to půjde bez přestavby

- Data nabídky se nikdy nepřepisují (odeslaná verze je zmrazená), takže pohyby skladu se mohou
  odkazovat na `offer_id` + `offer_line_id` natrvalo.
- Napojení je jen přidávací: nový sloupec s `null`, nové tabulky `stock_items` a
  `stock_movements`, trigger; existující nabídky bez skladových položek se chovají stejně.
- Kdo smí pohyby vidět a zapisovat, půjde stejně jako u nabídek podle prostoru řádku
  (`permitted_spaces`) a nového práva v katalogu (`stock: view / update`).
