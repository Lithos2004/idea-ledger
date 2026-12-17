import { MarkdownView, Notice, Platform, Plugin, TFile, type Menu } from "obsidian";
import { LedgerActions } from "./actions";
import { BoardView, type Grouping } from "./boardView";
import { DEFAULT_FILTER, type ShelfFilter } from "./core/filter";
import type { Idea, Side } from "./core/ledger";
import { evidencePaths, moveKnownPath, syncShelved } from "./core/nudge";
import { DETAIL_VIEW, DetailView } from "./detailView";
import { LedgerIndex } from "./index";
import { IdeaPickerModal, PromptModal, SideModal, StageModal } from "./modals";
import { DEFAULT_SETTINGS, LedgerSettingTab, type LedgerData } from "./settings";
import { ShelfView } from "./shelfView";
import { BOARD_VIEW, SHELF_VIEW, type LedgerView } from "./viewSwitch";

interface NoteCommand {
  id: string;
  name: string;
  icon: string;
  appliesTo: (file: TFile) => boolean;
  run: (file: TFile) => void;
}

export default class IdeaLedgerPlugin extends Plugin {
  data: LedgerData = { settings: { ...DEFAULT_SETTINGS }, selfWrites: {}, shelvedEvidence: {} };
  /** Kept until Obsidian closes, so switching views doesn't reset them. */
  readonly shelfFilter: ShelfFilter = { ...DEFAULT_FILTER, statuses: [...DEFAULT_FILTER.statuses] };
  boardGrouping: Grouping = "status";
  index!: LedgerIndex;
  actions!: LedgerActions;

  async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<LedgerData> | null;
    this.data = {
      settings: { ...DEFAULT_SETTINGS, ...saved?.settings },
      selfWrites: { ...saved?.selfWrites },
      shelvedEvidence: { ...saved?.shelvedEvidence },
    };
    this.index = new LedgerIndex(this);
    this.actions = new LedgerActions(this);

