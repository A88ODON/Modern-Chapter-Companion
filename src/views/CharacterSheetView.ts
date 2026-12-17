import { ItemView, WorkspaceLeaf, TFile, normalizePath, MarkdownRenderer } from "obsidian";
import type MCCompanionPlugin from "../../main";
import {
	MCCharacter,
	AbilityScores,
	abilityModifier,
	totalDR,
	relativeStatBarPercent,
	WeaponRef,
	SpellRef,
	defaultCharacter,
} from "../types";
import { listCharacterFiles, readCharacter, updateCharacter, createCharacter, ensureFolder } from "../characterStore";

export const CHARACTER_SHEET_VIEW_TYPE = "mc-companion-character-sheet";

export class CharacterSheetView extends ItemView {
	plugin: MCCompanionPlugin;
	allFiles: TFile[] = [];
	activeFile: TFile | null = null;
	character: MCCharacter = defaultCharacter();

	constructor(leaf: WorkspaceLeaf, plugin: MCCompanionPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return CHARACTER_SHEET_VIEW_TYPE;
	}

	getDisplayText(): string {
		return this.character.name || "MC: Forgettables character sheet";
	}

	getIcon(): string {
		return "scroll";
	}

	async onOpen() {
		// Auto-refresh if a character note is deleted, renamed, or added
		// from outside the plugin (Obsidian's file explorer, Finder sync, etc.)
		this.registerEvent(this.app.vault.on("delete", () => this.refreshAndRender()));
		this.registerEvent(this.app.vault.on("rename", () => this.refreshAndRender()));
		this.registerEvent(this.app.vault.on("create", () => this.refreshAndRender()));

		await this.refreshAndRender();
	}

	async onClose() {}

	// ---------- Data loading ----------

	private async refreshAndRender() {
		this.allFiles = await listCharacterFiles(this.app, this.plugin.settings.charactersFolderPath);
		this.allFiles.sort((a, b) => a.basename.localeCompare(b.basename));

		let active =
			this.allFiles.find((f) => f.path === this.plugin.settings.activeCharacterPath) ?? null;
		if (!active && this.allFiles.length > 0) {
			active = this.allFiles[0];
			await this.plugin.setActiveCharacter(active);
		}
		this.activeFile = active;
		this.character = active ? await readCharacter(this.app, active) : defaultCharacter();

		this.renderUI();
	}

	private async update(updater: (c: MCCharacter) => void) {
		if (!this.activeFile) return;
		await updateCharacter(this.app, this.activeFile, updater);
		await this.refreshAndRender();
	}

	// ---------- UI ----------

	private renderUI() {
		const container = this.contentEl;
		container.empty();
		container.addClass("mc-sheet");

		this.renderCharacterSwitcher(container);

		if (!this.activeFile) {
			container.createDiv({
				cls: "mc-empty-state",
				text: "No characters yet — type a name above and click \"New Character\" to get started.",
			});
			return;
		}

		const top = container.createDiv({ cls: "mc-page1-top" });
		this.renderPortraitAndDefenses(top.createDiv({ cls: "mc-col-left" }), this.character);
		this.renderDescription(top.createDiv({ cls: "mc-col-right" }), this.character);

		this.renderStatBars(container.createDiv({ cls: "mc-stats-section" }), this.character);
		this.renderBottomSections(container.createDiv({ cls: "mc-bottom-section" }), this.character);
	}

