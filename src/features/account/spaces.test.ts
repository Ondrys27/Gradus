import { describe, expect, it } from "vitest";
import {
  ACTIVE_SPACE_COOKIE,
  NAME_OFFER_KEY,
  groupSpaces,
  isSpaceSwitcherShortcut,
  needsName,
  spaceTone,
  takeNameOffer,
  withJobTitles,
  type SpaceMembership,
  isSpaceId,
  pathAfterSwitch,
  readSpaceCookie,
  spaceHeaders,
  spaceLinkPath,
  spaceName,
  toSpaces,
} from "./spaces";

const SPACE = "7c0b8f0e-5a4b-4c1d-9e2f-0a1b2c3d4e5f";

describe("the active space cookie", () => {
  it("reads only a space id", () => {
    expect(readSpaceCookie(`a=1; ${ACTIVE_SPACE_COOKIE}=${SPACE}; b=2`)).toBe(SPACE);
    expect(readSpaceCookie(`${ACTIVE_SPACE_COOKIE}=${encodeURIComponent(SPACE)}`)).toBe(SPACE);
    expect(readSpaceCookie(`${ACTIVE_SPACE_COOKIE}=not-a-space`)).toBeNull();
    expect(readSpaceCookie(`x${ACTIVE_SPACE_COOKIE}=${SPACE}`)).toBeNull();
    expect(readSpaceCookie("")).toBeNull();
    expect(readSpaceCookie(null)).toBeNull();
  });

  it("names the space to the database only when it is one", () => {
    expect(spaceHeaders(SPACE)).toEqual({ "x-gradus-space": SPACE });
    expect(spaceHeaders("'; drop table x; --")).toEqual({});
    expect(spaceHeaders(null)).toEqual({});
    expect(isSpaceId(SPACE.toUpperCase())).toBe(true);
    expect(isSpaceId(42)).toBe(false);
  });
});

describe("where a switch lands", () => {
  it("keeps the section, without the ids and filters of the other company", () => {
    expect(pathAfterSwitch("/app/pipeline")).toBe("/app/pipeline");
    expect(pathAfterSwitch("/app/finance/faktury/2f1d")).toBe("/app/finance");
    expect(pathAfterSwitch("/app/kontakty/")).toBe("/app/kontakty");
    expect(pathAfterSwitch("/app/ukoly-crm")).toBe("/app/ukoly-crm");
    expect(pathAfterSwitch("/app/firma")).toBe("/app/firma");
    expect(pathAfterSwitch("/app/odmeny")).toBe("/app/odmeny");
    expect(pathAfterSwitch("/app/nastaveni/predplatne")).toBe("/app/nastaveni");
  });

  it("goes to the dashboard from anywhere else", () => {
    expect(pathAfterSwitch("/app")).toBe("/app");
    expect(pathAfterSwitch("/app/test-chyby")).toBe("/app");
    expect(pathAfterSwitch("/")).toBe("/app");
  });

  it("links into a company by its id", () => {
    expect(spaceLinkPath(SPACE)).toBe(`/app/prostor/${SPACE}`);
  });
});

describe("the switcher's list", () => {
  it("keeps the rows it understands and trims the names", () => {
    const spaces = toSpaces([
      { space_id: SPACE, role: "owner", worker_id: null, company_name: " ", logo_url: "", owner_name: "Ondřej" },
      {
        space_id: "1c0b8f0e-5a4b-4c1d-9e2f-0a1b2c3d4e5f",
        role: "worker",
        worker_id: "w1",
        company_name: " Novák s.r.o. ",
        logo_url: "https://example.com/logo",
        owner_name: "Václav Novák",
      },
      { space_id: "nope", role: "worker", worker_id: null, company_name: null, logo_url: null, owner_name: null },
      { space_id: SPACE, role: "admin", worker_id: null, company_name: null, logo_url: null, owner_name: null },
    ]);
    expect(spaces).toHaveLength(2);
    expect(spaces[0]).toMatchObject({ role: "owner", companyName: null, logoUrl: null });
    expect(spaces[1]).toMatchObject({ companyName: "Novák s.r.o.", ownerName: "Václav Novák" });
    expect(spaceName(spaces[1])).toBe("Novák s.r.o.");
    expect(spaceName({ ...spaces[1], companyName: null })).toBe("Václav Novák");
    expect(toSpaces(null)).toEqual([]);
  });
});

