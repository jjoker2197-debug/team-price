// Finds names that do not exist and code that never runs: npm install && npm run lint
import globals from "globals";
export default [{ files: ["**/*.js", "**/*.mjs"], languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.browser, ...globals.node, ...globals.serviceworker } },
  rules: { "no-undef": "error", "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }], "no-redeclare": "error", "no-dupe-keys": "error", "no-dupe-else-if": "error", "no-unreachable": "error", "no-const-assign": "error", "use-isnan": "error", "valid-typeof": "error", "no-self-assign": "error", "no-constant-condition": "error" } }];
