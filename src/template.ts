import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ejs from "ejs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const TEMPLATES = ["stdio", "cloudflare-workers"] as const;
export type Template = (typeof TEMPLATES)[number];

// The server name becomes the Worker name, which is also a label of its workers.dev hostname.
export function isValidWorkerName(name: string): boolean {
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(name);
}

export async function writeTemplate(
  template: Template,
  directory: string,
  config: { name: string; description: string },
) {
  const templateDir = path.join(__dirname, "../template", template);
  const files = await fs.readdir(templateDir, { recursive: true });

  for (const file of files) {
    const sourcePath = path.join(templateDir, file);
    const stats = await fs.stat(sourcePath);

    if (!stats.isFile()) continue;

    // Special handling for dot files - remove the leading dot from template name
    const targetPath = path.join(
      directory,
      file.startsWith("dotfile-")
        ? `.${file.slice(8).replace(".ejs", "")}`
        : file.replace(".ejs", ""),
    );
    const targetDir = path.dirname(targetPath);

    // Create subdirectories if needed
    await fs.mkdir(targetDir, { recursive: true });

    // Read and process template file
    let content = await fs.readFile(sourcePath, "utf-8");

    // Use EJS to render the template
    content = ejs.render(content, config);

    // Write processed file
    await fs.writeFile(targetPath, content);
  }
}