	private renderCharacterSwitcher(container: HTMLElement) {
		const bar = container.createDiv({ cls: "mc-character-switcher" });

		if (this.activeFile) {
			const swatch = bar.createDiv({ cls: "mc-tag-swatch" });
			swatch.setCssStyles({ backgroundColor: this.character.tagColor || "transparent" });
			if (this.character.tagLabel) {
				bar.createEl("span", { cls: "mc-tag-label", text: this.character.tagLabel });
			}
		}

		if (this.allFiles.length > 0) {
			const select = bar.createEl("select", { cls: "mc-character-select" }) as HTMLSelectElement;
			this.allFiles.forEach((f) => {
				const opt = select.createEl("option", { text: f.basename, value: f.path });
				if (this.activeFile && f.path === this.activeFile.path) opt.selected = true;
			});
			select.addEventListener("change", async () => {
				const file = this.allFiles.find((f) => f.path === select.value);
				if (file) {
					await this.plugin.setActiveCharacter(file);
					await this.refreshAndRender();
				}
			});

			if (this.activeFile) {
				const deleteBtn = bar.createEl("button", {
					text: "Delete Character",
					cls: "mc-delete-character-btn",
				});
				deleteBtn.addEventListener("click", async () => {
					if (!this.activeFile) return;
					const confirmed = window.confirm(
						`Delete "${this.activeFile.basename}"? The note will be moved to trash.`
					);
					if (!confirmed) return;
					await this.app.fileManager.trashFile(this.activeFile);
					this.plugin.settings.activeCharacterPath = null;
					await this.plugin.saveSettings();
					await this.refreshAndRender();
				});
			}
		}

		const nameInput = bar.createEl("input", {
			type: "text",
			placeholder: "New character name",
			cls: "mc-new-character-input",
		}) as HTMLInputElement;
		const createBtn = bar.createEl("button", { text: "+ New Character" });
		createBtn.addEventListener("click", async () => {
			const name = nameInput.value.trim();
			if (!name) return;
			const file = await createCharacter(this.app, this.plugin.settings.charactersFolderPath, name);
			await this.plugin.setActiveCharacter(file);
			nameInput.value = "";
			await this.refreshAndRender();
		});
	}

