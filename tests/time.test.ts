import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dayBoundsInTz,
  isValidCalendarDate,
  isValidTimeZone,
  localDateInTz,
  localTimeInTz,
  shiftCalendarDate,
  zonedWallToUtc,
} from "../src/lib/time";

describe("time helpers", () => {
  it("validates real calendar dates and rejects impossible ones", () => {
    assert.equal(isValidCalendarDate("2026-02-28"), true);
    assert.equal(isValidCalendarDate("2024-02-29"), true);
    assert.equal(isValidCalendarDate("2026-02-29"), false);
    assert.equal(isValidCalendarDate("2026-02-30"), false);
    assert.equal(isValidCalendarDate("2026-13-01"), false);
  });

  it("validates IANA timezones", () => {
    assert.equal(isValidTimeZone("UTC"), true);
    assert.equal(isValidTimeZone("America/New_York"), true);
    assert.equal(isValidTimeZone("Asia/Tokyo"), true);
    assert.equal(isValidTimeZone("Not/A_Zone"), false);
  });

  it("handles DST spring-forward 23h day and fall-back 25h day", () => {
    const spring = dayBoundsInTz("2026-03-08", "America/New_York");
    assert.equal((spring.end.getTime() - spring.start.getTime()) / 3_600_000, 23);

    const fall = dayBoundsInTz("2026-11-01", "America/New_York");
    assert.equal((fall.end.getTime() - fall.start.getTime()) / 3_600_000, 25);
  });

  it("round-trips wall clock time across timezones", () => {
    const utc = zonedWallToUtc("2026-06-15", "14:30:45.123", "Asia/Tokyo");
    assert.equal(localDateInTz(utc, "Asia/Tokyo"), "2026-06-15");
    assert.equal(localTimeInTz(utc, "Asia/Tokyo"), "14:30:45.123");
    assert.equal(shiftCalendarDate("2026-03-01", -1), "2026-02-28");
  });
});
