import { safeFolder } from "../core/paths";
import { PluginSettingTab, Setting, Notice, type App } from "obsidian";
import { formatReport } from "../core/report";
import { current, setLanguage, t } from "./i18n";
import type NeedlePlugin from "../main";

export class NeedleSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: NeedlePlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;

    new Setting(containerEl)
      .setName(t(`setLang`))
      .addDropdown((d) =>
        d
          .addOption(`auto`, t(`setLangAuto`))
          .addOption(`fr`, `Français`)
          .addOption(`en`, `English`)
          .setValue(s.language)
          .onChange(async (v) => {
            s.language = v as typeof s.language;
            setLanguage(s.language);
            await this.plugin.saveSettings();
            this.display();
          }),
      );

    new Setting(containerEl)
      .setName(t(`setExcluded`))
      .setDesc(t(`setExcludedDesc`))
      .addTextArea((a) =>
        a.setValue(s.excludedFolders.join(`\n`)).onChange(async (v) => {
          s.excludedFolders = v.split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length > 0);
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName(t(`setDocs`))
      .setDesc(t(`setDocsDesc`))
      .addToggle((tg) =>
        tg.setValue(s.indexDocuments).onChange(async (v) => {
          s.indexDocuments = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName(t(`setDocsMobile`))
      .setDesc(t(`setDocsMobileDesc`))
      .addToggle((tg) =>
        tg.setValue(s.indexDocumentsOnMobile).onChange(async (v) => {
          s.indexDocumentsOnMobile = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName(t(`setNames`))
      .setDesc(t(`setNamesDesc`))
      .addToggle((tg) =>
        tg.setValue(s.indexOtherFilesByName).onChange(async (v) => {
          s.indexOtherFilesByName = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName(t(`setMaxSize`))
      .addText((x) =>
        x.setValue(String(s.maxFileSizeMB)).onChange(async (v) => {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0 && n <= 1000) {
            s.maxFileSizeMB = n;
            await this.plugin.saveSettings();
          }
        }),
      );

    new Setting(containerEl)
      .setName(t(`setMaxResults`))
      .addText((x) =>
        x.setValue(String(s.maxResults)).onChange(async (v) => {
          const n = Math.floor(Number(v));
          if (Number.isFinite(n) && n >= 10 && n <= 1000) {
            s.maxResults = n;
            await this.plugin.saveSettings();
          }
        }),
      );

    new Setting(containerEl)
      .setName(t(`setJoin`))
      .setDesc(t(`setJoinDesc`))
      .addDropdown((d) =>
        d
          .addOption(`OR`, `OU`)
          .addOption(`AND`, `ET`)
          .setValue(s.defaultJoin)
          .onChange(async (v) => {
            s.defaultJoin = v === `AND` ? `AND` : `OR`;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName(t(`setFavFolder`))
      .setDesc(t(`setFavFolderDesc`))
      .addText((x) =>
        x
          .setPlaceholder(`Needle in a haystack`)
          .setValue(s.favoritesFolder)
          .onChange(async (v) => {
            s.favoritesFolder = safeFolder(v, `Needle in a haystack`);
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName(t(`setOpenMode`))
      .setDesc(t(`setOpenModeDesc`))
      .addDropdown((d) =>
        d
          .addOption(`modal`, t(`modeModal`))
          .addOption(`window`, t(`modeWindow`))
          .addOption(`tab`, t(`modeTab`))
          .setValue(s.openMode)
          .onChange(async (v) => {
            s.openMode = v === `modal` || v === `tab` ? v : `window`;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName(t(`setStartup`))
      .setDesc(t(`setStartupDesc`))
      .addToggle((tg) =>
        tg.setValue(s.openOnStartup).onChange(async (v) => {
          s.openOnStartup = v;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName(t(`setEmptyBtn`))
      .setDesc(t(`setEmptyBtnDesc`))
      .addToggle((tg) =>
        tg.setValue(s.emptyStateButton).onChange(async (v) => {
          s.emptyStateButton = v;
          await this.plugin.saveSettings();
          this.plugin.refreshEmptyStateButtons();
        }),
      );

    const sizeSetting = new Setting(containerEl).setName(`${t(`setPointSize`)} : ${s.graphPointSize} %`).setDesc(t(`setPointSizeDesc`));
    sizeSetting.addSlider((sl) =>
      sl
        .setLimits(30, 200, 10)
        .setValue(s.graphPointSize)
        .onChange(async (v) => {
          s.graphPointSize = v;
          sizeSetting.setName(`${t(`setPointSize`)} : ${v} %`);
          await this.plugin.saveSettings();
        }),
    );

    new Setting(containerEl)
      .setName(t(`setCompact`))
      .setDesc(t(`setCompactDesc`))
      .addButton((b) => b.setButtonText(t(`btnPlace`)).onClick(() => void this.plugin.activateCompact()));

    new Setting(containerEl)
      .setName(t(`setRebuild`))
      .setDesc(t(`setRebuildDesc`))
      .addButton((b) => b.setButtonText(t(`btnRebuild`)).onClick(() => void this.plugin.rebuild()));

    new Setting(containerEl)
      .setName(t(`setClear`))
      .setDesc(t(`setClearDesc`))
      .addButton((b) =>
        b.setButtonText(t(`btnClear`)).onClick(async () => {
          await this.plugin.indexer.clearCache();
          new Notice(t(`cacheCleared`));
        }),
      );

    const rep = s.lastIndexReport;
    const repSetting = new Setting(containerEl).setName(t(`setReport`)).setDesc(rep ? t(`setReportDesc`) : t(`setReportNone`));
    if (rep) {
      const text = formatReport(rep, current());
      repSetting.addButton((b) =>
        b.setButtonText(t(`btnCopyReport`)).onClick(async () => {
          await navigator.clipboard.writeText(text);
          new Notice(t(`reportCopied`));
        }),
      );
      const box = containerEl.createEl(`pre`, { cls: `needle-report` });
      box.setText(text);
    }
  }
}
