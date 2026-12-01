import { describe, expect, it } from "vitest";
import { ALLOW_ALL, DISALLOW_ALL, parseRobots, robotsAllows } from "./robots";

describe("parseRobots", () => {
  it("uses our own group before the general one", () => {
    const robots = parseRobots(`
User-agent: *
Disallow: /

User-agent: GradusBot
Disallow: /sprava
`);
    expect(robotsAllows(robots, "/kontakt")).toBe(true);
    expect(robotsAllows(robots, "/sprava/login")).toBe(false);
  });

  it("falls back to * and allows everything without rules for us", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /private/\n");
    expect(robotsAllows(robots, "/private/x")).toBe(false);
    expect(robotsAllows(robots, "/")).toBe(true);
    expect(robotsAllows(parseRobots("User-agent: Googlebot\nDisallow: /\n"), "/")).toBe(true);
    expect(robotsAllows(parseRobots(""), "/")).toBe(true);
  });

  it("shares rules among the agents of one group", () => {
    const robots = parseRobots("User-agent: SomeBot\nUser-agent: gradusbot\nDisallow: /x\n");
    expect(robotsAllows(robots, "/x")).toBe(false);
  });

  it("treats an empty Disallow as allowing everything", () => {
    expect(robotsAllows(parseRobots("User-agent: *\nDisallow:\n"), "/kontakt")).toBe(true);
  });

  it("lets the longest rule win, Allow on a tie, with * and $", () => {
    const robots = parseRobots(`
User-agent: *
Disallow: /
Allow: /kontakt
Disallow: /*.pdf$
Allow: /o-nas$
`);
    expect(robotsAllows(robots, "/kontakt")).toBe(true);
    expect(robotsAllows(robots, "/kontakt/form")).toBe(true);
    expect(robotsAllows(robots, "/sluzby")).toBe(false);
    expect(robotsAllows(robots, "/o-nas")).toBe(true);
    expect(robotsAllows(robots, "/o-nas/tym")).toBe(false);
    const pdf = parseRobots("User-agent: *\nDisallow: /*.pdf$\n");
    expect(robotsAllows(pdf, "/cenik.pdf")).toBe(false);
    expect(robotsAllows(pdf, "/cenik.pdf?v=2")).toBe(true);
    const tie = parseRobots("User-agent: *\nDisallow: /a\nAllow: /a\n");
    expect(robotsAllows(tie, "/a")).toBe(true);
  });

  it("ignores comments and unknown lines, and caps Crawl-delay at 5 s", () => {
    const robots = parseRobots(
      "# hi\nUser-agent: * # all\nCrawl-delay: 30\nSitemap: https://x.cz/s.xml\nDisallow: /tmp\n",
    );
    expect(robots.crawlDelayMs).toBe(5_000);
    expect(robotsAllows(robots, "/tmp/a")).toBe(false);
    expect(parseRobots("User-agent: *\nCrawl-delay: 2\n").crawlDelayMs).toBe(2_000);
  });

  it("compares percent-escapes and characters the same way", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /o-n%C3%A1s\n");
    expect(robotsAllows(robots, "/o-nás")).toBe(false);
  });

  it("has the two fixed answers", () => {
    expect(robotsAllows(ALLOW_ALL, "/anything")).toBe(true);
    expect(robotsAllows(DISALLOW_ALL, "/")).toBe(false);
    expect(robotsAllows(DISALLOW_ALL, "/kontakt")).toBe(false);
  });
});
