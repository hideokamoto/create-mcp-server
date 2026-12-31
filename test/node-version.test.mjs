import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isSupportedNodeVersion, NODE_ENGINES_RANGE } from "../build/node-version.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");

test("package.json engines.node matches NODE_ENGINES_RANGE", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.engines.node, NODE_ENGINES_RANGE);
});

test("README.md and the agent skill state the same Node.js range", () => {
  for (const path of ["README.md", "skills/create-mcp-tools/SKILL.md"]) {
    assert.ok(
      read(path).includes(NODE_ENGINES_RANGE),
      `${path} must mention Node.js ${NODE_ENGINES_RANGE}`,
    );
  }
});

test("the agent skill mentions no other Node.js range", () => {
  const skill = read("skills/create-mcp-tools/SKILL.md");
  const ranges = skill.match(/Node\.js `?[\^>=<~][^\s,`]*(?: \|\| [>=<^~][^\s,`]*)*/g) ?? [];
  assert.ok(ranges.length > 0);
  for (const range of ranges) {
    assert.equal(range.replace(/^Node\.js `?/, ""), NODE_ENGINES_RANGE);
  }
});

test("isSupportedNodeVersion follows NODE_ENGINES_RANGE", () => {
  // End-of-life release lines, including the odd-numbered 23 and 25, are rejected.
  for (const v of ["16.20.2", "18.20.8", "20.20.2", "21.7.3", "23.11.1", "v25.9.0"]) {
    assert.equal(isSupportedNodeVersion(v), false, v);
  }
  for (const v of ["22.0.0", "22.24.0", "v24.1.0", "26.0.0", "27.0.0"]) {
    assert.equal(isSupportedNodeVersion(v), true, v);
  }
});
