import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, mergeSettings } from "../src/obsidian/settings";

describe(`reglages : mode d ouverture et taille des points`, () => {
  it(`un premier demarrage utilise les valeurs par defaut`, () => {
    const s = mergeSettings(null);
    expect(s.openMode).toBe(`window`);
    expect(s.openOnStartup).toBe(false);
    expect(s.graphPointSize).toBe(100);
  });

  it(`migre l ancien reglage fenetre separee`, () => {
    expect(mergeSettings({ openInWindow: true } as never).openMode).toBe(`window`);
    expect(mergeSettings({ openInWindow: false } as never).openMode).toBe(`modal`);
  });

  it(`garde le mode choisi et ne le migre pas`, () => {
    expect(mergeSettings({ openMode: `tab`, openInWindow: false } as never).openMode).toBe(`tab`);
  });

  it(`corrige un mode ou une taille invalide`, () => {
    expect(mergeSettings({ openMode: `autre` } as never).openMode).toBe(DEFAULT_SETTINGS.openMode);
    expect(mergeSettings({ graphPointSize: 5 }).graphPointSize).toBe(30);
    expect(mergeSettings({ graphPointSize: 900 }).graphPointSize).toBe(200);
    expect(mergeSettings({ graphPointSize: `x` as never }).graphPointSize).toBe(100);
  });
});

describe(`bouton de l ecran vide`, () => {
  it(`est actif par defaut et reste desactivable`, () => {
    expect(mergeSettings(null).emptyStateButton).toBe(true);
    expect(mergeSettings({ emptyStateButton: false }).emptyStateButton).toBe(false);
    expect(mergeSettings({ emptyStateButton: `x` as unknown as boolean }).emptyStateButton).toBe(true);
  });
});

