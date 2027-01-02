import { describe, expect, it } from "vitest";
import { claude } from "./clients/claude";
import { other } from "./clients/other";
import type { ClientGuide } from "./clients/types";
import {
  clientOfName,
  connectionAppeared,
  defaultPlatform,
  deviceOf,
  extendOffers,
  platformsOf,
  startScreen,
} from "./logic";
import { AI_CONNECT_KEY, parseConnectRequest, storeConnectRequest, takeConnectRequest } from "./request";

const grant = (id: string, spaceIds: string[], clientName = "Claude") => ({ id, clientName, spaceIds });

describe("extendOffers", () => {
  it("offers the live connections that do not reach the company", () => {
    const grants = [grant("a", ["own"]), grant("b", ["own", "new"])];
    expect(extendOffers(grants, "new").map((g) => g.id)).toEqual(["a"]);
  });
  it("offers nothing without a company", () => {
    expect(extendOffers([grant("a", ["own"])], null)).toEqual([]);
  });
});

describe("startScreen", () => {
  it("persuades first after sign-up", () => {
    expect(startScreen("signup", [], null)).toBe("why");
    expect(startScreen("signup", [grant("a", ["own"])], null)).toBe("why");
  });
  it("offers the existing connection to a new company, otherwise persuades", () => {
    expect(startScreen("company", [grant("a", ["own"])], "new")).toBe("extend");
    expect(startScreen("company", [], "new")).toBe("why");
    expect(startScreen("invite", [grant("a", ["own", "new"])], "new")).toBe("why");
  });
  it("skips the persuasion from the dashboard card and Settings", () => {
    expect(startScreen("dashboard", [], null)).toBe("pick");
    expect(startScreen("settings", [grant("a", ["own"])], "own")).toBe("pick");
  });
});

describe("connectionAppeared", () => {
  it("notices a new connection", () => {
    const before = [grant("a", ["own"])];
    expect(connectionAppeared(before, [...before, grant("b", ["own"])], null)?.id).toBe("b");
    expect(connectionAppeared(before, before, null)).toBeNull();
  });
  it("notices a connection let into the company", () => {
    const before = [grant("a", ["own"])];
    expect(connectionAppeared(before, [grant("a", ["own", "new"])], "new")?.id).toBe("a");
    expect(connectionAppeared(before, [grant("a", ["own", "other"])], "new")).toBeNull();
  });
  it("ignores an old connection that already reached the company", () => {
    const before = [grant("a", ["own", "new"])];
    expect(connectionAppeared(before, before, "new")).toBeNull();
  });
});

describe("devices and platforms", () => {
  it("tells phones from computers", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 14)")).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)")).toBe("web");
    expect(deviceOf(null)).toBe("web");
  });
  it("opens the guide of the device at hand, else the fallback", () => {
    expect(defaultPlatform(claude, "iPhone")).toBe("mobile");
    expect(defaultPlatform(claude, "Macintosh")).toBe("web");
    const desktopOnly: ClientGuide = {
      key: "x",
      clientNames: [],
      fallbackPlatform: "desktop",
      platforms: { desktop: { steps: [] } },
    };
    expect(defaultPlatform(desktopOnly, "iPhone")).toBe("desktop");
    expect(platformsOf(desktopOnly)).toEqual(["desktop"]);
    expect(platformsOf(other)).toEqual(["web", "desktop", "mobile"]);
  });
  it("matches a live connection to its tile by the client's name", () => {
    expect(clientOfName([claude, other], "Claude")?.key).toBe("claude");
    expect(clientOfName([claude, other], "claude.ai (web)")?.key).toBe("claude");
    expect(clientOfName([claude, other], "MCP client")).toBeNull();
  });
});

describe("the request marker", () => {
  function storage() {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
      map,
    };
  }
  it("stores and takes a request once", () => {
    const s = storage();
    storeConnectRequest(s, { reason: "signup", spaceId: null });
    expect(takeConnectRequest(s, "own")).toEqual({ reason: "signup", spaceId: null });
    expect(takeConnectRequest(s, "own")).toBeNull();
  });
  it("drops a request about another company, and clears it", () => {
    const s = storage();
    storeConnectRequest(s, { reason: "company", spaceId: "new" });
    expect(takeConnectRequest(s, "own")).toBeNull();
    expect(s.map.has(AI_CONNECT_KEY)).toBe(false);
  });
  it("keeps a request about the active company", () => {
    const s = storage();
    storeConnectRequest(s, { reason: "invite", spaceId: "firm" });
    expect(takeConnectRequest(s, "firm")).toEqual({ reason: "invite", spaceId: "firm" });
  });
  it("refuses garbage", () => {
    expect(parseConnectRequest("nope")).toBeNull();
    expect(parseConnectRequest('{"reason":"hack"}')).toBeNull();
    expect(parseConnectRequest('{"reason":"signup","spaceId":5}')).toBeNull();
    expect(parseConnectRequest('{"reason":"settings"}')).toEqual({ reason: "settings", spaceId: null });
    expect(takeConnectRequest(null, "own")).toBeNull();
  });
});