describe("the company switcher (36.5)", () => {
  const OTHER = "1f2e3d4c-5b6a-4789-8abc-def012345678";
  const own: SpaceMembership = {
    spaceId: SPACE,
    role: "owner",
    workerId: null,
    companyName: null,
    logoUrl: null,
    ownerName: "Ondřej",
  };
  const company: SpaceMembership = {
    spaceId: OTHER,
    role: "worker",
    workerId: "w-1",
    companyName: "Novák s.r.o.",
    logoUrl: null,
    ownerName: "Jan Novák",
  };

  it("lists the own companies apart from those the account works for", () => {
    expect(groupSpaces([company, own])).toEqual({ own: [own], foreign: [company] });
    expect(groupSpaces([])).toEqual({ own: [], foreign: [] });
  });

  it("adds the position in each company as the role, never to the own one", () => {
    const [mine, theirs] = withJobTitles([own, company], [
      { id: "w-1", job_title: " Obchodník " },
      { id: "w-2", job_title: "Účetní" },
    ]);
    expect(mine).toBe(own);
    expect(theirs.jobTitle).toBe("Obchodník");
    expect(withJobTitles([company], [{ id: "w-1", job_title: "  " }])[0].jobTitle).toBeNull();
    expect(withJobTitles([company], null)[0].jobTitle).toBeNull();
  });

  it("colours a company like the stripe of the bar: teal elsewhere, violet at home", () => {
    expect(spaceTone(company)).toBe("teal");
    expect(spaceTone(own)).toBe("violet");
    expect(spaceTone(null)).toBe("violet");
  });

  it("asks for a name only for the own company that has none", () => {
    expect(needsName(own, null)).toBe(true);
    expect(needsName(own, "  ")).toBe(true);
    expect(needsName(own, "Otava Studio")).toBe(false);
    // The name on its invoices counts, as my_spaces() reads it.
    expect(needsName({ ...own, companyName: "Otava s.r.o." }, null)).toBe(false);
    expect(needsName({ ...company, companyName: null }, null)).toBe(false);
    expect(needsName(null, null)).toBe(false);
  });

  it("opens with Cmd or Ctrl + Shift + F only", () => {
    const key = (over: Partial<KeyboardEvent>) => ({
      metaKey: false,
      ctrlKey: false,
      shiftKey: true,
      altKey: false,
      code: "KeyF",
      key: "F",
      ...over,
    });
    expect(isSpaceSwitcherShortcut(key({ metaKey: true }))).toBe(true);
    expect(isSpaceSwitcherShortcut(key({ ctrlKey: true }))).toBe(true);
    // Another keyboard layout: the letter decides when the code does not.
    expect(isSpaceSwitcherShortcut(key({ ctrlKey: true, code: "KeyX", key: "f" }))).toBe(true);
    expect(isSpaceSwitcherShortcut(key({}))).toBe(false);
    expect(isSpaceSwitcherShortcut(key({ metaKey: true, shiftKey: false }))).toBe(false);
    expect(isSpaceSwitcherShortcut(key({ metaKey: true, altKey: true }))).toBe(false);
    expect(isSpaceSwitcherShortcut(key({ metaKey: true, code: "KeyB", key: "B" }))).toBe(false);
  });

  it("offers the name once, only in the company the switch was for", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      removeItem: (k: string) => void store.delete(k),
    };
    store.set(NAME_OFFER_KEY, SPACE);
    expect(takeNameOffer(storage, SPACE)).toBe(true);
    expect(takeNameOffer(storage, SPACE)).toBe(false);
    store.set(NAME_OFFER_KEY, SPACE);
    expect(takeNameOffer(storage, OTHER)).toBe(false);
    expect(store.has(NAME_OFFER_KEY)).toBe(false);
    expect(takeNameOffer(null, SPACE)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      removeItem: () => undefined,
    };
    expect(takeNameOffer(broken, SPACE)).toBe(false);
  });
});
