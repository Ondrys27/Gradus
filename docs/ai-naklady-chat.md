# Kolik stojí chat s Gradym (31.1)

Váša napsal: čtyři otázky v chatu a jedno přečtené PDF stály 0,80 USD. Cíl je běžná zpráva do 0,01 USD a zpráva s přílohou do 0,05 USD. Nejdřív měření, pak opravy.

## 1. Diagnóza: Vášovy záznamy v `ai_usage`

Zdroj: `ai_usage` účtu Vašek (jen čtení, 30. 11. 2026), funkce `chat` a `chat_route`. Čtyři otázky jsou zpráva A z 26. 11. a zprávy B, C, D z 27. 11. Zpráva D měla přílohu: PDF 338 kB, ze kterého `unpdf` vytáhl 6 933 znaků. Časy jsou v UTC, v Praze o hodinu víc. Ceny jsou ceníkové podle `src/config/costs.ts`: Sonnet 5.5 stojí 2 USD vstup, 2,50 USD zápis do cache, 0,10 USD čtení z cache a 10 USD výstup, vše za milion tokenů.

| Čas (UTC) | Zpráva | Funkce | Model | Vstup | Čtení z cache | Zápis do cache | Výstup | Cena | Příloha | Co cenu udělalo |
|---|---|---|---|---:|---:|---:|---:|---:|---|---|
| 26. 11. 18:37:43 | A (47 znaků), kolo 1 | chat | Sonnet | 4 327 | 0 | 40 492 | 1 043 | 0,1203 USD | ne | Do cache se zapsalo 40 tisíc tokenů stálé části, hlavně katalog všech 87 nástrojů. |
| 26. 11. 18:37:47 | A, kolo 2 | chat | Sonnet | 5 628 | 40 492 | 0 | 207 | 0,0174 USD | ne | Další kolo nástrojů četlo stálou část z cache, platilo jen kontext a výsledek nástroje. |
| 26. 11. 18:37:51 | A, kolo 3 | chat | Sonnet | 5 920 | 40 492 | 0 | 399 | 0,0199 USD | ne | Třetí kolo: totéž, a protože se nekešovala konverzace, platilo historii znovu za plnou cenu. |
| 27. 11. 21:02:26 | B (35 znaků) | chat_route | Haiku | 202 | 0 | 0 | 4 | 0,00002 USD | ne | Výběr modelu stál zanedbatelně, ale vybral Sonnet. |
| 27. 11. 21:02:33 | B | chat | Sonnet | 1 340 | 0 | 42 902 | 478 | 0,1147 USD | ne | Krátká otázka zapsala do cache 43 tisíc tokenů, protože katalog nástrojů jde do každého volání. |
| 27. 11. 21:18:16 | C (178 znaků), kolo 1 | chat | Sonnet | 4 | 0 | 44 851 | 1 222 | 0,1244 USD | ne | Po 16 minutách cache vypršela (platí 5 minut), takže se celý prompt zapisoval znovu. |
| 27. 11. 21:18:32 | C, kolo 2 (`create_milestone`) | chat | Sonnet | 2 | 44 851 | 2 890 | 362 | 0,0153 USD | ne | Kolo po nástroji četlo z cache, a tak stálo osminu prvního. |
| 27. 11. 21:51:54 | D (43 znaků) + PDF, kolo 1 | chat | Sonnet | 4 | 0 | 49 308 | 278 | 0,1261 USD | ano (6 933 znaků textu) | Po 33 minutách znovu zápis celého promptu. PDF přidalo asi 3 tisíce tokenů, tj. přibližně 0,007 USD. |
| 27. 11. 21:51:58 | D, kolo 2 (`create_deal`) | chat | Sonnet | 2 | 49 308 | 770 | 422 | 0,0111 USD | ano | Kolo po nástroji, z cache. |
| 27. 11. 21:52:02 | D, kolo 3 | chat | Sonnet | 2 | 50 078 | 520 | 433 | 0,0106 USD | ano | Závěrečná odpověď, z cache. |

**Součet:** A 0,158 + B 0,115 + C 0,140 + D 0,148 = **0,56 USD za čtyři zprávy** (27. 11. samotný 0,40 USD). Za celou dobu má Vašek v chatu útratu 0,77 USD a s ranními souhrny 0,82 USD; to je těch 0,80 USD, které viděl v administraci. Zpráva E z 29. 11. (27 znaků) už běžela na Haiku se stejně velkým promptem (42 901 tokenů zapsaných do cache) a stála 0,0061 USD.