	private renderPortraitAndDefenses(container: HTMLElement, c: MCCharacter) {
		container.createEl("h3", { text: "Character" });

		// XP bar (v1.2) — sits above the portrait; manual, no fixed level-up
		// threshold in the rules, so both current and max are player-edited.
		const xpRow = container.createDiv({ cls: "mc-hp-row mc-xp-row" });
		xpRow.createEl("label", { text: `XP: ${c.xpCurrent} / ${c.xpMax}` });
		const xpBarOuter = xpRow.createDiv({ cls: "mc-bar-outer" });
		const xpPct = c.xpMax > 0 ? Math.max(0, Math.min(100, (c.xpCurrent / c.xpMax) * 100)) : 0;
		const xpBarFill = xpBarOuter.createDiv({ cls: "mc-bar-fill mc-xp-fill" });
		xpBarFill.setCssStyles({ width: `${xpPct}%` });

		const xpControls = container.createDiv({ cls: "mc-hp-controls" });
		const xpAmountInput = xpControls.createEl("input", {
			type: "number",
			placeholder: "Amount",
		}) as HTMLInputElement;
		const addXpBtn = xpControls.createEl("button", { text: "Add XP" });
		addXpBtn.addEventListener("click", () => {
			const amt = Number(xpAmountInput.value) || 0;
			this.update((ch) => (ch.xpCurrent = Math.min(ch.xpMax, ch.xpCurrent + amt)));
		});
		const spendXpBtn = xpControls.createEl("button", { text: "Spend XP" });
		spendXpBtn.addEventListener("click", () => {
			const amt = Number(xpAmountInput.value) || 0;
			this.update((ch) => (ch.xpCurrent = Math.max(0, ch.xpCurrent - amt)));
		});
		this.numberField(container, "Max XP (edit threshold)", c.xpMax, (v) =>
			this.update((ch) => (ch.xpMax = v))
		);

		const portraitZone = container.createDiv({ cls: "mc-portrait-dropzone" });
		if (c.portraitPath) {
			const img = portraitZone.createEl("img", { cls: "mc-portrait" });
			img.src = this.app.vault.adapter.getResourcePath(c.portraitPath);
		} else {
			portraitZone.createDiv({
				cls: "mc-portrait-placeholder",
				text: "Drag an image here to set portrait",
			});
		}
		portraitZone.addEventListener("dragover", (evt) => {
			evt.preventDefault();
			portraitZone.classList.add("mc-dropzone-active");
		});
		portraitZone.addEventListener("dragleave", () => {
			portraitZone.classList.remove("mc-dropzone-active");
		});
		portraitZone.addEventListener("drop", (evt) => {
			evt.preventDefault();
			portraitZone.classList.remove("mc-dropzone-active");
			const files = evt.dataTransfer?.files;
			if (files && files.length > 0) this.handlePortraitDrop(files);
		});

		this.textField(container, "Portrait path (vault-relative)", c.portraitPath, (v) =>
			this.update((ch) => (ch.portraitPath = v))
		);

		const hpRow = container.createDiv({ cls: "mc-hp-row" });
		hpRow.createEl("label", { text: `HP: ${c.hpCurrent} / ${c.hpMax}` });
		const hpBarOuter = hpRow.createDiv({ cls: "mc-bar-outer" });
		const hpPct = c.hpMax > 0 ? Math.max(0, Math.min(100, (c.hpCurrent / c.hpMax) * 100)) : 0;
		const hpBarFill = hpBarOuter.createDiv({ cls: "mc-bar-fill mc-hp-fill" });
		hpBarFill.setCssStyles({ width: `${hpPct}%` });

		const hpControls = container.createDiv({ cls: "mc-hp-controls" });
		const dmgInput = hpControls.createEl("input", { type: "number", placeholder: "Amount" }) as HTMLInputElement;
		const dmgBtn = hpControls.createEl("button", { text: "Damage" });
		dmgBtn.addEventListener("click", () => {
			const amt = Number(dmgInput.value) || 0;
			this.update((ch) => (ch.hpCurrent = Math.max(0, ch.hpCurrent - amt)));
		});
		const healBtn = hpControls.createEl("button", { text: "Heal" });
		healBtn.addEventListener("click", () => {
			const amt = Number(dmgInput.value) || 0;
			this.update((ch) => (ch.hpCurrent = Math.min(ch.hpMax, ch.hpCurrent + amt)));
		});

		this.numberField(container, "Current HP (direct edit)", c.hpCurrent, (v) =>
			this.update((ch) => (ch.hpCurrent = v))
		);
		this.numberField(container, "Max HP (level-up / XP edit)", c.hpMax, (v) =>
			this.update((ch) => (ch.hpMax = v))
		);

		const manaRow = container.createDiv({ cls: "mc-hp-row" });
		manaRow.createEl("label", { text: `Mana: ${c.manaCurrent} / ${c.manaMax}` });
		const manaBarOuter = manaRow.createDiv({ cls: "mc-bar-outer" });
		const manaPct = c.manaMax > 0 ? Math.max(0, Math.min(100, (c.manaCurrent / c.manaMax) * 100)) : 0;
		const manaBarFill = manaBarOuter.createDiv({ cls: "mc-bar-fill mc-mana-fill" });
		manaBarFill.setCssStyles({ width: `${manaPct}%` });

		const manaControls = container.createDiv({ cls: "mc-hp-controls" });
		const manaAmountInput = manaControls.createEl("input", {
			type: "number",
			placeholder: "Amount",
		}) as HTMLInputElement;
		const castBtn = manaControls.createEl("button", { text: "Cast Spell" });
		castBtn.addEventListener("click", () => {
			const amt = Number(manaAmountInput.value) || 0;
			this.update((ch) => (ch.manaCurrent = Math.max(0, ch.manaCurrent - amt)));
		});
		const restoreBtn = manaControls.createEl("button", { text: "Restore" });
		restoreBtn.addEventListener("click", () => {
			const amt = Number(manaAmountInput.value) || 0;
			this.update((ch) => (ch.manaCurrent = Math.min(ch.manaMax, ch.manaCurrent + amt)));
		});

		this.numberField(container, "Current mana (direct edit)", c.manaCurrent, (v) =>
			this.update((ch) => (ch.manaCurrent = v))
		);
		this.numberField(container, "Max mana (level-up edit)", c.manaMax, (v) =>
			this.update((ch) => (ch.manaMax = v))
		);

		const defRow = container.createDiv({ cls: "mc-defense-row" });
		this.numberField(defRow, "AC", c.ac, (v) => this.update((ch) => (ch.ac = v)));
		this.numberField(defRow, "DR bonus", c.drBonus, (v) => this.update((ch) => (ch.drBonus = v)));
		defRow.createDiv({
			cls: "mc-computed-field",
			text: `DR total: ${totalDR(c.ac, c.drBonus)} (floor(AC/3) + bonus)`,
		});
		this.numberField(defRow, "EC", c.ec, (v) => this.update((ch) => (ch.ec = v)));
		this.numberField(defRow, "Movement", c.movement, (v) => this.update((ch) => (ch.movement = v)));

		// Conditions/status tracker (v1.2)
		this.renderLinkableListField(container, "Conditions / Status", c.conditions, (list) =>
			this.update((ch) => (ch.conditions = list))
		);
	}

