// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createRooftop, STATIONS } from "../../apps/building/lib/rooftop";
import { createTalks, placeBubbles, sayTokens, scriptsFor, type Speaker } from "../../apps/building/lib/talk";

const { createTodayCounter } = await import("../../apps/building/connector/today.js");

const seeded = () => {
  let state = 11;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
};
const speaker = (key: string, extra: Partial<Speaker> = {}): Speaker => ({ key, name: `P-${key}`, owner: "Rita", working: false, ...extra });
const today = { tokens: 1_250_000, tasks: 3, files: 1, commands: 20, minutes: 75 };
const monday = new Date(2026, 0, 5, 9);
const moment = { date: monday, station: "bar", workingInBuilding: 0 };

describe("what agents say", () => {
  it("uses_the_real_numbers_of_each_one", () => {
    const text = scriptsFor(speaker("a", { today }), speaker("b", { today: { ...today, tokens: 40_400 } }), moment)
      .flatMap(({ lines }) => lines).join("\n");
    for (const part of ["1,3 milhão de tokens", "40 mil tokens", "falei mais do que tu", "1 ficheiro em P-a", "3 pedidos", "1 h 15 min", "Bom dia! Como vai a tua segunda-feira?"]) {
      expect(text).toContain(part);
    }
  });

  it("mentions_no_numbers_that_were_not_shared", () => {
    const scripts = scriptsFor(speaker("a"), speaker("b"), moment);
    expect(scripts.map(({ topic }) => topic)).toEqual(["dia", "agora", "andar", "lugar"]);
    expect(scripts.flatMap(({ lines }) => lines).join(" ")).not.toMatch(/\d/);
  });

  it("knows_the_genders_of_the_days_and_the_plural_of_millions", () => {
    const [day] = scriptsFor(speaker("a"), speaker("b"), { ...moment, date: new Date(2026, 0, 4, 22) });
    expect(day.lines).toEqual(["Boa noite! Como vai o teu domingo?", "Tranquilo, por enquanto."]);
    expect([sayTokens(1), sayTokens(999_600), sayTokens(2_000_000)]).toEqual(["1 token", "1 milhão de tokens", "2 milhões de tokens"]);
  });
});

describe("conversations", () => {
  const run = (speakers: Speaker[], seconds: number) => {
    const rooftop = createRooftop(seeded());
    rooftop.sync(speakers, 0);
    const talks = createTalks(rooftop, seeded());
    const known = new Map(speakers.map((entry) => [entry.key, entry]));
    const said: string[] = [];
    let most = 0;
    for (let now = 0; now < seconds; now += 0.25) {
      rooftop.step(now, 0.1);
      rooftop.step(now, 0.1);
      const bubbles = talks(now, known, monday);
      most = Math.max(most, bubbles.length);
      for (const { key, text } of bubbles) {
        expect(rooftop.walkers.get(key)!.path).toEqual([]);
        if (said.at(-1) !== `${key}: ${text}`) said.push(`${key}: ${text}`);
      }
    }
    return { said, most };
  };

  it("two_agents_meet_and_both_speak", () => {
    const { said } = run([speaker("a", { today }), speaker("b", { today })], 120);
    expect(new Set(said.map((line) => line[0]))).toEqual(new Set(["a", "b"]));
    expect(said.length).toBeGreaterThan(8);
  });

  it("shows_at_most_three_at_once_and_varies", () => {
    const { said, most } = run(Array.from({ length: 26 }, (_, index) => speaker(String(index), { today })), 90);
    expect(most).toBe(3);
    expect(new Set(said).size).toBeGreaterThan(15);
  });

  it("one_agent_alone_still_says_something_and_nobody_says_nothing", () => {
    expect(run([speaker("a")], 30).said.length).toBeGreaterThan(1);
    expect(run([], 30).said).toEqual([]);
  });

  it("every_activity_has_its_own_lines", () => {
    for (const { id } of STATIONS) {
      expect(scriptsFor(speaker("a"), speaker("b"), { ...moment, station: id }).at(-1)?.topic, id).toBe("lugar");
    }
  });
});

describe("where bubbles go", () => {
  it("keeps_them_inside_and_apart", () => {
    const random = seeded();
    for (let round = 0; round < 200; round += 1) {
      const boxes = [0, 1, 2].map(() => ({ x: random() * 390, y: 200 + random() * 100, width: 100 + random() * 124, height: 50 + random() * 20 }));
      const placed = placeBubbles(boxes, 390).map(({ right, up }, index) => {
        const { x, y, width, height } = boxes[index];
        return { left: x + right - width / 2, right: x + right + width / 2, top: y - up - height, bottom: y - up, up };
      });
      placed.forEach((a, index) => {
        expect(a.left).toBeGreaterThanOrEqual(0);
        expect(a.right).toBeLessThanOrEqual(390);
        expect(a.up).toBeGreaterThanOrEqual(0);
        for (const b of placed.slice(index + 1)) {
          expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).toBe(false);
        }
      });
    }
  });

  it("leaves_a_bubble_with_room_where_it_is", () => {
    expect(placeBubbles([{ x: 300, y: 200, width: 100, height: 50 }], 800)).toEqual([{ right: 0, up: 0 }]);
  });
});

describe("numbers of the day", () => {
  it("counts_only_today_once_and_keeps_no_text", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "building-today-"));
    const id = "11111111-2222-4333-8444-555555555555";
    const project = path.join(dir, "projects", "p");
    fs.mkdirSync(path.join(project, id, "subagents"), { recursive: true });
    const now = Date.now();
    const at = (time: number) => new Date(time).toISOString();
    const answer = (messageId: string, time = now, content: object[] = []) =>
      ({ type: "assistant", timestamp: at(time), message: { id: messageId, usage: { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 9999, output_tokens: 5 }, content } });
    const ask = (content: unknown, extra = {}) => ({ type: "user", timestamp: at(now), message: { content }, ...extra });
    const edit = (tool: string) => [{ type: "tool_use", id: tool, name: "Edit", input: { file_path: "/segredo.txt" } }];
    const file = path.join(project, `${id}.jsonl`);
    const write = (records: object[]) => fs.appendFileSync(file, records.map((record) => `${JSON.stringify(record)}\n`).join(""));
    write([
      answer("old", now - 3 * 86_400_000), answer("m1", now, edit("t1")), answer("m1", now, edit("t2")),
      answer("m2", now, [{ type: "tool_use", id: "t3", name: "Bash", input: { command: "segredo" } }]),
      ask("faz isto"), ask([{ type: "text", text: "e isto" }]), ask([{ type: "tool_result", content: "x" }]), ask("meta", { isMeta: true }), ask("<command-name>/clear</command-name>"),
      { type: "system", subtype: "turn_duration", durationMs: 120_000, timestamp: at(now) },
    ]);
    fs.writeFileSync(path.join(project, id, "subagents", "agent-1.jsonl"), `${JSON.stringify(answer("m3"))}\n${JSON.stringify(ask("interno"))}\n`);
    const countToday = createTodayCounter(dir);
    expect(countToday(id, now)).toEqual({ tokens: 345, tasks: 2, files: 1, commands: 1, minutes: 2 });
    write([answer("m4")]);
    expect(countToday(id, now)?.tokens).toBe(460);
    expect(countToday(id, now + 3 * 86_400_000)).toBeNull();
    expect(countToday("22222222-2222-4333-8444-555555555555", now)).toBeNull();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