### Odpovědi na otázky zadání

- **Šlo PDF modelu celé jako dokument při každé další zprávě?** Ne. Server z PDF vytáhl text (6 933 znaků, zhruba 3 tisíce tokenů) a ten šel jen se zprávou D. Další zprávy by dostaly prvních 4 000 znaků. Na ceně se PDF podílelo asi 0,007 USD z 0,56.
- **Chyběla nebo nefungovala cache promptu?** Cache funguje uvnitř jedné zprávy: kola 2 a 3 četla 40–50 tisíc tokenů za dvacetinu ceny. Mezi zprávami se ale nepřečetla ani jednou. Zprávy přišly 16 a 33 minut po sobě a cache platí 5 minut, takže každá nová zpráva zapsala celý prompt znovu za 1,25× cenu vstupu. Výpočet úspor z 28.9 počítal s tím, že se stálá část čte z cache „od druhé zprávy“. U skutečného používání to neplatilo.
- **Byl kontext příliš velký?** Ano, a to je hlavní příčina. Katalog všech 87 nástrojů má **38 348 tokenů** (změřeno přes `count_tokens`, 70 540 znaků JSON). Šel do každého volání, i do „ahoj“. K tomu povaha Gradyho 4 151 tokenů a situace, tarify a poznámky 1–6 tisíc. Každé volání tak mělo 43–50 tisíc tokenů a nástroje z toho tvořily 80 %.
- **Smyčka nástrojů (víc volání na jednu odpověď)?** Zprávy A, C a D měly 2–3 kola. Další kola stála díky cache 0,011–0,020 USD, dohromady 0,074 USD (13 %). Smyčka cenu zvedla, ale nezpůsobila ji.
- **Zvolil automatický výběr (27.3) Sonnet nebo Opus?** Sonnet, u všech čtyř zpráv. U B rozhodlo volání `chat_route`, u A a C pravidla (záměr, víc věcí najednou), u D pravidlo „soubor = Sonnet“. Opus nikdy. Na Haiku by stejný prompt stál zhruba dvacetinu, jak ukazuje zpráva E: 0,006 USD.

**Jednou větou:** každá zpráva zapsala do cache 43–50 tisíc tokenů na Sonnetu (asi 0,11 USD), z toho 80 % tvořil katalog nástrojů a cache se mezi zprávami nikdy nepřečetla. PDF, smyčka a výběr modelu cenu jen zvedly.

## 2. Co se změnilo

| Příčina | Oprava (kód) |
|---|---|
| Celý katalog 87 nástrojů v každém volání | Zpráva dostane jen hledání a detail záznamu, skupiny nástrojů podle slov zprávy a dvou předchozích, otevřené sekce a nástrojů z posledních odpovědí. Když nic nejmenuje, dostane seznamy hlavních sekcí. Další skupiny si model načte nástrojem `more_tools` (`tool-select.ts`). Výsledek: 11–34 nástrojů místo 87, tedy 4–15 tisíc tokenů místo 38 tisíc. |
| Stálá část se mezi zprávami nečetla | Nástroje (vždy ve stejném pořadí jako katalog), povaha a pokyny majitele jsou jeden blok s `cache_control`. Situace jde za něj, takže blok zůstává stejný. Test v `loop.test.ts` ověřuje, že druhá zpráva čte z cache. Při přehrání se `cache_read_input_tokens` > 0 od druhé zprávy. |
| Sonnet na všechno | Zpráva se souborem běží na modelu pro přílohy (výchozí Haiku). Strop jedné zprávy (výchozí 0,05 USD) před voláním odhadne cenu. Když by byla vyšší, postupně ubírá poznámky, historii a souhrn situace, přejde na Haiku a nakonec zkrátí text souboru (`chat-cost.ts`, `chat-turn.ts`). Zpráva, která poznámky potřebuje (`notesWanted`), o ně přijde až jako poslední: nejdřív historie, Haiku, souhrn situace mimo dnešek a text souboru (`fitStepsFor`). |
| Dlouhé smyčky | Nejvýš 4 kola na zprávu. Další kolo proběhne jen tehdy, když se vejde do stropu zprávy, jinak Grady odpoví s tím, co má. |
| Dokument a dlouhá historie v každé zprávě | Z PDF se čte nejvýš 20 stran a 15 000 znaků s poznámkou „dokument zkrácen“. Celý text jde jen se svou zprávou, potom jen krátký souhrn (Haiku, jednou, `summary`, uloží se do `attachments.summary`). Celý text se pošle znovu, jen když se uživatel na dokument ptá. Historie obsahuje posledních 8 zpráv, starší jdou jako průběžný souhrn (`jarvis_conversations.history_summary`). Obrázky se zmenšují na 1 092 px. |
| Poznámky v každé zprávě | Celý blok poznámek (12 000 znaků) jde jen u zprávy, která je potřebuje (zákazník, nabídka, cena, rada…). Ostatní zprávy dostanou jen názvy (2 500 znaků). |
| Odpověď bez stropu | Chat má strop výstupu 2 048 tokenů (velké rozbory 4 096). |

