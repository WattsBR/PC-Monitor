// Sensors the user chose to hide. Some motherboards wire only part of their Super I/O inputs, and
// LibreHardwareMonitor shows the unwired ones as fixed, nonsense readings (80-90 °C on an idle PC).
// Hidden sensors leave the dashboard and the alerts; the choice is kept in <dataDir>/sensores-ocultos.json.
// LHM's own "Hide" only affects its window: its data.json still lists every sensor.

import fs from "node:fs";
import path from "node:path";

const MAX = 200;
const validId = (id) => typeof id === "string" && id.length > 0 && id.length <= 300;

/** env: comma-separated ids from PCMON_HIDDEN_SENSORS, always hidden and not removable from the panel. */
export function createHiddenSensors(dataDir, env = process.env.PCMON_HIDDEN_SENSORS ?? "") {
  const file = path.join(dataDir, "sensores-ocultos.json");
  const fixed = new Set(env.split(",").map((s) => s.trim()).filter(validId));
  const chosen = new Set(
    (() => {
      try {
        const ids = JSON.parse(fs.readFileSync(file, "utf8")).hidden;
        return Array.isArray(ids) ? ids.filter(validId).slice(0, MAX) : [];
      } catch {
        return [];
      }
    })(),
  );

  const isHidden = (id) => fixed.has(id) || chosen.has(id);

  function save() {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ hidden: [...chosen] }, null, 2));
  }

  return {
    /** Splits readings into what the dashboard and the alerts see, and what was hidden. */
    split(readings) {
      const visible = [];
      const hidden = [];
      for (const r of readings ?? []) (isHidden(r.id) ? hidden : visible).push(r);
      return { visible, hidden: hidden.map((r) => ({ ...r, fixed: fixed.has(r.id) })) };
    },
    /** Returns false for a bad id, a full list, or an env-fixed id the panel cannot show again. */
    set(id, hidden) {
      if (!validId(id)) return false;
      if (hidden) {
        if (chosen.has(id)) return true;
        if (chosen.size >= MAX) return false;
        chosen.add(id);
      } else {
        if (fixed.has(id)) return false;
        if (!chosen.delete(id)) return true;
      }
      try {
        save();
      } catch (e) {
        console.warn(`[sensores] não consegui gravar ${file}: ${e.message}`);
      }
      return true;
    },
  };
}
