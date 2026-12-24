import test from "node:test";
import assert from "node:assert/strict";
import { formatMoney, minorToDecimal, parseMoney } from "../shared/money.ts";
import { bucketStart, localToUtc, utcToLocal } from "../shared/time.ts";

test("parseMoney", () => {
  assert.equal(parseMoney("1,250.5"), 125050);
  assert.equal(parseMoney("0.07"), 7);
  assert.equal(parseMoney(" 12 "), 1200);
  assert.equal(parseMoney("19.99"), 1999);
  assert.equal(parseMoney("999999999.99"), 99999999999);
  for (const bad of ["", "-1", "1.234", "abc", "1.", ".5", "1e3", "1000000000"]) assert.equal(parseMoney(bad), null, bad);
});

test("formatMoney and minorToDecimal", () => {
  assert.equal(formatMoney(125050, "PKR"), "Rs\u00a01,250.50");
  assert.equal(formatMoney(100000000, "USD"), "$1,000,000");
  assert.equal(formatMoney(-705, "GBP"), "\u2212£7.05");
  assert.equal(formatMoney(100, "AED"), "AED\u00a01");
  assert.equal(minorToDecimal(125050), "1250.50");
  assert.equal(minorToDecimal(-7), "-0.07");
  assert.equal(minorToDecimal(1200), "12");
});

test("Asia/Karachi conversions", () => {
  // UTC+5 all year
  assert.equal(localToUtc("2026-03-02", "Asia/Karachi"), "2026-03-01T19:00:00.000Z");
  assert.equal(utcToLocal("2026-03-01T19:30:00Z", "Asia/Karachi"), "2026-03-02T00:30");
  for (const local of ["2026-01-01T00:00", "2026-03-08T02:30", "2026-12-31T23:59"])
    assert.equal(utcToLocal(localToUtc(local, "Asia/Karachi"), "Asia/Karachi"), local);
});

test("America/New_York conversions across DST", () => {
  const tz = "America/New_York";
  // 8 Mar 2026: 02:00 EST jumps to 03:00 EDT. 1 Nov 2026: 02:00 EDT falls back to 01:00 EST.
  assert.equal(localToUtc("2026-03-08T01:30", tz), "2026-03-08T06:30:00.000Z"); // -5
  assert.equal(localToUtc("2026-03-08T03:30", tz), "2026-03-08T07:30:00.000Z"); // -4
  assert.equal(localToUtc("2026-11-01T00:30", tz), "2026-11-01T04:30:00.000Z"); // -4
  assert.equal(localToUtc("2026-11-01T02:30", tz), "2026-11-01T07:30:00.000Z"); // -5
  assert.equal(localToUtc("2026-03-09", tz), "2026-03-09T04:00:00.000Z");
  for (const local of ["2026-03-07T23:59", "2026-03-08T01:59", "2026-03-08T03:00", "2026-11-01T01:30", "2026-11-01T02:00", "2026-11-02T00:00"])
    assert.equal(utcToLocal(localToUtc(local, tz), tz), local);
});

test("bucketStart", () => {
  assert.equal(bucketStart("2026-03-18", "day"), "2026-03-18");
  assert.equal(bucketStart("2026-03-18", "week"), "2026-03-16"); // Wednesday -> Monday
  assert.equal(bucketStart("2026-03-16", "week"), "2026-03-16");
  assert.equal(bucketStart("2026-03-01", "week"), "2026-02-23"); // Sunday belongs to the week before
  assert.equal(bucketStart("2026-01-01", "week"), "2025-12-29");
  assert.equal(bucketStart("2026-03-18", "month"), "2026-03-01");
  assert.equal(bucketStart("2026-03-18", "year"), "2026-01-01");
});