	private renderDescription(container: HTMLElement, c: MCCharacter) {
		container.createEl("h3", { text: "Description" });
		this.textField(container, "Name", c.name, (v) => this.update((ch) => (ch.name = v)));
		this.numberField(container, "Level", c.level, (v) => this.update((ch) => (ch.level = v)));
		this.renderLinkableField(container, "Ancestry", c.ancestry, (v) =>
			this.update((ch) => (ch.ancestry = v))
		);
		this.renderLinkableField(container, "Class", c.className, (v) =>
			this.update((ch) => (ch.className = v))
		);
		this.renderLinkableField(container, "Affiliation", c.affiliation, (v) =>
			this.update((ch) => (ch.affiliation = v))
		);
		this.renderLinkableField(container, "Personality", c.personality, (v) =>
			this.update((ch) => (ch.personality = v))
		);
		this.renderLinkableField(container, "Aura", c.aura, (v) => this.update((ch) => (ch.aura = v)));

		const tagRow = container.createDiv({ cls: "mc-tag-field-row" });
		this.textField(tagRow, "Tag", c.tagLabel, (v) => this.update((ch) => (ch.tagLabel = v)));
		const colorWrap = tagRow.createDiv({ cls: "mc-field" });
		colorWrap.createEl("label", { text: "Color" });
		const colorInput = colorWrap.createEl("input", {
			type: "color",
			value: c.tagColor || "#8e44ad",
		}) as HTMLInputElement;
		colorInput.addEventListener("change", () => {
			this.update((ch) => (ch.tagColor = colorInput.value));
		});
	}

	private renderStatBars(container: HTMLElement, c: MCCharacter) {
		container.createEl("h3", { text: "Stats" });
		const stats: (keyof AbilityScores)[] = ["str", "dex", "con", "int", "wis", "cha"];
		const labels: Record<keyof AbilityScores, string> = {
			str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha",
		};

		stats.forEach((key) => {
			const score = c.abilityScores[key];
			const mod = abilityModifier(score);
			const pct = relativeStatBarPercent(score, c.abilityScores);

			const row = container.createDiv({ cls: "mc-stat-row" });
			row.createEl("span", { cls: "mc-stat-label", text: labels[key] });

			const scoreInput = row.createEl("input", {
				type: "number",
				value: String(score),
				cls: "mc-stat-score-input",
			}) as HTMLInputElement;
			scoreInput.addEventListener("change", () => {
				const v = Number(scoreInput.value) || 0;
				this.update((ch) => (ch.abilityScores[key] = v));
			});

			row.createEl("span", { cls: "mc-stat-mod", text: `Mod ${mod >= 0 ? "+" : ""}${mod}` });

			const barOuter = row.createDiv({ cls: "mc-bar-outer mc-stat-bar-outer" });
			const barFill = barOuter.createDiv({ cls: "mc-bar-fill mc-stat-bar-fill" });
			barFill.setCssStyles({ width: `${pct}%` });
		});
	}

