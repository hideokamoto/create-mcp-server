// Single source of truth for the supported Node.js versions: the release lines that
// are not end-of-life (https://github.com/nodejs/Release/blob/main/schedule.json).
// package.json "engines.node", README.md and skills/ must match (enforced by test/).
export const NODE_ENGINES_RANGE = "^22.0.0 || ^24.0.0 || >=26.0.0";

export function isSupportedNodeVersion(version: string): boolean {
  const major = Number.parseInt(version.replace(/^v/, ""), 10);
  return major === 22 || major === 24 || major >= 26;
}
