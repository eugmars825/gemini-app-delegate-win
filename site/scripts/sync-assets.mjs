import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(siteRoot, "..");
const outDir = path.join(siteRoot, "public", "media");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const copies = [
  ["assets/icon.png", "icon.png"],
  ["assets/screenshots/01-cli-doctor.png", "01-cli-doctor.png"],
  ["assets/screenshots/02-quota-fallback.png", "02-quota-fallback.png"],
  ["assets/screenshots/03-dual-mode-mcp.png", "03-dual-mode-mcp.png"],
  ["assets/screenshots/04-release-install.png", "04-release-install.png"],
];

for (const [srcRel, dstName] of copies) {
  const src = path.join(repoRoot, srcRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required asset: ${src}`);
  }
  fs.copyFileSync(src, path.join(outDir, dstName));
}
console.log(`Synced ${copies.length} media assets into public/media/`);
