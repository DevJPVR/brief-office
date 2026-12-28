import { describe, expect, it } from "vitest";
import { mondayOf, projectNames, spokenPart, weekAsText } from "@building/lib/week";

describe("weekly summary", () => {
  it("starts_weeks_on_monday", () => {
    const monday = (text: string) => mondayOf(Date.parse(text));
    expect(monday("2026-01-05T00:00:00Z")).toBe("2026-01-05");
    expect(monday("2026-01-11T23:59:59Z")).toBe("2026-01-05");
    expect(monday("2026-01-01T12:00:00Z")).toBe("2025-12-29");
  });

  it("joins_sessions_of_a_project_but_keeps_real_numbers", () => {
    expect(projectNames(["Loja 2", "Loja", "Campanha 2026"])).toEqual(["Campanha 2026", "Loja"]);
  });

  it("writes_the_team_summary_by_project", () => {
    const parts = [
      { id: "1", name: "Ana", items: [{ project: "Site", text: "Menu novo" }] },
      { id: "2", name: "Rita", items: [{ project: "site", text: "Textos" }, { project: "Loja", text: "Pagamentos" }] },
    ];
    expect(weekAsText("Semana", parts)).toBe("Semana\n\nLoja\n- Pagamentos (Rita)\n\nSite\n- Menu novo (Ana)\n- Textos (Rita)");
  });

  it("says_only_what_fits_in_a_bubble", () => {
    const part = (...projects: string[]) => ({ id: "1", name: "Ana", items: projects.map((project) => ({ project, text: "x" })) });
    expect(spokenPart(part("Site", "Loja"))).toBe("Site, Loja");
    expect(spokenPart(part("a".repeat(60)))).toHaveLength(36);
  });
});
