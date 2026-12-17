import { FuzzySuggestModal, Modal, Setting, type App } from "obsidian";
import type { Idea, Side } from "./core/ledger";

interface PromptOptions {
  title: string;
  placeholder: string;
  submitLabel: string;
  value?: string;
}

export class PromptModal extends Modal {
  constructor(app: App, private readonly options: PromptOptions, private readonly onSubmit: (value: string) => void) {
    super(app);
  }

  onOpen(): void {
    const { title, placeholder, submitLabel, value = "" } = this.options;
    this.titleEl.setText(title);
    const input = this.contentEl.createEl("input", {
      type: "text",
      cls: "idea-ledger-prompt",
      value,
      placeholder,
      attr: { "aria-label": title },
    });
    const submit = () => {
      const text = input.value.trim();
      if (!text) return;
      this.close();
      this.onSubmit(text);
    };
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      submit();
    });
    new Setting(this.contentEl).addButton((button) => button.setButtonText(submitLabel).setCta().onClick(submit));
    input.focus();
    input.select();
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class IdeaPickerModal extends FuzzySuggestModal<Idea> {
  constructor(app: App, private readonly ideas: Idea[], private readonly onPick: (idea: Idea) => void) {
    super(app);
    this.setPlaceholder("Pick the idea this note is evidence for or against");
  }

  getItems(): Idea[] {
    return this.ideas;
  }

  getItemText(idea: Idea): string {
    return idea.title;
  }

  onChooseItem(idea: Idea): void {
    this.onPick(idea);
  }
}

export class SideModal extends Modal {
  constructor(app: App, private readonly ideaTitle: string, private readonly onPick: (side: Side) => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(`Is this for or against "${this.ideaTitle}"?`);
    const setting = new Setting(this.contentEl);
    for (const side of ["for", "against"] as const) {
      setting.addButton((button) =>
        button.setButtonText(side === "for" ? "For" : "Against").onClick(() => {
          this.close();
          this.onPick(side);
        }),
      );
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class StageModal extends Modal {
  constructor(
    app: App,
    private readonly idea: Idea,
    private readonly stages: string[],
    private readonly onSubmit: (stage: string, nextStep: string) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    let { stage, nextStep } = this.idea;
    this.titleEl.setText(`Stage for "${this.idea.title}"`);
    new Setting(this.contentEl).setName("Stage").addDropdown((dropdown) => {
      for (const option of stageOptions(this.stages, stage)) dropdown.addOption(option, option || "None");
      dropdown.setValue(stage).onChange((value) => (stage = value));
    });
    new Setting(this.contentEl)
      .setName("Next step")
      .addText((text) => text.setValue(nextStep).onChange((value) => (nextStep = value.trim())));
    new Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText("Save")
        .setCta()
        .onClick(() => {
          this.close();
          this.onSubmit(stage, nextStep);
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/** The stages to offer, keeping a custom one already written in the note. */
export function stageOptions(stages: string[], current: string): string[] {
  return ["", ...stages, ...(current && !stages.includes(current) ? [current] : [])];
}
