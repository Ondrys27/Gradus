import { anonymousQuestion, normalizeQuestion, questionWords, stem } from "./question";

/**
 * The same question in other words (32.3): "Jak přidám úkol?" and "Kde
 * založím nový úkol?" are one question to Grady's guide. A question becomes
 * the set of what it is about: the words of questionWords(), each turned
 * into its concept when it has one (add, delete, task, deal… in Czech and
 * English), filler words left out. Two questions match when their sets are
 * nearly the same (Jaccard ≥ SIMILAR_THRESHOLD), or when their normalised
 * text is equal. "Add a task" and "delete a task" never match, and neither
 * do "add a task" and "add a task to a deal" (a different answer).
 */

export const SIMILAR_THRESHOLD = 0.75;

/** Concepts and the words that say them (normalised, without diacritics). */
const CONCEPTS: Record<string, readonly string[]> = {
  add: [
    "pridat", "pridam", "pridani", "pridej", "pridavam", "zalozit", "zalozim", "zalozeni", "zaloz",
    "vytvorit", "vytvorim", "vytvoreni", "vytvor", "vlozit", "vlozim", "zadat", "zadam", "udelat", "udelam",
    "delat", "dela", "delam", "add", "create", "insert", "make",
  ],
  delete: [
    "smazat", "smazu", "smazani", "smaz", "odstranit", "odstranim", "odstraneni", "vymazat", "vymazu",
    "delete", "remove", "erase",
  ],
  edit: [
    "upravit", "upravim", "uprava", "upravu", "zmenit", "zmenim", "zmena", "zmenu", "editovat", "opravit",
    "opravim", "nastavit", "nastavim", "nastaveni", "prejmenovat", "prejmenuji", "prejmenuju",
    "edit", "change", "modify", "update", "fix", "set", "setting", "settings", "configure", "rename",
  ],
  find: ["najit", "najdu", "hledat", "hledam", "vyhledat", "vyhledam", "find", "search", "look"],
  move: ["presunout", "presunu", "presun", "posunout", "posunu", "posun", "premistit", "pretahnout", "move", "drag"],
  export: ["exportovat", "exportuju", "stahnout", "stahnu", "export", "download"],
  import: ["importovat", "importuju", "nahrat", "nahraju", "import", "upload"],
  send: ["poslat", "poslu", "odeslat", "odeslu", "posilat", "send"],
  invite: ["pozvat", "pozvu", "pozvanka", "pozvanku", "invite", "invitation"],
  pay: ["zaplatit", "zaplatim", "zaplaceno", "zaplacena", "uhradit", "uhrazeno", "pay", "paid"],
  show: ["zobrazit", "zobrazim", "videt", "vidim", "podivat", "ukazat", "show", "see", "view", "display"],
  done: [
    "dokoncit", "dokoncim", "odskrtnout", "odskrtnu", "splnit", "splnim", "hotovo", "hotovy",
    "complete", "finish", "done", "tick",
  ],
  cancel: ["zrusit", "zrusim", "zruseni", "rusit", "rusi", "stornovat", "storno", "cancel"],
  task: ["ukol", "ukolu", "ukoly", "ukolem", "ukolum", "uloha", "ulohu", "ulohy", "todo", "task"],
  contact: [
    "kontakt", "kontaktu", "kontakty", "kontaktem", "klient", "klienta", "klienty", "zakaznik",
    "zakaznika", "zakazniky", "clovek", "cloveka", "lidi", "lead", "contact", "client", "customer", "person",
  ],
  deal: ["obchod", "obchodu", "obchody", "obchodem", "zakazka", "zakazku", "prilezitost", "deal", "opportunity"],
  milestone: ["milnik", "milniku", "milniky", "milnikem", "cil", "cile", "milestone", "goal"],
  invoice: ["faktura", "fakturu", "faktury", "fakturace", "fakturovat", "doklad", "invoice", "bill"],
  note: ["poznamka", "poznamku", "poznamky", "poznamek", "zapisek", "note"],
  meeting: ["schuzka", "schuzku", "schuzky", "schuzek", "udalost", "udalosti", "meeting", "event", "appointment"],
  calendar: ["kalendar", "kalendare", "kalendari", "calendar"],
  worker: [
    "pracovnik", "pracovnika", "pracovniky", "pracovnikum", "zamestnanec", "zamestnance", "kolega",
    "kolegu", "kolegy", "worker", "employee", "colleague", "teammate",
  ],
  stage: ["faze", "fazi", "sloupec", "sloupce", "stage", "column"],
  reward: ["odmena", "odmenu", "odmeny", "bonus", "reward"],
  table: ["tabulka", "tabulku", "tabulky", "table"],
  map: ["mapa", "mapu", "mapy", "map", "mindmap"],
  money: [
    "transakce", "transakci", "platba", "platbu", "platby", "vydaj", "vydaje", "prijem", "prijmy",
    "transaction", "payment", "expense", "income",
  ],
  photo: ["fotka", "fotku", "foto", "fotografie", "avatar", "photo", "picture"],
  password: ["heslo", "hesla", "password"],
  theme: ["vzhled", "tema", "motiv", "barvy", "theme", "appearance"],
  call: ["volat", "zavolat", "zavolam", "hovor", "hovory", "call", "calls", "phone"],
};

