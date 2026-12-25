# Snímky widgetů

Každý widget nástěnky (`app`) i administrace (`admin`) ve všech svých velikostech: prázdný účet, hodně dat (dlouhé názvy, velká čísla), selhání načtení, tmavé a světlé téma, počítač (1440) a telefon (390). Kombinace jsou v `src/features/widgets/snapshot-matrix.ts`.

```bash
bun run dev
bun scripts/widgets-shots.ts app [widgetKey]
bun scripts/widgets-shots.ts admin [widgetKey]
```

Skript vyrobí `docs/widgety/<app|admin>/<stav>-<téma>-<šířka>-<velikost>.png` (celá tabule jedné velikosti) a `docs/widgety/<app|admin>.json` (co se naměřilo: obsah přetékající nebo oříznutý rámem, díly mimo rámec, text pod 10 px, stránka posouvaná do strany). Test `widgets-snapshots.test.ts` selže, když v JSON chybí nový widget, velikost nebo kombinace, nebo když něco přetéká. `SHOT_ISSUES=/tmp/x` uloží detail každého widgetu s problémem.
