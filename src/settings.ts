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

interface SettingRow {
  name: string;
  desc: string;
  control:
    | { type: "text"; key: keyof LedgerSettings; placeholder: string }
    | { type: "number"; key: keyof LedgerSettings; min: number; step: number };
}

const ROWS: SettingRow[] = [
  {
    name: "Idea folder",
    desc: "Where new ideas are created.",
    control: { type: "text", key: "ideaFolder", placeholder: DEFAULT_SETTINGS.ideaFolder },
  },
  {
    name: "Evidence folder",
    desc: "Where new evidence notes are created.",
    control: { type: "text", key: "evidenceFolder", placeholder: DEFAULT_SETTINGS.evidenceFolder },
  },
  {
    name: "Idea template",
    desc: "Optional note to start new ideas from. {{title}} and {{date}} are filled in, and the ledger properties are added for you.",
    control: { type: "text", key: "ideaTemplate", placeholder: "Templates/Idea" },
  },
  {
    name: "Evidence goes stale after",
    desc: "Days since the evidence was observed. A note can override this with stale_after, such as 90d, 6m or never.",
    control: { type: "number", key: "staleAfterDays", min: 1, step: 1 },
  },
  {
    name: "Stages",
    desc: "Columns for active ideas on the board, separated by commas. Renaming one here doesn't change your notes: ideas with the old name keep their own column until you move them.",
    control: { type: "text", key: "stages", placeholder: DEFAULT_STAGES.join(", ") },
  },
];

export class LedgerSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: IdeaLedgerPlugin) {
    super(plugin.app, plugin);
  }

  /** Obsidian 1.13 and later build the tab from this, which also makes it searchable. */
  getSettingDefinitions(): SettingRow[] {
    return ROWS;
  }

  getControlValue(key: string): unknown {
    return this.read(key as keyof LedgerSettings);
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    await this.save(key as keyof LedgerSettings, value);
  }

  /** Builds the tab on versions before 1.13. */
  display(): void {
    this.containerEl.empty();
    for (const { name, desc, control } of ROWS) {
      new Setting(this.containerEl)
        .setName(name)
        .setDesc(desc)
        .addText((text) => {
          if (control.type === "number") {
            text.inputEl.type = "number";
            text.inputEl.min = String(control.min);
          } else {
            text.setPlaceholder(control.placeholder);
          }
          text.setValue(String(this.read(control.key))).onChange((value) => this.save(control.key, value));
        });
    }
  }

  private read(key: keyof LedgerSettings): string | number {
    const value = this.plugin.data.settings[key];
    return Array.isArray(value) ? value.join(", ") : value;
  }

  private async save(key: keyof LedgerSettings, value: unknown): Promise<void> {
    const { settings } = this.plugin.data;
    if (key === "staleAfterDays") {
      const days = Number(value);
      if (!Number.isInteger(days) || days < 1) return;
      settings.staleAfterDays = days;
    } else {
      const text = typeof value === "string" ? value.trim() : "";
      if (key === "stages") settings.stages = parseStages(text);
      else settings[key] = text;
    }
    await this.plugin.saveLedgerData();
    this.plugin.index.invalidate();
  }
}