    this.registerView(SHELF_VIEW, (leaf) => new ShelfView(leaf, this));
    this.registerView(BOARD_VIEW, (leaf) => new BoardView(leaf, this));
    this.registerView(DETAIL_VIEW, (leaf) => new DetailView(leaf, this));
    this.addSettingTab(new LedgerSettingTab(this));
    this.addRibbonIcon("library", "Idea Ledger", () => this.actions.run(this.openLedger()));
    this.addCommands();
    this.app.workspace.onLayoutReady(() => this.addChild(this.index));
  }

  saveLedgerData(): Promise<void> {
    return this.saveData(this.data);
  }

  forgetPath(path: string): void {
    const { selfWrites, shelvedEvidence } = this.data;
    if (!(path in selfWrites) && !(path in shelvedEvidence)) return;
    delete selfWrites[path];
    delete shelvedEvidence[path];
    this.actions.run(this.saveLedgerData());
  }

  movePath(oldPath: string, newPath: string): void {
    const record = this.data.selfWrites[oldPath];
    const known = moveKnownPath(this.data.shelvedEvidence, oldPath, newPath);
    if (!record && !known) return;
    if (record) {
      delete this.data.selfWrites[oldPath];
      this.data.selfWrites[newPath] = record;
    }
    if (known) this.data.shelvedEvidence = known;
    this.actions.run(this.saveLedgerData());
  }

  /** Notes which evidence each idea had when it was shelved, however its status was changed. */
  trackShelved(): void {
    const known = syncShelved(this.index.all(), this.data.shelvedEvidence);
    if (!known) return;
    this.data.shelvedEvidence = known;
    this.actions.run(this.saveLedgerData());
  }

  /** Clears the nudge for a shelved idea until more evidence arrives. */
  async acknowledgeEvidence(path: string): Promise<void> {
    const idea = this.index.get(path);
    if (idea?.status !== "shelved") return;
    this.data.shelvedEvidence[path] = evidencePaths(idea);
    await this.saveLedgerData();
    this.index.invalidate();
  }

  /** Returns to whichever view is already open, or starts on the board. */
  private openLedger(): Promise<void> {
    const shelfIsOpen = this.app.workspace.getLeavesOfType(SHELF_VIEW).length > 0;
    const boardIsOpen = this.app.workspace.getLeavesOfType(BOARD_VIEW).length > 0;
    return this.openView(shelfIsOpen && !boardIsOpen ? SHELF_VIEW : BOARD_VIEW);
  }

  async openView(type: LedgerView): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(type)[0];
    const leaf = existing ?? workspace.getLeaf("tab");
    if (!existing) await leaf.setViewState({ type, active: true });
    await workspace.revealLeaf(leaf);
  }

  async openDetail(path: string): Promise<void> {
    const { workspace } = this.app;
    const leaf =
      workspace.getLeavesOfType(DETAIL_VIEW)[0] ??
      // Phones have no room for a sidebar, so use a full tab there.
      (Platform.isPhone ? workspace.getLeaf("tab") : workspace.getRightLeaf(false));
    if (!leaf) return;
    await leaf.setViewState({ type: DETAIL_VIEW, active: true, state: { path } });
    await workspace.revealLeaf(leaf);
  }

  promptNewIdea(): void {
    new PromptModal(
      this.app,
      { title: "New idea", placeholder: "What's the idea called?", submitLabel: "Create" },
      (title) => this.actions.run(this.actions.createIdea(title)),
    ).open();
  }

  promptVerdict(idea: Idea): void {
    new PromptModal(
      this.app,
      {
        title: `Verdict on "${idea.title}"`,
        placeholder: "What do you think now, in one line?",
        submitLabel: "Record",
        value: idea.verdict,
      },
      (verdict) => this.actions.run(this.actions.recordVerdict(this.actions.file(idea.path), verdict)),
    ).open();
  }

  private addCommands(): void {
    this.addCommand({ id: "open-shelf", name: "Open shelf", callback: () => this.actions.run(this.openView(SHELF_VIEW)) });
    this.addCommand({ id: "open-board", name: "Open board", callback: () => this.actions.run(this.openView(BOARD_VIEW)) });
    this.addCommand({ id: "new-idea", name: "New idea", callback: () => this.promptNewIdea() });

    const commands = this.noteCommands();
    for (const command of commands) {
      this.addCommand({
        id: command.id,
        name: command.name,
        checkCallback: (checking) => {
          const file = this.app.workspace.getActiveFile();
          if (!file || !command.appliesTo(file)) return false;
          if (!checking) command.run(file);
          return true;
        },
      });
    }

    const fillMenu = (menu: Menu, file: TFile, available: NoteCommand[]) => {
      for (const command of available.filter((candidate) => candidate.appliesTo(file))) {
        menu.addItem((item) =>
          item
            .setTitle(`Idea Ledger: ${command.name.charAt(0).toLowerCase()}${command.name.slice(1)}`)
            .setIcon(command.icon)
            .onClick(() => command.run(file)),
        );
      }
    };
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (file instanceof TFile) fillMenu(menu, file, commands);
      }),
    );
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, view) => {
        const evidenceCommands = commands.filter((command) => command.id.startsWith("add-evidence-"));
        if (view.file && editor.somethingSelected()) fillMenu(menu, view.file, evidenceCommands);
      }),
    );
  }

  private noteCommands(): NoteCommand[] {
    const isIdea = (file: TFile) => this.index.isIdea(file);
    const isOtherNote = (file: TFile) => file.extension === "md" && !this.index.isIdea(file);
    const withIdea = (file: TFile, use: (idea: Idea) => void) => {
      const idea = this.index.get(file.path);
      if (idea) use(idea);
    };
    const addEvidence = (side: Side): NoteCommand => ({
      id: `add-evidence-${side}`,
      name: `Add evidence ${side} this idea`,
      icon: side === "for" ? "thumbs-up" : "thumbs-down",
      appliesTo: isIdea,
      run: (file) => this.actions.run(this.actions.addEvidence(file, side, this.selectionIn(file))),
    });

    return [
      addEvidence("for"),
      addEvidence("against"),
      {
        id: "link-as-evidence",
        name: "Link this note as evidence",
        icon: "link",
        appliesTo: isOtherNote,
        run: (file) => this.promptLink(file),
      },
      {
        id: "mark-surfaced",
        name: "Mark surfaced",
        icon: "sunrise",
        appliesTo: isIdea,
        run: (file) =>
          this.actions.run(
            this.actions.markSurfaced(file).then(() => new Notice(`Marked "${file.basename}" as surfaced today.`)),
          ),
      },
      {
        id: "record-verdict",
        name: "Record verdict",
        icon: "gavel",
        appliesTo: isIdea,
        run: (file) => withIdea(file, (idea) => this.promptVerdict(idea)),
      },
      {
        id: "set-stage",
        name: "Set stage and next step",
        icon: "list-checks",
        appliesTo: (file) => isIdea(file) && this.index.get(file.path)?.status === "active",
        run: (file) =>
          withIdea(file, (idea) =>
            new StageModal(this.app, idea, this.data.settings.stages, (stage, nextStep) =>
              this.actions.run(this.actions.setStageAndNextStep(file, stage, nextStep)),
            ).open(),
          ),
      },
      {
        id: "track-note",
        name: "Add this note to the ledger as an idea",
        icon: "library",
        appliesTo: (file) => isOtherNote(file) && !this.index.isEvidence(file),
        run: (file) => this.actions.run(this.actions.trackNote(file)),
      },
    ];
  }

  private promptLink(note: TFile): void {
    const ideas = this.index.all();
    if (!ideas.length) {
      new Notice("There are no ideas in the ledger yet.");
      return;
    }
    new IdeaPickerModal(this.app, ideas, (idea) => {
      new SideModal(this.app, idea.title, (side) =>
        this.actions.run(this.actions.linkEvidence(note, this.actions.file(idea.path), side)),
      ).open();
    }).open();
  }

  private selectionIn(file: TFile): string {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return view?.file === file ? view.editor.getSelection() : "";
  }
}
