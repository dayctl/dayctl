import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";
import { MAX_LINES } from "./fileSize.mjs";

const eslint = new ESLint({ overrideConfig: tseslint.configs.disableTypeChecked });
const lines = (count) => "\n".repeat(count);

const errors = async (text, filePath) => {
  const [result] = await eslint.lintText(text, { filePath });
  return result.messages.filter(({ ruleId }) => ruleId === "max-lines");
};

describe("file size limit", () => {
  it.each([
    "src-tauri/src/lib.rs",
    "src/styles/global.css",
    "scripts/ci/migrations.mjs",
    "src/app/commands/commandCatalog.ts",
    "src/features/settings/search/settingsSearchCatalog.ts",
  ])("counts every physical line of %s", async (path) => {
    expect(await errors(lines(MAX_LINES), path)).toEqual([]);
    expect(await errors(lines(MAX_LINES + 1), path)).toMatchObject([{ severity: 2 }]);
  });
});
