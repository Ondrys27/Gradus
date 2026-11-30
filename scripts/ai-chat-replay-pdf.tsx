/** A price offer like the one Váša attached (about 7,000 characters on 4 pages), as a real PDF. */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, Font, Page, renderToBuffer, Text } from "@react-pdf/renderer";

const FONTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/fonts/invoice");

const ITEMS = [
  "Analýza potřeb a workshop se zadavatelem",
  "Návrh informační architektury e-shopu",
  "Grafický návrh úvodní stránky a šablon kategorií",
  "Responzivní kódování šablon a napojení na platformu",
  "Import 450 produktů včetně variant a fotografií",
  "Napojení platební brány a dopravců",
  "Nastavení měření, konverzí a cookie lišty",
  "Copywriting textů kategorií a hlavních stránek",
  "Testování na telefonech a v prohlížečích",
  "Školení obsluhy administrace (2 × 2 hodiny)",
  "Podpora po spuštění na 3 měsíce",
];

export async function offerPdf(): Promise<Uint8Array> {
  Font.register({ family: "Plex", src: path.join(FONTS, "IBMPlexSans-Regular.ttf") });
  const paragraph =
    "Dodavatel se zavazuje provést dílo v rozsahu této nabídky a v termínech uvedených v harmonogramu. Změny rozsahu se řeší písemným dodatkem a mohou ovlivnit cenu i termín dodání. Objednatel poskytne podklady (texty, fotografie, přístupy) nejpozději 10 pracovních dnů po podpisu. ";
  const pages = [0, 1, 2, 3].map((page) => (
    <Page key={page} size="A4" style={{ padding: 40, fontFamily: "Plex", fontSize: 10, lineHeight: 1.5 }}>
      <Text>{page === 0 ? "Cenová nabídka č. N-2026-118: E-shop pro Pražírnu Zrnko s.r.o." : `Strana ${page + 1}`}</Text>
      {ITEMS.map((item, index) => (
        <Text key={item}>
          {`${index + 1}. ${item}: ${(index + 3) * 7_500} Kč bez DPH, termín ${index + 2}. týden od podpisu.`}
        </Text>
      ))}
      <Text>{paragraph.repeat(2)}</Text>
      {page === 3 && <Text>Celkem 487 500 Kč bez DPH, 589 875 Kč s DPH. Platnost nabídky 30 dní. Záloha 30 % při podpisu.</Text>}
    </Page>
  ));
  return new Uint8Array(await renderToBuffer(<Document>{pages}</Document>));
}
