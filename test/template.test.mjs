import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isValidWorkerName, writeTemplate } from "../build/template.js";

async function generate(t, template, config) {
  const directory = await mkdtemp(path.join(tmpdir(), "create-mcp-tools-"));
  t.after(() => rm(directory, { recursive: true }));
  await writeTemplate(template, directory, config);
  return {
    files: (await readdir(directory, { recursive: true })).sort(),
    read: (file) => readFile(path.join(directory, file), "utf-8"),
  };
}

test("the stdio template writes the same files as before", async (t) => {
  const { files, read } = await generate(t, "stdio", { name: "my-server", description: "Test" });
  assert.deepEqual(files, [
    ".gitignore",
    "README.md",
    "package.json",
    "src",
    path.join("src", "index.ts"),
    "tsconfig.json",
  ]);
  assert.equal(JSON.parse(await read("package.json")).name, "my-server");
  assert.match(await read("src/index.ts"), /StdioServerTransport/);
});

test("the cloudflare-workers template uses the name and description", async (t) => {
  const description = `It's a "test" <server>`;
  const { files, read } = await generate(t, "cloudflare-workers", {
    name: "my-server",
    description,
  });
  assert.deepEqual(files, [
    ".gitignore",
    "README.md",
    "package.json",
    "src",
    path.join("src", "index.ts"),
    "tsconfig.json",
    "wrangler.jsonc",
  ]);
  const pkg = JSON.parse(await read("package.json"));
  assert.equal(pkg.name, "my-server");
  assert.equal(pkg.description, description);
  assert.equal(JSON.parse(await read("wrangler.jsonc")).name, "my-server");
  assert.match(await read("src/index.ts"), /new McpServer\(\{ name: "my-server"/);
});

test("isValidWorkerName accepts only names that work as a hostname label", () => {
  for (const name of ["my-mcp", "a", "a".repeat(63)]) {
    assert.equal(isValidWorkerName(name), true, name);
  }
  for (const name of ["My-MCP", "@scope/my-mcp", "my_mcp", "-my-mcp", "my-mcp-", "a".repeat(64)]) {
    assert.equal(isValidWorkerName(name), false, name);
  }
});
