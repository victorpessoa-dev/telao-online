import { describe, expect, it } from "vitest";
import {
  getCycleOrder,
  getScheduleNow,
  getSchedulePosition,
  millisecondsUntilScheduleChange,
} from "@/lib/services/telao-schedule";

const ads = [
  { id: "a", duration: 5 },
  { id: "b", duration: 10 },
  { id: "c", duration: 15 },
];
const schedule = { seed: "church-seed", startsAt: "2026-01-01T00:00:00.000Z" };

describe("global telão schedule", () => {
  it("is deterministic for every device", () => {
    expect(getCycleOrder(ads, schedule.seed, 4)).toEqual(
      getCycleOrder(ads, schedule.seed, 4),
    );
  });

  it("keeps every active sponsor once per cycle", () => {
    expect(getCycleOrder(ads, schedule.seed, 2).map((ad) => ad.id).sort()).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("never skips a sponsor, including a two-sponsor cycle", () => {
    const pair = ads.slice(0, 2);
    for (let cycle = 0; cycle < 100; cycle += 1) {
      expect(getCycleOrder(pair, "pair-seed", cycle).map((ad) => ad.id).sort()).toEqual([
        "a",
        "b",
      ]);
    }
  });

  it("freezes every display at the same server pause instant", () => {
    const pausedSchedule = { ...schedule, pausedAt: "2026-01-01T00:00:07.000Z" };
    const pausedAt = Date.parse(pausedSchedule.pausedAt);
    expect(getScheduleNow(pausedSchedule, pausedAt + 60_000)).toBe(pausedAt);
    expect(getSchedulePosition(ads, pausedSchedule, pausedAt + 60_000)).toEqual(
      getSchedulePosition(ads, pausedSchedule, pausedAt),
    );
  });

  it("changes the order between consecutive cycles without repeating sponsors", () => {
    let previousOrder = getCycleOrder(ads, "cycle-rotation-seed", 0);

    for (let cycle = 1; cycle <= 100; cycle += 1) {
      const currentOrder = getCycleOrder(ads, "cycle-rotation-seed", cycle);
      expect(currentOrder.map((ad) => ad.id).sort()).toEqual(["a", "b", "c"]);
      expect(currentOrder[0].id).not.toBe(previousOrder.at(-1).id);
      previousOrder = currentOrder;
    }
  });

  it("resolves a long-running event without recursive stack growth", () => {
    const cycle = 1_000_000;

    expect(getCycleOrder(ads, "long-running-event", cycle)).toEqual(
      getCycleOrder(ads, "long-running-event", cycle),
    );
  });

  it("keeps the actual cycle boundary valid beyond the former history limit", () => {
    const previousOrder = getCycleOrder(ads, "long-running-event", 10_000);
    const currentOrder = getCycleOrder(ads, "long-running-event", 10_001);
    expect(currentOrder[0].id).not.toBe(previousOrder.at(-1).id);
    expect(currentOrder.map((ad) => ad.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("places a visitor directly in the ad currently in progress", () => {
    const enteredAt = Date.parse("2026-01-01T00:00:07.000Z");
    const firstDisplay = getSchedulePosition(ads, schedule, enteredAt);
    const secondDisplay = getSchedulePosition(ads, schedule, enteredAt);
    expect(firstDisplay.order[firstDisplay.index].id).toBe(
      secondDisplay.order[secondDisplay.index].id,
    );
    expect(millisecondsUntilScheduleChange(ads, schedule, enteredAt)).toBeGreaterThan(0);
  });

  it("does not add an artificial delay at a schedule boundary", () => {
    const position = getSchedulePosition(ads, schedule, Date.parse(schedule.startsAt));
    const oneMillisecondBeforeChange =
      Date.parse(schedule.startsAt) +
      position.order[0].duration * 1000 -
      1;

    expect(
      millisecondsUntilScheduleChange(ads, schedule, oneMillisecondBeforeChange),
    ).toBe(1);
  });
});
