import { Plugin, TFile } from "obsidian";
import { CHARACTER_SHEET_VIEW_TYPE, CharacterSheetView } from "./src/views/CharacterSheetView";

// v1.0 scope: a per-character sheet (Page 1 only — Page 2 and Traits were
// removed per correction, Nov 2026), backed by real vault notes (one .md
// file per character, see src/characterStore.ts) so characters are
// shareable as plain files between players.

interface MCCompanionSettings {
	charactersFolderPath: string;
	activeCharacterPath: string | null;
}

const DEFAULT_SETTINGS: MCCompanionSettings = {
	charactersFolderPath: "MC Characters",
	activeCharacterPath: null,
};

export default class MCCompanionPlugin extends Plugin {
	settings!: MCCompanionSettings; // assigned in onload() via loadSettings() before any other use

	async onload() {
		await this.loadSettings();

		this.registerView(
			CHARACTER_SHEET_VIEW_TYPE,
			(leaf) => new CharacterSheetView(leaf, this)
		);

		this.addRibbonIcon("scroll", "Open MC: Forgettables character sheet", () => {
			this.activateCharacterSheetView();
		});

		this.addCommand({
			id: "open-character-sheet",
			name: "Open character sheet",
			callback: () => this.activateCharacterSheetView(),
		});
	}

	onunload() {}

	async activateCharacterSheetView() {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(CHARACTER_SHEET_VIEW_TYPE)[0];
		if (!leaf) {
			leaf = workspace.getLeaf("tab");
			await leaf.setViewState({ type: CHARACTER_SHEET_VIEW_TYPE, active: true });
		}
		workspace.revealLeaf(leaf);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	async setActiveCharacter(file: TFile) {
		this.settings.activeCharacterPath = file.path;
		await this.saveSettings();
	}
}
