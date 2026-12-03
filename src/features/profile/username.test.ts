import { describe, expect, it } from "vitest";
import {
  emailLocalPart,
  generateUsername,
  numberedUsername,
  usernameBase,
  usernameBlocked,
  usernameFit,
  usernameProblem,
  usernameSlug,
} from "./username";

const none = () => false;
const takenOf = (names: string[]) => {
  const set = new Set(names);
  return (name: string) => set.has(name);
};

describe("usernameSlug", () => {
  it("drops diacritics and lowercases", () => {
    expect(usernameSlug("Ondřej Otava")).toBe("ondrej.otava");
    expect(usernameSlug("Žofie Šťastná")).toBe("zofie.stastna");
    expect(usernameSlug("Łukasz Øster")).toBe("lukasz.oster");
    expect(usernameSlug("Jürgen Groß")).toBe("jurgen.gross");
  });

  it("keeps only a-z 0-9 . _ and collapses separators", () => {
    expect(usernameSlug("Anna-Marie  Nováková")).toBe("anna.marie.novakova");
    expect(usernameSlug("O'Brien")).toBe("obrien");
    expect(usernameSlug("  .jan__novák. ")).toBe("jan_novak");
    expect(usernameSlug("jan_.novak")).toBe("jan_novak");
    expect(usernameSlug("李")).toBe("");
    expect(usernameSlug(null)).toBe("");
  });
});

describe("usernameFit", () => {
  it("leaves 20 characters alone", () => {
    expect(usernameFit("a".repeat(20))).toBe("a".repeat(20));
  });

  it("takes the first and the last part of a long name", () => {
    expect(usernameFit("maximilian.alexander.von.berg")).toBe("maximilian.berg");
  });

  it("cuts at 20 when even that is too long, without a dot at the end", () => {
    expect(usernameFit("bartholomew.wolfeschlegelstein")).toBe("bartholomew.wolfesch");
    expect(usernameFit("abcdefghijklmnopqrs.tuvwxyz")).toBe("abcdefghijklmnopqrs");
  });
});

describe("usernameBase", () => {
  it("prefers the name, then the e-mail", () => {
    expect(usernameBase({ name: "Ondřej Otava", email: "x@y.cz" })).toEqual({ base: "ondrej.otava", start: null });
    expect(usernameBase({ name: null, email: "Jana.Novak+gradus@firma.cz" })).toEqual({
      base: "jana.novak",
      start: null,
    });
    expect(emailLocalPart("e2e-reg-1@gradus.local")).toBe("e2e-reg-1");
    expect(usernameBase({ email: "e2e-reg-1@gradus.local" }).base).toBe("e2e.reg.1");
  });

  it("skips a reserved or unsuitable name", () => {
    expect(usernameBase({ name: "Admin", email: "petr@firma.cz" }).base).toBe("petr");
    expect(usernameBase({ name: "Gradus", email: "support@gradus.cz" })).toEqual({ base: "user", start: null });
  });

  it("gives a short name a number", () => {
    expect(usernameBase({ name: "Jo", email: "jo@x.cz" })).toEqual({ base: "jo", start: 1 });
    expect(usernameBase({ name: "A", email: "a@x.cz" })).toEqual({ base: "a", start: 10 });
    expect(usernameBase({ name: "Al", email: "albert@x.cz" })).toEqual({ base: "albert", start: null });
  });

  it("falls back to user when there is nothing", () => {
    expect(usernameBase({ name: "", email: "" })).toEqual({ base: "user", start: null });
    expect(usernameBase({ name: "李", email: "@x.cz" })).toEqual({ base: "user", start: null });
  });
});

describe("generateUsername", () => {
  it("is the name when free", () => {
    expect(generateUsername({ name: "Ondřej Otava" }, none)).toBe("ondrej.otava");
  });

  it("adds a number when taken", () => {
    expect(generateUsername({ name: "Ondřej Otava" }, takenOf(["ondrej.otava"]))).toBe("ondrej.otava2");
    expect(generateUsername({ name: "Ondřej Otava" }, takenOf(["ondrej.otava", "ondrej.otava2"]))).toBe(
      "ondrej.otava3",
    );
  });

  it("keeps a numbered long name within 20 characters", () => {
    const base = "bartholomew.wolfesch";
    expect(generateUsername({ name: "Bartholomew Wolfeschlegelstein" }, takenOf([base]))).toBe(
      "bartholomew.wolfesc2",
    );
    expect(numberedUsername("abcdefghijklmnopqr.s", 12)).toBe("abcdefghijklmnopqr12");
    expect(numberedUsername("abcdefghijklmnopqrs.", 2)).toBe("abcdefghijklmnopqrs2");
  });

  it("numbers short names from the start", () => {
    expect(generateUsername({ name: "Jo" }, none)).toBe("jo1");
    expect(generateUsername({ name: "Jo" }, takenOf(["jo1"]))).toBe("jo2");
    expect(generateUsername({ name: "X" }, none)).toBe("x10");
  });

  it("uses the e-mail without a name", () => {
    expect(generateUsername({ email: "karel.kral@seznam.cz" }, none)).toBe("karel.kral");
    expect(generateUsername({ email: "info@firma.cz" }, none)).toBe("user");
    expect(generateUsername({ email: "info@firma.cz" }, takenOf(["user"]))).toBe("user2");
  });

  it("never gives a reserved name, even with a number", () => {
    expect(generateUsername({ name: "Admin", email: "admin@x.cz" }, none)).toBe("user");
  });
});

describe("usernameBlocked", () => {
  it("knows reserved words, also with trailing digits", () => {
    for (const name of ["admin", "Admin", "gradus", "grady", "support", "podpora", "api", "app", "www", "root", "system", "null", "admin2", "gradus_1"]) {
      expect(usernameBlocked(name), name).toBe(true);
    }
  });

  it("knows unsuitable words between separators and a few anywhere", () => {
    expect(usernameBlocked("kurva")).toBe(true);
    expect(usernameBlocked("jan.debil")).toBe(true);
    expect(usernameBlocked("xkokotx")).toBe(true);
    expect(usernameBlocked("big_fuck_2")).toBe(true);
  });

  it("lets ordinary names through", () => {
    for (const name of ["ondrej.otava", "yoshitaka", "spicak", "picard", "grady.smith", "dick.novak", "supporter", "admina", "user", "jan.sexton"]) {
      expect(usernameBlocked(name), name).toBe(false);
    }
  });

  it("explains a blocked name while typing", () => {
    expect(usernameProblem("admin")).toBe("notAllowed");
    expect(usernameProblem("ondra.otava")).toBeNull();
  });
});
