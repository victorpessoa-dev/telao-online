const MIN_DURATION_SECONDS = 3;
const DEFAULT_SCHEDULE_SEED = "telao-online";

function hash(value) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function seededRandom(seed) {
  let state = hash(seed) || 1;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function getShuffledOrder(canonical, seed, cycleNumber) {
  const ordered = [...canonical];
  const random = seededRandom(`${seed}:${cycleNumber}`);
  for (let index = ordered.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [ordered[index], ordered[swapIndex]] = [
      ordered[swapIndex],
      ordered[index],
    ];
  }
  return ordered;
}

function adjustOrderForPrevious(baseOrder, previousLastId) {
  const ordered = [...baseOrder];
  if (!previousLastId || ordered[0]?.id !== previousLastId) return ordered;

  // Keep the final item untouched. That makes a cycle's final sponsor a
  // direct function of its seed, so the next cycle can validate the boundary
  // in constant time without replaying the whole event history.
  const replacementIndex = ordered.findIndex(
    (ad, index) => index > 0 && index < ordered.length - 1 && ad.id !== previousLastId,
  );
  if (replacementIndex > 0) {
    [ordered[0], ordered[replacementIndex]] = [
      ordered[replacementIndex],
      ordered[0],
    ];
  }
  return ordered;
}

function getPairOrder(canonical, seed) {
  const random = seededRandom(seed);
  const startsReversed = random() >= 0.5;
  // With two sponsors, alternating permutations would repeat the boundary
  // item (A,B → B,A). Keep a deterministic seeded orientation instead.
  return startsReversed ? [...canonical].reverse() : canonical;
}

/** Resolves the playable duration while enforcing the product minimum. */
export function getScheduledDuration(ad) {
  return Math.max(MIN_DURATION_SECONDS, Number(ad?.duration) || 10);
}

/**
 * The database freezes the programme at pausedAt. Clients must resolve the
 * same instant while it is paused, otherwise each display would resume from a
 * different sponsor after an operator interruption.
 */
export function getScheduleNow(schedule, now = Date.now()) {
  const pausedAt = new Date(schedule?.pausedAt || schedule?.paused_at || "").getTime();
  return Number.isFinite(pausedAt) ? Math.min(now, pausedAt) : now;
}

/**
 * Produces a deterministic sponsor order for a schedule cycle.
 * Adjacent cycles avoid repeating the previous end item as the next first item.
 */
export function getCycleOrder(ads, seed, cycleNumber) {
  const canonical = [...ads].sort((left, right) =>
    String(left.id).localeCompare(String(right.id)),
  );
  if (canonical.length < 2) return canonical;

  const normalizedCycle = Math.max(0, Math.floor(Number(cycleNumber) || 0));
  // Constant-time resolution keeps every display in sync even after a long
  // event; no historical window can alter a later cycle's boundary.
  if (canonical.length === 2) {
    return getPairOrder(canonical, seed);
  }

  const previousLastId =
    normalizedCycle > 0
      ? getShuffledOrder(canonical, seed, normalizedCycle - 1).at(-1)?.id
      : null;
  return adjustOrderForPrevious(
    getShuffledOrder(canonical, seed, normalizedCycle),
    previousLastId,
  );
}

/** Calculates the sponsor and elapsed offset that should be playing right now. */
export function getSchedulePosition(ads, schedule, now = Date.now()) {
  if (!ads.length) return { cycle: 0, index: 0, offsetSeconds: 0, order: [] };
  const cycleDuration = ads.reduce(
    (total, ad) => total + getScheduledDuration(ad),
    0,
  );
  const startsAt = new Date(schedule?.startsAt || schedule?.starts_at || now).getTime();
  const elapsedSeconds = Math.max(0, (getScheduleNow(schedule, now) - startsAt) / 1000);
  const cycle = Math.floor(elapsedSeconds / cycleDuration);
  const cycleOffset = elapsedSeconds - cycle * cycleDuration;
  const order = getCycleOrder(
    ads,
    schedule?.seed || DEFAULT_SCHEDULE_SEED,
    cycle,
  );
  let elapsed = 0;
  const index = order.findIndex((ad) => {
    elapsed += getScheduledDuration(ad);
    return cycleOffset < elapsed;
  });
  return {
    cycle,
    index: index < 0 ? 0 : index,
    offsetSeconds: cycleOffset,
    order,
  };
}

/**
 * Returns the precise remaining delay until the current sponsor changes.
 *
 * The schedule is the single source of truth for both the TV guide and the
 * public display. Do not impose an arbitrary minimum here: doing so makes a
 * display that checks the schedule just before a boundary remain on the old
 * sponsor for up to that minimum after the guide has moved on.
 */
export function millisecondsUntilScheduleChange(ads, schedule, now = Date.now()) {
  const position = getSchedulePosition(ads, schedule, now);
  const elapsedBeforeCurrent = position.order
    .slice(0, position.index)
    .reduce((total, ad) => total + getScheduledDuration(ad), 0);
  const currentDuration = getScheduledDuration(position.order[position.index]);
  return Math.max(
    0,
    Math.ceil(
      (elapsedBeforeCurrent + currentDuration - position.offsetSeconds) * 1000,
    ),
  );
}

/** Expands one deterministic cycle into timestamped entries for the grade view. */
export function getScheduledCycle(ads, schedule, cycleNumber) {
  const order = getCycleOrder(
    ads,
    schedule?.seed || DEFAULT_SCHEDULE_SEED,
    cycleNumber,
  );
  const cycleDurationSeconds = order.reduce(
    (total, ad) => total + getScheduledDuration(ad),
    0,
  );
  const startsAt = new Date(schedule?.startsAt || schedule?.starts_at).getTime();
  const cycleStartsAt = startsAt + cycleNumber * cycleDurationSeconds * 1000;
  let offsetSeconds = 0;
  const entries = order.map((ad, index) => {
    const durationSeconds = getScheduledDuration(ad);
    const startsAt = cycleStartsAt + offsetSeconds * 1000;
    offsetSeconds += durationSeconds;
    return {
      ad,
      position: index,
      durationSeconds,
      startsAt,
      endsAt: cycleStartsAt + offsetSeconds * 1000,
    };
  });
  return {
    cycle: cycleNumber,
    startsAt: cycleStartsAt,
    endsAt: cycleStartsAt + cycleDurationSeconds * 1000,
    durationSeconds: cycleDurationSeconds,
    entries,
  };
}
