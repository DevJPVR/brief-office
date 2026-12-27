// Fills public/ with files kept elsewhere: the 3D models of the main app and
// the connector, bundled into one file that needs only Node.js to run.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const at = (relative) => fileURLToPath(new URL(relative, import.meta.url));

fs.cpSync(at("../../../public/office-assets"), at("../public/office-assets"), { recursive: true });

await build({
  entryPoints: [at("../connector/main.js")],
  // .cjs, so it also runs inside a project whose package.json says "type": "module".
  outfile: at("../public/connect.cjs"),
  bundle: true,
  platform: "node",
  target: "node20",
  logLevel: "warning",
});
