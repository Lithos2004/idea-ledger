import { PluginSettingTab, Setting } from "obsidian";
import { DEFAULT_STAGES, parseStages } from "./core/board";
import type { KnownEvidence } from "./core/nudge";
import type { SelfWrite } from "./core/selfWrites";
import type IdeaLedgerPlugin from "./main";

export interface LedgerSettings {
  ideaFolder: string;
  evidenceFolder: string;
  ideaTemplate: string;
  staleAfterDays: number;
  stages: string[];
}

export interface LedgerData {
  settings: LedgerSettings;
  selfWrites: Record<string, SelfWrite>;
  shelvedEvidence: KnownEvidence;
}

export const DEFAULT_SETTINGS: LedgerSettings = {
  ideaFolder: "Ideas",
  evidenceFolder: "Ideas/Evidence",
  ideaTemplate: "",
  staleAfterDays: 180,
  stages: [...DEFAULT_STAGES],
};

export class LedgerSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: IdeaLedgerPlugin) {
    super(plugin.app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    const { settings } = this.plugin.data;
    containerEl.empty();

    this.addText("Idea folder", "Where new ideas are created.", "ideaFolder", "Ideas");
    this.addText("Evidence folder", "Where new evidence notes are created.", "evidenceFolder", "Ideas/Evidence");
    this.addText(
      "Idea template",
      "Optional note to start new ideas from. {{title}} and {{date}} are filled in, and the ledger properties are added for you.",
      "ideaTemplate",
      "Templates/Idea",
    );

    new Setting(containerEl)
      .setName("Evidence goes stale after")
      .setDesc("Days since the evidence was observed. A note can override this with stale_after, such as 90d, 6m or never.")
      .addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = "1";
        text.setValue(String(settings.staleAfterDays)).onChange(async (value) => {
          const days = Number(value);
          if (!Number.isInteger(days) || days < 1) return;
          settings.staleAfterDays = days;
          await this.plugin.saveLedgerData();
          this.plugin.index.invalidate();
        });
      });

    new Setting(containerEl)
      .setName("Stages")
      .setDesc(
        "Columns for active ideas on the board, separated by commas. Renaming one here doesn't change your notes: ideas with the old name keep their own column until you move them.",
      )
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_STAGES.join(", "))
          .setValue(settings.stages.join(", "))
          .onChange(async (value) => {
            settings.stages = parseStages(value);
            await this.plugin.saveLedgerData();
            this.plugin.index.invalidate();
          }),
      );
  }

  private addText(
    name: string,
    description: string,
    key: "ideaFolder" | "evidenceFolder" | "ideaTemplate",
    placeholder: string,
  ): void {
    const { settings } = this.plugin.data;
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(description)
      .addText((text) =>
        text
          .setPlaceholder(placeholder)
          .setValue(settings[key])
          .onChange(async (value) => {
            settings[key] = value.trim();
            await this.plugin.saveLedgerData();
          }),
      );
  }
}
