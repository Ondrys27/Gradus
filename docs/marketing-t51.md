# Marketing týden 51 — snímky z aplikace a dvě videa

Jednorázový úkol pro Claude Code, žádná fáze plánu. Nic necommituj, neměň kód aplikace v hlavní složce a nezasahuj do nočního běhu (`scripts/noc.sh` může právě běžet ve stejné složce). Pracuj samostatně, na nic se neptej, nejasnosti rozhodni sám a na konci je vypiš.

## Co už je hotové

Ve složce `marketing/2026-51/` jsou hotové obrázky bez snímků z aplikace: `t51-01-1`, `t51-01-4`, `t51-02-1`, `t51-02-2`, `t51-03-1`, `t51-05-1`, `t51-05-7`, `t51-cover-1`, `t51-cover-2` (PNG).

Zdroj všech obrázků týdne je `marketing/2026-51/zdroj/slides.html`: jeden soubor, každý snímek je `<section class="slide" id="…">`. Grady je vykreslený z komponenty `src/components/grady/grady.tsx` do `zdroj/assets/grady-<stav>.svg`. Písma Bricolage Grotesque (nadpisy) a Inter jsou v `zdroj/fonts/`. Barvy odpovídají `globals.css`: pozadí `#070b1f`, fialová `#7c5cff`, tyrkysová `#2fe3c8`.

Snímky, které čekají na obrázek z aplikace, mají rámeček `<div class="shot" data-shot="NÁZEV">`. Obrázek patří do `zdroj/shots/NÁZEV.png`. Když chybí, vykreslí se zástupný pruhovaný rámeček. Vykreslení všech PNG z kořene projektu:

```
node marketing/2026-51/zdroj/render.mjs              # všechno
node marketing/2026-51/zdroj/render.mjs t51-01-2     # jen některé
```

## Krok 0 — Bezpečné prostředí vedle nočního běhu

1. Ověř `git check-ignore -v marketing/2026-51/x.png`. Když složka ignorovaná není, přidej do `.gitignore` řádek `marketing/20*/` (stejně jako je tam `marketing/videa/`).
2. Aplikaci spusť v samostatném worktree, ať se nepere s `.next` a portem nočního běhu:
   `git worktree add ../Gradus-t51 HEAD`, zkopíruj do něj `.env.local` příkazem `cp` (obsah nečti ani nevypisuj), `bun install`, `PORT=3100 bun dev`.
   Když to nepůjde, použij produkci `https://gradusgo.com` s ukázkovým účtem a v souhrnu to napiš.
3. Ukázková data: `bun run demo:seed` (jen účet demo@gradus.local). Co pro snímky chybí, doplň jednorázovým skriptem `marketing/2026-51/zdroj/seed-t51.ts`, který mění jen ukázkový účet a jde spustit opakovaně:
   - Pipeline s fázemi **Nový lead → Schůzka → Nabídka odeslána → Záloha zaplacena**, v každé 2 až 4 obchody s věrohodnými vymyšlenými firmami a částkami.
   - Jeden obchod, který stojí ve fázi přes 20 dní, a jeden ve fázi Nabídka odeslána 8 dní bez odpovědi, aby ho Grady ráno navrhl („zavolej…“).
   - Pět šablon v Poznámkách (Ideální zákazník, Produkty a služby, Ceník, Konkurence, Prodejní skript) vyplněných věrohodnými ukázkovými daty pro jeden smyšlený obor, třeba úklidová firma. Žádné ceny Gradusu, žádné názvy skutečných firem ani konkurentů (v Konkurenci „Firma A“, „Úklid na zavolání“ a podobně).
   - Seznam firem v kontaktech (tabulka s 15+ vygenerovanými firmami pro snímek 03-2).

Na konci worktree odstraň (`git worktree remove ../Gradus-t51`).

## Krok 1 — Snímky z aplikace (termín dnes, pak pátek)

Playwright, šířka okna 1080 px, `deviceScaleFactor: 2`, světlé zvýraznění žádné, tmavý vzhled aplikace (výchozí). **Telefony a e-maily rozmaž vždy**: před snímkem vlož styl s `filter: blur(6px)` na buňky a pole s telefonem a e-mailem a na snímku to zkontroluj. Skryj vývojářské prvky (Next indikátor, zkušební období, cookies). Ořízni snímek na poměr stran rámečku (u příspěvků 920 × 700, u šablon 920 × 680 / 920 × 640, ve stories 920 × 700). Když se obsah do poměru nevejde, uprav výšku rámečku ve `slides.html`, nic jiného na snímku neměň.

| Soubor `zdroj/shots/…` | Co má být vidět | Pro snímek |
|---|---|---|
| `pipeline.png` | Pipeline se čtyřmi fázemi a obchody | t51-01-2 |
| `ranni-tip.png` | Přehled s ranním tipem od Gradyho (karta „Grady si všiml“ nebo ranní souhrn) | t51-01-3 |
| `seznam-firem.png` | Seznam firem v kontaktech | t51-03-2 |
| `sablona-idealni-zakaznik.png` | Vyplněná šablona Ideální zákazník | t51-05-2 |
| `sablona-produkty-a-sluzby.png` | Šablona Produkty a služby | t51-05-3 |
| `sablona-cenik.png` | Šablona Ceník (jen ukázková data) | t51-05-4 |
| `sablona-konkurence.png` | Šablona Konkurence | t51-05-5 |
| `sablona-prodejni-skript.png` | Šablona Prodejní skript, i odpověď na „nemám zájem“ | t51-05-6 |

