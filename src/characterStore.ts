import { App, TFile, TFolder, normalizePath, parseYaml, stringifyYaml } from "obsidian";
import { MCCharacter, defaultCharacter } from "./types";

// Each character is a real vault note (one .md file per character) under
// the configured folder, with the full MCCharacter shape stored as YAML
// frontmatter. The note body is left empty — all structured data lives in
// frontmatter so Obsidian's own file explorer, search and backlinks work
// on these notes like any other.

function mergeCharacter(fm: Record<string, unknown> | undefined): MCCharacter {
	const d = defaultCharacter();
	if (!fm) return d;
	const abilityScores = (fm.abilityScores as Partial<MCCharacter["abilityScores"]>) ?? {};
	const equipment = (fm.equipment as Partial<MCCharacter["equipment"]>) ?? {};
	const skills = (fm.skills as Partial<MCCharacter["skills"]>) ?? {};
	const storage = (fm.storage as Partial<MCCharacter["storage"]>) ?? {};
	return {
		name: (fm.name as string) ?? d.name,
		level: (fm.level as number) ?? d.level,
		ancestry: (fm.ancestry as string) ?? d.ancestry,
		className: (fm.className as string) ?? d.className,
		affiliation: (fm.affiliation as string) ?? d.affiliation,
		personality: (fm.personality as string) ?? d.personality,
		aura: (fm.aura as string) ?? d.aura,
		tagLabel: (fm.tagLabel as string) ?? d.tagLabel,
		tagColor: (fm.tagColor as string) ?? d.tagColor,
		portraitPath: (fm.portraitPath as string) ?? d.portraitPath,
		xpCurrent: (fm.xpCurrent as number) ?? d.xpCurrent,
		xpMax: (fm.xpMax as number) ?? d.xpMax,
		hpCurrent: (fm.hpCurrent as number) ?? d.hpCurrent,
		hpMax: (fm.hpMax as number) ?? d.hpMax,
		manaCurrent: (fm.manaCurrent as number) ?? d.manaCurrent,
		manaMax: (fm.manaMax as number) ?? d.manaMax,
		ac: (fm.ac as number) ?? d.ac,
		ec: (fm.ec as number) ?? d.ec,
		movement: (fm.movement as number) ?? d.movement,
		drBonus: (fm.drBonus as number) ?? d.drBonus,
		conditions: (fm.conditions as string[]) ?? d.conditions,
		abilityScores: { ...d.abilityScores, ...abilityScores },
		equipment: { ...d.equipment, ...equipment },
		weapons: (fm.weapons as MCCharacter["weapons"]) ?? d.weapons,
		storage: { ...d.storage, ...storage },
		skills: { ...d.skills, ...skills },
		spells: (fm.spells as MCCharacter["spells"]) ?? d.spells,
	};
}

export async function ensureFolder(app: App, folderPath: string): Promise<void> {
	const path = normalizePath(folderPath);
	if (!app.vault.getAbstractFileByPath(path)) {
		await app.vault.createFolder(path);
	}
}

export async function listCharacterFiles(app: App, folderPath: string): Promise<TFile[]> {
	const folder = app.vault.getAbstractFileByPath(normalizePath(folderPath));
	if (!(folder instanceof TFolder)) return [];
	return folder.children.filter((f): f is TFile => f instanceof TFile && f.extension === "md");
}

export async function readCharacter(app: App, file: TFile): Promise<MCCharacter> {
	// Read the file directly rather than via metadataCache.getFileCache():
	// the metadata cache updates asynchronously after a write and can lag
	// briefly behind the actual file content, which previously caused a
	// just-saved field to read back as stale/blank. A direct vault.read()
	// always reflects what's actually on disk.
	const content = await app.vault.read(file);
	const match = content.match(/^---\n([\s\S]*?)\n---/);
	if (match) {
		try {
			const fm = parseYaml(match[1]) as Record<string, unknown>;
			return mergeCharacter(fm);
		} catch {
			return defaultCharacter();
		}
	}
	return defaultCharacter();
}

export async function updateCharacter(
	app: App,
	file: TFile,
	updater: (c: MCCharacter) => void
): Promise<void> {
	// Merge and apply the update entirely inside processFrontMatter's own
	// callback, using the live `fm` it hands us — never a separately-read
	// snapshot. Reading current state externally (even via vault.read())
	// and then writing it back with Object.assign risks a race: if another
	// write landed between the read and this write, that full-object
	// overwrite would silently erase it. Merging from the callback's own
	// `fm` keeps every update atomic against the file as it stands right
	// before this write is applied.
	await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
		const current = mergeCharacter(fm);
		updater(current);
		Object.assign(fm, current);
	});
}

export async function createCharacter(app: App, folderPath: string, name: string): Promise<TFile> {
	await ensureFolder(app, folderPath);
	const safeName = name.trim() || "New Character";

	let filename = `${safeName}.md`;
	let path = normalizePath(`${folderPath}/${filename}`);
	let counter = 2;
	while (app.vault.getAbstractFileByPath(path)) {
		filename = `${safeName} ${counter}.md`;
		path = normalizePath(`${folderPath}/${filename}`);
		counter++;
	}

	const character = defaultCharacter();
	character.name = safeName;
	const content = `---\n${stringifyYaml(character)}---\n`;
	return await app.vault.create(path, content);
}