Nastavení je v Administraci → AI a Grady → Chat: přílohy zapnout nebo vypnout, povolené typy, nejvyšší počet stran, znaků a MB, model zpráv s přílohou, model chatu, strop jedné zprávy a strop rozhovoru za den. Spotřebu ukazuje karta „Kolik stojí zpráva chatu“ (průměrná a nejdražší zpráva, podíl cache, 10 nejdražších volání týdne) na Přehledu AI, v záložce Chat a v detailu uživatele. Widget Spotřeba AI má řádky s průměrnou a nejdražší zprávou a podílem cache. Denní souhrn upozorní, když průměrná zpráva překročí cíl.

## 3. Cena před a po: Vášův scénář znovu

Zprávy podobné Vášovým zprávám A–D (47, 35, 178 a 43 znaků) a k tomu PDF s nabídkou na 4 strany (6 499 znaků). Pátá zpráva je doplňující otázka na nabídku. Přehrání proběhlo 30. 11. 2026 proti skutečnému API: `bun run ai:chat-replay` (`scripts/ai-chat-replay.ts`, nástroje vrací vymyšlené výsledky a nic se neukládá).

| Zpráva | Před (Vášova skutečná útrata) | Po (přehrání) | Model a co se stalo |
|---|---:|---:|---|
| A: rada k cenám | 0,158 USD | 0,034 USD | Sonnet (rada), 11 nástrojů, 10 781 tokenů zapsaných do cache |
| B: co dnes jako první | 0,115 USD | 0,012 USD | Sonnet, 10 156 tokenů přečtených z cache |
| C: milník s úkoly | 0,140 USD | 0,003 USD | odhad na Sonnetu nad stropem, proto Haiku, 34 nástrojů, 2 kola |
| D: obchod z PDF | 0,148 USD | 0,004 USD | Haiku (model pro přílohy), 2 kola, k tomu souhrn PDF za 0,0005 USD |
| **Čtyři zprávy celkem** | **0,56 USD** | **0,053 USD** | **−90 %** |
| E: kolik nabídka stojí | (29. 11.: 0,006 USD na Haiku) | 0,0006 USD | Haiku, místo PDF jde jeho souhrn, 17 898 tokenů z cache |

Stejné zprávy poskládané postaru (celý katalog nástrojů na Sonnetu) by podle `count_tokens` měly 43–48 tisíc tokenů a stály asi 0,11–0,12 USD každá, což sedí se skutečnými čísly výše.

**Kde cíl ještě neplatí:** zprávu, kterou automatický výběr pošle na Sonnet (rada, plán, výpočet), stojí 0,012–0,034 USD. Samotná povaha Gradyho má 4 tisíce tokenů a odpověď 700 tokenů výstupu stojí na Sonnetu 0,007 USD. Běžné zprávy na Haiku stojí 0,0006–0,004 USD. Kdo chce mít cíl 0,01 USD i u rad, nastaví v Administraci → AI a Grady → Chat model chatu Haiku. Stojí to kvalitu rad.

## 4. Jak měřit znovu

- `bun run ai:chat-replay`: stejný scénář proti API, vypíše každé volání s tokeny a cenou (asi 0,05 USD).
- Administrace → AI a Grady → Chat: průměrná a nejdražší zpráva za 7 dní a 10 nejdražších volání s rozpadem na vstup, čtení a zápis cache a výstup. Zpráva = všechna volání se stejným `ai_usage.message_id`. Starší řádky bez něj se seskupují podle rozhovoru a dvou minut.