Pak `node marketing/2026-51/zdroj/render.mjs` a prohlédni každý PNG (rozměry 1080 × 1350, stories 1080 × 1920; ve stories nic důležitého v horních a dolních 250 px).

Nadpisy screenshotových snímků jsem doplnil sám (zadání je nemělo). Když tam lépe sedí jiný krátký text, uprav ho ve `slides.html`.

## Krok 2 — Dvě videa v Remotion (termín pá 18. 12.)

Remotion nepatří do aplikace. Projekt založ **mimo repozitář** v `../gradus-video-t51/` (vlastní `package.json`), vykresli do `marketing/2026-51/`:
`video-1-kde-vzit-prvni-zakazniky.mp4` a `video-2-kazdy-den-vis-co-udelat.mp4`, 1080 × 1920, 30 fps, H.264 (`-pix_fmt yuv420p`), bez zvukové stopy (hudbu přidá Iveta v Instagramu; licencovaná hudba v projektu není). Mluvené slovo ne.

Vzhled převezmi ze `slides.html`: stejné pozadí, písma, Grady ze SVG, logo. Titulky velké bílé (Bricolage 800), klíčová slova tyrkysově, uprostřed dole v bezpečné zóně (ne spodních 300 px a pravých 140 px, kde jsou tlačítka Reels), nejvýš dva řádky. Úvodní snímek videa vychází z `t51-cover-1/2.png`.

Záznamy obrazovky: Playwright z worktree s ukázkovými daty. Buď nahrávání videa, nebo sekvence snímků, ze kterých Remotion udělá plynulé přechody a zoom. Text z aplikace musí být na telefonu čitelný, proto přibliž oblast, o které se mluví (výřez a pomalý zoom), místo celé obrazovky v malém. Kurzor zobraz jako výrazný kroužek. Telefony a e-maily rozmazané ve všech záběrech.

### Video 1 — „Kde vzít první zákazníky“ (25–30 s)
| Čas | Záběr | Titulek |
|---|---|---|
| 0–3 s | prázdná tabulka, kurzor v prázdné buňce (obecná, bez loga; nakresli v Remotion) | Rozjíždíš firmu a nemáš komu volat? |
| 3–8 s | Kontakty → generování kontaktů, zadání „pekárny“ + „Brno“ | V Gradusu si vygeneruješ seznam firem podle oboru a místa. / štítek „Obor + místo = seznam firem“ |
| 8–13 s | načtený seznam firem, pomalý scroll | Třeba pekárny v okolí Brna. Hned máš komu volat. |
| 13–19 s | Cold Calling: spuštění časovače, otevření kontaktu | Pustíš časovač a voláš jednu firmu za druhou. / štítek „Časovač hovorů“ |
| 19–25 s | přesun kontaktu do „Ozvat se“, dalšího do „Domluvená schůzka“ | Po hovoru kontakt posuneš: nezvedají, ozvat se, nebo domluvená schůzka. |
| 25–30 s | závěrečná karta: pozadí, logo, fialová a tyrkysová | Gradus je teď v betě. Klikni na odkaz v profilu a dozvíš se o spuštění. + „Chci vědět o spuštění → odkaz v profilu“ |

Generování kontaktů spusť jen jednou (volá placené API), výsledek pak používej opakovaně. Skutečné názvy pekáren ve videu nevadí (jsou to veřejné firmy z map), telefony a e-maily ale rozmaž. Když generování v ukázkovém účtu nejde, nahraj ho s předpřipravenými daty a napiš to.

### Video 2 — „Každý den víš, co udělat“ (25 s)
| Čas | Záběr | Titulek |
|---|---|---|
| 0–3 s | stylizovaná animace v Remotion: stůl, káva s párou, otevírá se notebook (barvy značky, žádné fotky) | Ráno otevřeš notebook a nevíš, čím začít? |
| 3–8 s | Přehled s ranním návrhem od Gradyho (zavolat zákazníkovi, jehož nabídka čeká 8 dní) | Gradus ti každé ráno řekne, co pro firmu udělat. / štítek „Každý den víš, co udělat“ |
| 8–13 s | Pipeline Nový lead → Schůzka → Nabídka odeslána → Záloha zaplacena, přetažení obchodu | Obchody vidíš ve fázích a posouváš je tažením. |
| 13–18 s | upozornění na obchod, který stojí přes 20 dní | Když obchod stojí, Gradus tě upozorní. Žádný ti neusne. |
| 18–22 s | obchod v „Záloha zaplacena“ → Finance, vystavení faktury (jen ukázkový účet) | Zaplaceno? Propíše se do financí a fakturu vystavíš jedním klepnutím. |
| 22–25 s | závěrečná karta jako u videa 1 | Gradus je v betě. Odkaz v profilu – Chci vědět o spuštění. |

Ověř obě videa: `ffprobe` (rozměry, délka, fps), 6 snímků z každého (`ffmpeg -ss … -frames:v 1`) a jejich prohlédnutí. Titulky nesmí přetékat a nesmí být v zóně tlačítek.

## Nedělat
Týden 52 (video „Rozjezd firmy jako hra“, karusely „Než zavřeš rok“, „V lednu rozjíždíš firmu?“, stories „Grady přeje hezké svátky“) — čeká na schválení. Žádné ceny Gradusu, žádná konkurence, žádné názvy skutečných firem (kromě veřejných pekáren z generování ve videu 1, rozmazaných). Žádné commity.

## Na konci
Napiš česky: seznam hotových souborů v `marketing/2026-51/`, co se nepovedlo nebo co jsi musel odhadnout (data, chybějící funkce, hudba, prostředí), a co si má Ondřej před nahráním zkontrolovat.
