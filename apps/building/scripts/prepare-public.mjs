// Copies the 3D models from the main app, so they are kept in one place only.
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const at = (relative) => fileURLToPath(new URL(relative, import.meta.url));
fs.cpSync(at("../../../public/office-assets"), at("../public/office-assets"), { recursive: true });
