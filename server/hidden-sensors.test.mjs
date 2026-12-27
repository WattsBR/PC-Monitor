import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { createHiddenSensors } from "./hidden-sensors.mjs";

const dirs = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pcmon-hidden-"));
  dirs.push(d);
  return d;
};
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

const r = (id, value) => ({ id, hardware: "ASUS TUF GAMING A520M-PLUS II", group: "Temperatures", name: id.split("/").pop(), value, unit: "°C", kind: "temperature" });
const board = [r("/lpc/nct6798d/0/temperature/1", 36), r("/lpc/nct6798d/0/temperature/3", 81), r("/lpc/nct6798d/0/temperature/6", 89)];

test("nothing hidden by default", () => {
  const h = createHiddenSensors(tmp(), "");
  expect(h.split(board)).toEqual({ visible: board, hidden: [] });
});

test("hidden sensors leave the visible list and the choice survives a restart", () => {
  const dir = tmp();
  const h = createHiddenSensors(dir, "");
  expect(h.set("/lpc/nct6798d/0/temperature/3", true)).toBe(true);
  expect(h.set("/lpc/nct6798d/0/temperature/6", true)).toBe(true);

  const again = createHiddenSensors(dir, "").split(board);
  expect(again.visible.map((x) => x.value)).toEqual([36]);
  expect(again.hidden.map((x) => [x.value, x.fixed])).toEqual([[81, false], [89, false]]);

  expect(createHiddenSensors(dir, "").set("/lpc/nct6798d/0/temperature/6", false)).toBe(true);
  expect(createHiddenSensors(dir, "").split(board).visible.map((x) => x.value)).toEqual([36, 89]);
});

test("ids from PCMON_HIDDEN_SENSORS are always hidden and cannot be shown from the panel", () => {
  const h = createHiddenSensors(tmp(), " /lpc/nct6798d/0/temperature/6 , ");
  const s = h.split(board);
  expect(s.visible.map((x) => x.value)).toEqual([36, 81]);
  expect(s.hidden).toEqual([{ ...board[2], fixed: true }]);
  expect(h.set("/lpc/nct6798d/0/temperature/6", false)).toBe(false);
});

test("rejects bad ids and ignores a corrupt file", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "sensores-ocultos.json"), "{not json");
  const h = createHiddenSensors(dir, "");
  expect(h.split(board).hidden).toEqual([]);
  expect(h.set("", true)).toBe(false);
  expect(h.set(42, true)).toBe(false);
  expect(h.set("x".repeat(301), true)).toBe(false);
});