	private renderBottomSections(container: HTMLElement, c: MCCharacter) {
		container.createEl("h3", { text: "Equipment" });
		const eq = container.createDiv({ cls: "mc-equipment-grid" });
		(["head", "chest", "arms", "legs", "accessories"] as const).forEach((slot) => {
			this.renderLinkableField(eq, slot[0].toUpperCase() + slot.slice(1), c.equipment[slot], (v) =>
				this.update((ch) => (ch.equipment[slot] = v))
			);
		});

		this.renderLinkableNamedList(container, "Weapons", c.weapons, (list) =>
			this.update((ch) => (ch.weapons = list as WeaponRef[]))
		);

		// Storage/inventory (v1.2) — lives beneath weapons, per instruction
		container.createEl("h4", { text: "Storage" });
		this.renderLinkableField(container, "Storage container name", c.storage.name, (v) =>
			this.update((ch) => (ch.storage.name = v))
		);
		this.renderLinkableListField(container, "Inventory", c.storage.items, (list) =>
			this.update((ch) => (ch.storage.items = list))
		);

		container.createEl("h4", { text: "Skills" });
		(["personal", "class", "ancestry"] as const).forEach((group) => {
			this.renderLinkableListField(
				container,
				group[0].toUpperCase() + group.slice(1) + " Skills",
				c.skills[group],
				(list) => this.update((ch) => (ch.skills[group] = list))
			);
		});

		this.renderLinkableNamedList(container, "Spells", c.spells, (list) =>
			this.update((ch) => (ch.spells = list as SpellRef[]))
		);
	}

	// ---------- Portrait upload ----------

	private async handlePortraitDrop(fileList: FileList) {
		if (!this.activeFile) return;
		const file = fileList[0];
		if (!file || !file.type.startsWith("image/")) return;

		const buffer = await file.arrayBuffer();
		const folderPath = `${this.plugin.settings.charactersFolderPath}/Portraits`;
		await ensureFolder(this.app, folderPath);

		const ext = file.name.split(".").pop() || "png";
		const path = normalizePath(`${folderPath}/${this.activeFile.basename}.${ext}`);
		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) {
			await this.app.vault.modifyBinary(existing, buffer);
		} else {
			await this.app.vault.createBinary(path, buffer);
		}

