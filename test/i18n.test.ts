import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  SUPPORTED_LANGUAGES,
  interpolate,
  resolveLanguage,
  translate,
} from "../client/i18n";
import { ar } from "../client/locales/ar";
import { en } from "../client/locales/en";
import { es } from "../client/locales/es";
import { fr } from "../client/locales/fr";
import { ja } from "../client/locales/ja";
import { ko } from "../client/locales/ko";
import { ptBR } from "../client/locales/ptBR";
import { ru } from "../client/locales/ru";
import { zhCN } from "../client/locales/zhCN";

const catalogs = {
  ar,
  en,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  "zh-CN": zhCN,
} as const;

function placeholders(template: string): string[] {
  return [...template.matchAll(/\{\{\s*([^},\s]+)\s*\}\}/g)]
    .map((match) => match[1] ?? "")
    .sort();
}

describe("resolveLanguage", () => {
  test("resolves exact and regional locales", () => {
    assert.equal(resolveLanguage("ar"), "ar");
    assert.equal(resolveLanguage("ar-SA"), "ar");
    assert.equal(resolveLanguage("es"), "es");
    assert.equal(resolveLanguage("es-AR"), "es");
    assert.equal(resolveLanguage("fr-CA"), "fr");
    assert.equal(resolveLanguage("ja-JP"), "ja");
    assert.equal(resolveLanguage("ko-KR"), "ko");
    assert.equal(resolveLanguage("ru-RU"), "ru");
  });

  test("maps Portuguese and Chinese variants", () => {
    assert.equal(resolveLanguage("pt"), "pt-BR");
    assert.equal(resolveLanguage("pt-BR"), "pt-BR");
    assert.equal(resolveLanguage("pt-PT"), "pt-BR");
    assert.equal(resolveLanguage("zh"), "zh-CN");
    assert.equal(resolveLanguage("zh-CN"), "zh-CN");
    assert.equal(resolveLanguage("zh-Hans"), "zh-CN");
  });

  test("is case-insensitive and falls back to English", () => {
    assert.equal(resolveLanguage("ES-ar"), "es");
    assert.equal(resolveLanguage("PT-br"), "pt-BR");
    assert.equal(resolveLanguage("en-US"), "en");
    assert.equal(resolveLanguage("de-DE"), "en");
    assert.equal(resolveLanguage(""), "en");
  });
});

describe("interpolate", () => {
  test("replaces named placeholders and leaves unknown ones intact", () => {
    assert.equal(interpolate("Hello {{name}}", { name: "Ana" }), "Hello Ana");
    assert.equal(interpolate("{{ count }} commits", { count: 3 }), "3 commits");
    assert.equal(
      interpolate("{{hash}} by {{author}} in {{repo}}", { hash: "abc", author: "Ana" }),
      "abc by Ana in {{repo}}",
    );
    assert.equal(interpolate("{{name}}", {}), "{{name}}");
  });

  test("returns the template unchanged without params or placeholders", () => {
    assert.equal(interpolate("No placeholders"), "No placeholders");
    assert.equal(interpolate("Hello {{name}}"), "Hello {{name}}");
    assert.equal(interpolate(""), "");
  });
});

describe("translate", () => {
  test("returns localized strings for each locale", () => {
    assert.equal(translate("en", "panelTitle"), "Git tree");
    assert.equal(translate("es", "panelTitle"), "Árbol Git");
    assert.equal(translate("fr", "panelTitle"), "Arbre Git");
    assert.equal(translate("ja", "panelTitle"), "Git ツリー");
  });

  test("interpolates params into localized templates", () => {
    assert.equal(translate("es", "tabTitleWithName", { name: "repo" }), "Git: repo");
    assert.equal(translate("en", "tabTitleWithName", { name: "repo" }), "Git: repo");
    assert.equal(translate("en", "foundCommits", { count: 3 }), "3 commits found");
    assert.equal(translate("en", "moreChanges", { count: 2 }), "+2 more changes…");
  });

  test("does not mutate the loaded catalog", () => {
    const before = translate("es", "panelTitle");
    assert.equal(translate("es", "panelTitle"), before);
    assert.equal(es.panelTitle, "Árbol Git");
  });
});

describe("locale catalogs", () => {
  test("cover every supported language", () => {
    assert.deepEqual(Object.keys(catalogs).sort(), [...SUPPORTED_LANGUAGES].sort());
  });

  test("have the same keys and placeholders as English", () => {
    const englishKeys = Object.keys(en).sort();
    for (const [locale, catalog] of Object.entries(catalogs)) {
      assert.deepEqual(Object.keys(catalog).sort(), englishKeys, `${locale} keys differ from en`);
      for (const key of englishKeys as (keyof typeof en)[]) {
        const value = catalog[key];
        assert.equal(typeof value, "string", `${locale}.${key} should be a string`);
        assert.ok(value.trim().length > 0, `${locale}.${key} should not be empty`);
        assert.deepEqual(
          placeholders(value),
          placeholders(en[key]),
          `${locale}.${key} placeholders differ from en`,
        );
      }
    }
  });
});