/** Words that say nothing about what is asked (after the stop words of questionWords). */
const FILLER = [
  "prosim", "rychle", "vlastne", "nejak", "nejaky", "nejakou", "nejake", "nejakeho", "tento", "tuto", "toto",
  "tady", "zde", "aplikace", "aplikaci", "appka", "appce", "gradus", "grady", "please", "quickly", "here",
  "app", "application", "jde", "lze", "dat", "mohu", "potrebuju", "potrebuji", "need", "help", "pomoct",
  "pomoz", "svou", "svuj", "sveho", "nas", "nasi", "moji", "muj", "mou", "some", "the", "your", "for",
  // "New", "list", "file", "name", "mark as", "next": the verb and the thing say what is asked.
  "novy", "nova", "nove", "noveho", "novou", "new", "seznam", "seznamu", "list", "soubor", "souboru",
  "file", "nazev", "nazvu", "jmeno", "name", "oznacit", "oznacim", "oznac", "jako", "mark", "dalsi", "dam", "dej",
  "jine", "jiny", "jinou", "other", "next", "jsou", "byt", "firmy", "firmu", "firme", "company",
];

const conceptOfStem = new Map<string, string>();
for (const [concept, words] of Object.entries(CONCEPTS)) {
  for (const word of words) conceptOfStem.set(stem(normalizeQuestion(word)), concept);
}
const fillerStems = new Set(FILLER.map((word) => stem(normalizeQuestion(word))));

/** What a question is about: its concepts and the remaining stems. */
export function questionConcepts(text: string): string[] {
  const out = new Set<string>();
  for (const word of questionWords(text)) {
    if (fillerStems.has(word)) continue;
    out.add(conceptOfStem.get(word) ?? word);
  }
  return [...out].sort();
}

/** How alike two questions are, 0–1: 1 for the same normalised text. */
export function questionSimilarity(a: string, b: string): number {
  const normalA = normalizeQuestion(a);
  const normalB = normalizeQuestion(b);
  if (normalA && normalA === normalB) return 1;
  const setA = new Set(questionConcepts(a));
  const setB = new Set(questionConcepts(b));
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const item of setA) if (setB.has(item)) shared += 1;
  return shared / (setA.size + setB.size - shared);
}

/** The most alike of the candidates at or over the threshold; the first one wins a tie. */
export function bestMatch<T extends { question: string }>(
  question: string,
  candidates: readonly T[],
  threshold = SIMILAR_THRESHOLD,
): { item: T; score: number } | null {
  let best: { item: T; score: number } | null = null;
  for (const item of candidates) {
    const score = questionSimilarity(question, item.question);
    if (score >= threshold && (!best || score > best.score)) best = { item, score };
  }
  return best;
}

/**
 * The question as the FAQ keeps it (32.3): anonymousQuestion() (no e-mails,
 * links, numbers) and no names either: a word with a capital letter that is
 * not the first of a sentence and not a word of the app (`keep`: names of
 * sections and features in both languages, compared without diacritics) and
 * anything in quotes become "…". Abbreviations in capitals (CSV, PDF, DPH)
 * stay.
 */
/** Capitalised words that are never somebody's name. */
const ALWAYS_KEEP = new Set([
  "kc", "czk", "eur", "usd", "gbp", "gradus", "grady", "google", "apple", "microsoft", "excel", "outlook",
  "gmail", "stripe", "ares", "ico", "dic", "dph", "pdf", "csv", "opml", "markdown", "freemind", "xmind",
  "mindnode", "iphone", "android", "ios", "mac", "windows", "whatsapp", "cold", "calling", "pipeline",
]);

/**
 * A word of the app, also bent ("Callingu", "Excelu"): a known word of at
 * least 5 letters starts it and at most 3 letters follow ("Novákovi" is not
 * "nová").
 */
function isKnown(word: string, keep: ReadonlySet<string>): boolean {
  if (!word) return false;
  if (keep.has(word) || ALWAYS_KEEP.has(word)) return true;
  for (const set of [keep, ALWAYS_KEEP]) {
    for (const known of set) {
      if (known.length >= 5 && word.length - known.length <= 3 && word.startsWith(known)) return true;
    }
  }
  return false;
}

export function scrubQuestion(text: string, keep: ReadonlySet<string> = new Set()): string {
  const quoted = text.replace(/["„“”'‚‘’«»][^"„“”'‚‘’«»]{1,80}["„“”'‚‘’«»]/g, "…");
  const words = anonymousQuestion(quoted).split(" ");
  const out: string[] = [];
  let sentenceStart = true;
  for (const word of words) {
    const letters = word.replace(/[^\p{L}]/gu, "");
    const capital = letters.length > 0 && /^\p{Lu}/u.test(letters);
    const acronym = letters.length >= 2 && letters.length <= 5 && letters === letters.toUpperCase();
    const normal = normalizeQuestion(letters);
    const known = isKnown(normal, keep);
    if (capital && !sentenceStart && !acronym && !known) {
      // Keep punctuation around a removed name: "Honzovi?" → "…?"
      out.push(word.replace(/[\p{L}\p{M}'-]+/gu, "…").replace(/…+/g, "…"));
    } else {
      out.push(word);
    }
    sentenceStart = /[.!?:]$/.test(word);
  }
  return out
    .join(" ")
    .replace(/(…\s*){2,}/g, "… ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}
