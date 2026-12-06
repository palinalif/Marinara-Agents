// A single-package catalog for the fork's narrative experiment. The official catalog keeps its canonical URLs.
import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const official = JSON.parse(await readFile(new URL("catalog/v2/catalog.json", root), "utf8"));
const entry = official.packages.find(({ manifest }) => manifest.id === "otome-forge");
if (!entry) throw new Error("Build Otome Hearth before generating the lab catalog.");
const raw = "https://raw.githubusercontent.com/palinalif/Marinara-Agents/feature/otome-narrative-lab";
entry.artifact.url = `${raw}/artifacts/otome-forge-${entry.manifest.version}.zip`;
entry.iconUrl = `${raw}/artwork/agent-covers/otome-forge.png`;
entry.documentationUrl =
  "https://github.com/palinalif/Marinara-Agents/blob/feature/otome-narrative-lab/packages/otome-forge/README.md";
const directory = new URL("plan/otome-narrative-lab/", root);
await mkdir(directory, { recursive: true });
await writeFile(
  new URL("catalog.json", directory),
  JSON.stringify(
    { schemaVersion: official.schemaVersion, generatedAt: official.generatedAt, packages: [entry] },
    null,
    2,
  ) + "\n",
);
