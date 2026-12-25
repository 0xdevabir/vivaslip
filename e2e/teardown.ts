import fs from "node:fs";
import path from "node:path";

export default function teardown() {
  const root = process.env.VIVASLIP_E2E;
  if (!root?.includes("vivaslip-e2e-")) return;
  fs.rmSync(path.join(root, "data"), { recursive: true, force: true });
  try {
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    // A Mac protects the empty Downloads folder that Firefox makes. The system clears its temporary folder by itself.
  }
}
