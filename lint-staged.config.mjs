// Biome formats staged files.
// --no-errors-on-unmatched: staged files that biome.json ignores (dist,
// package-lock.json) are skipped instead of failing the hook.
const format = "biome format --write --no-errors-on-unmatched";

const config = {
  "*.{ts,cts,js,mjs,cjs,json,md,yml,yaml,css,html}": format,
};

export default config;
