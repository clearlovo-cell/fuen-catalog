import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const output = path.join(root, "dist");
const rootFiles = ["index.html", "CNAME", "favicon.png"];
const publicDirectories = ["assets", "css", "js", "data", "admin"];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const file of rootFiles) {
  await cp(path.join(root, file), path.join(output, file));
}

for (const directory of publicDirectories) {
  await cp(path.join(root, directory), path.join(output, directory), {
    recursive: true,
    filter: source => !source.split(path.sep).includes("audio")
  });
}

await writeFile(
  path.join(output, "data", "image-manifest.json"),
  `${JSON.stringify({ version: 1, images: {} }, null, 2)}\n`
);