		await this.update((ch) => (ch.portraitPath = path));
	}

	// ---------- Linkable-field click routing ----------

	/**
	 * MarkdownRenderer.render() draws internal-link styling but does not wire
	 * up navigation by itself outside a normal note view, so clicks on a
	 * rendered [[link]] are handled here: navigate on a link, otherwise hand
	 * off to the field's own enterEdit callback.
	 */
	private handleLinkableClick(evt: MouseEvent, enterEdit: () => void) {
		const target = evt.target as HTMLElement;
		const internalLink = target.closest("a.internal-link") as HTMLElement | null;
		if (internalLink) {
			evt.preventDefault();
			const href = internalLink.getAttribute("href") || internalLink.getAttribute("data-href") || "";
			if (href) this.app.workspace.openLinkText(href, this.activeFile?.path ?? "", false);
			return;
		}
		if (target.closest("a.external-link, a.tag")) return;
		enterEdit();
	}

	// ---------- Field helpers ----------

	private textField(container: HTMLElement, label: string, value: string, onChange: (v: string) => void) {
		const wrap = container.createDiv({ cls: "mc-field" });
		wrap.createEl("label", { text: label });
		const input = wrap.createEl("input", { type: "text", value }) as HTMLInputElement;
		input.addEventListener("change", () => onChange(input.value));
	}

	private numberField(container: HTMLElement, label: string, value: number, onChange: (v: number) => void) {
		const wrap = container.createDiv({ cls: "mc-field" });
		wrap.createEl("label", { text: label });
		const input = wrap.createEl("input", { type: "number", value: String(value) }) as HTMLInputElement;
		input.addEventListener("change", () => onChange(Number(input.value) || 0));
	}

	/**
	 * v1.2: a single-line field that renders its value as clickable Obsidian
	 * markdown (so a typed [[wikilink]] is clickable) and swaps to a plain
	 * text input on click for editing, reverting to the rendered view on blur.
	 */
	private renderLinkableField(
		container: HTMLElement,
		label: string,
		value: string,
		onChange: (v: string) => void
	) {
		const wrap = container.createDiv({ cls: "mc-field mc-linkable-field" });
		wrap.createEl("label", { text: label });
		const display = wrap.createDiv({ cls: "mc-linkable-display" });

		if (value.trim()) {
			MarkdownRenderer.render(this.app, value, display, this.activeFile?.path ?? "", this);
		} else {
			display.createSpan({ cls: "mc-linkable-empty", text: "Click to edit" });
		}

		display.addEventListener("click", (evt) => {
			this.handleLinkableClick(evt, () => {
				display.setCssStyles({ display: "none" });
				const input = wrap.createEl("input", { type: "text", value }) as HTMLInputElement;
				input.focus();
				const commit = () => {
					onChange(input.value);
					input.remove();
					display.setCssStyles({ display: "" });
				};
				input.addEventListener("blur", commit);
				input.addEventListener("keydown", (e) => {
					if (e.key === "Enter") input.blur();
				});
			});
		});
	}

	/**
	 * v1.2: a multi-line (one-per-line) field with the same click-to-edit,
	 * render-as-markdown behavior as renderLinkableField, for skills/
	 * conditions/inventory style lists.
	 */
	private renderLinkableListField(
		container: HTMLElement,
		label: string,
		items: string[],
		onChange: (list: string[]) => void
	) {
		const wrap = container.createDiv({ cls: "mc-field mc-list-field mc-linkable-field" });
		wrap.createEl("label", { text: label + " (one per line, supports [[links]])" });
		const display = wrap.createDiv({ cls: "mc-linkable-list-display" });

		if (items.length === 0) {
			display.createSpan({ cls: "mc-linkable-empty", text: "Click to edit" });
		} else {
			items.forEach((item) => {
				const line = display.createDiv({ cls: "mc-linkable-list-line" });
				MarkdownRenderer.render(this.app, item, line, this.activeFile?.path ?? "", this);
			});
		}

		display.addEventListener("click", (evt) => {
			this.handleLinkableClick(evt, () => {
				display.setCssStyles({ display: "none" });
				const textarea = wrap.createEl("textarea", { text: items.join("\n") }) as HTMLTextAreaElement;
				textarea.focus();
				textarea.addEventListener("blur", () => {
					const list = textarea.value.split("\n").map((s) => s.trim()).filter(Boolean);
					onChange(list);
					textarea.remove();
					display.setCssStyles({ display: "" });
				});
			});
		});
	}

	/**
	 * v1.2: like renderLinkableListField but for "Name :: description" pairs
	 * (weapons/spells) — rendered as bold name + description markdown.
	 */
	private renderLinkableNamedList(
		container: HTMLElement,
		label: string,
		items: { name: string; description?: string }[],
		onChange: (list: { name: string; description?: string }[]) => void
	) {
		const wrap = container.createDiv({ cls: "mc-field mc-list-field mc-linkable-field" });
		wrap.createEl("label", { text: `${label} (one per line: Name :: description, supports [[links]])` });
		const display = wrap.createDiv({ cls: "mc-linkable-list-display" });

		if (items.length === 0) {
			display.createSpan({ cls: "mc-linkable-empty", text: "Click to edit" });
		} else {
			items.forEach((i) => {
				const line = display.createDiv({ cls: "mc-linkable-list-line" });
				const text = i.description ? `**${i.name}** — ${i.description}` : `**${i.name}**`;
				MarkdownRenderer.render(this.app, text, line, this.activeFile?.path ?? "", this);
			});
		}

		display.addEventListener("click", (evt) => {
			this.handleLinkableClick(evt, () => {
				display.setCssStyles({ display: "none" });
				const raw = items.map((i) => (i.description ? `${i.name} :: ${i.description}` : i.name)).join("\n");
				const textarea = wrap.createEl("textarea", { text: raw }) as HTMLTextAreaElement;
				textarea.focus();
				textarea.addEventListener("blur", () => {
					const list = textarea.value
						.split("\n")
						.map((line) => line.trim())
						.filter(Boolean)
						.map((line) => {
							const [name, ...rest] = line.split("::");
							const description = rest.join("::").trim();
							return description ? { name: name.trim(), description } : { name: name.trim() };
						});
					onChange(list);
					textarea.remove();
					display.setCssStyles({ display: "" });
				});
			});
		});
	}
}
