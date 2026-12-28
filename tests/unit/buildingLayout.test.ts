// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_LAYOUT_BYTES, parseLayout } from "@building/lib/layout";
import { createBuilding, type Building } from "@building/lib/service";
import { createMemoryStore } from "@building/lib/store";
import { materializeDefaults } from "@/features/retro-office/core/furnitureDefaults";

const original = materializeDefaults("office").map((item) => {
  const { _uid, ...rest } = item;
  void _uid;
  return rest;
});
let building: Building;
let store: ReturnType<typeof createMemoryStore>;
let ana: string;
let rita: string;
const loginAs = (name: string) => building.login({ email: `${name}@empresa.example`, name, subject: name });
const floorOf = async (name: string) => (await building.view(ana)).floors.find((floor) => floor.name === name)!;

beforeEach(async () => {
  store = createMemoryStore();
  building = createBuilding({ store, adminEmail: "ana@empresa.example" });
  ana = await loginAs("Ana");
  rita = await loginAs("Rita");
});

describe("furnishing a floor", () => {
  it("accepts_the_original_office_and_leaves_room_for_more", () => {
    expect(parseLayout(original)).toEqual(original);
    expect(JSON.stringify(original).length).toBeLessThan(MAX_LAYOUT_BYTES / 3);
  });

  it("is_seen_by_everyone_and_only_changes_ones_own_floor", async () => {
    const items = [{ type: "plant", x: 10, y: 20 }];
    await building.saveLayout(rita, { items });
    const { id, layoutAt } = await floorOf("Rita");
    expect(layoutAt).toEqual(expect.any(Number));
    expect(await building.layout(ana, id)).toEqual(items);
    expect(await floorOf("Ana")).not.toHaveProperty("layoutAt");
    await building.saveLayout(rita, { items: null });
    expect(await building.layout(ana, id)).toBeNull();
    expect(await floorOf("Rita")).not.toHaveProperty("layoutAt");
  });

  it("is_erased_with_the_account", async () => {
    await building.saveLayout(rita, { items: [{ type: "plant", x: 1234, y: 20 }] });
    await building.removeMember(rita, (await floorOf("Rita")).id);
    expect(store.dump()).not.toContain("1234");
    expect(store.dump()).not.toContain("layout:");
  });

  it("refuses_unknown_objects_and_values", async () => {
    const plant = { type: "plant", x: 1, y: 1 };
    const bad = [
      [], "x", [null], [{ type: "plant", x: 1 }], [{ ...plant, type: "constructor" }], [{ ...plant, x: 1e9 }], [{ ...plant, x: "1" }],
      [{ ...plant, color: "url(x)" }], [{ ...plant, extra: 1 }], Array(501).fill(plant),
    ];
    for (const items of bad) await expect(building.saveLayout(rita, { items })).rejects.toMatchObject({ status: 400 });
  });
});
