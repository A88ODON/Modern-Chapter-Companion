// Data model for the v1.0 character sheet.
// See CHARACTER_SHEET_V1_SPEC.md for the full functional spec this implements.
// Formulas cited: MC_character_sheet_beta_3_3.pdf, MC_players_guide_beta_5_0.pdf

export interface AbilityScores {
	str: number;
	dex: number;
	con: number;
	int: number;
	wis: number;
	cha: number;
}

export interface EquipmentSlots {
	head: string;
	chest: string;
	arms: string;
	legs: string;
	accessories: string;
}

export interface SkillLists {
	personal: string[];
	class: string[];
	ancestry: string[];
}

export interface SpellRef {
	name: string;
	manaCost?: string; // fixed numbers only — spells can state these in-world per Project Instructions
	range?: string;
	description?: string; // full text for Page 2
}

export interface WeaponRef {
	name: string;
	description?: string; // full text for Page 2
}

export interface StorageContainer {
	name: string; // e.g. "Bag of Holding", "Ruck Sack" (Homebrew — player-named)
	items: string[];
}

export interface MCCharacter {
	// Description block (Page 1, top-right)
	name: string;
	level: number;
	ancestry: string;
	className: string;
	affiliation: string;
	personality: string;
	aura: string;

	// Per-character tag (v1.2) — purely organizational/visual, no mechanical effect
	tagLabel: string;
	tagColor: string; // hex color

	// Portrait
	portraitPath: string; // vault-relative path to an image, set by the player

	// XP (v1.2) — manual field, player-tracked; no fixed level-up threshold in the rules
	xpCurrent: number;
	xpMax: number;

	// HP (Page 1, top-left) — both independently editable per spec
	hpCurrent: number;
	hpMax: number;

	// Mana (v1.1) — manual field like AC/EC: capacity is class/level-progression
	// based (Mages_guide_3.7.pdf, Mana & Spellcasting), not a single formula,
	// so both current and max are plain editable values.
	manaCurrent: number;
	manaMax: number;

	// Defenses (Page 1, top-left) — AC/EC/Movement are plain manual fields;
	// DR is floor(AC/3) + drBonus, computed, not stored directly.
	ac: number;
	ec: number;
	movement: number;
	drBonus: number;

	// Conditions/status tracker (v1.2) — freeform, e.g. active buffs/debuffs
	conditions: string[];

	// Stats (Page 1, middle-right) — modifier is always derived, never stored
	abilityScores: AbilityScores;

	// Bottom sections
	equipment: EquipmentSlots;
	weapons: WeaponRef[];
	storage: StorageContainer; // v1.2 — inventory, lives beneath weapons
	skills: SkillLists;
	spells: SpellRef[];
}

export function defaultCharacter(): MCCharacter {
	return {
		name: "New Character",
		level: 1,
		ancestry: "",
		className: "",
		affiliation: "",
		personality: "",
		aura: "",
		tagLabel: "",
		tagColor: "#8e44ad",
		portraitPath: "",
		xpCurrent: 0,
		xpMax: 100,
		hpCurrent: 20,
		hpMax: 20,
		manaCurrent: 10,
		manaMax: 10,
		ac: 30,
		ec: 30,
		movement: 3,
		drBonus: 0,
		conditions: [],
		abilityScores: { str: 5, dex: 5, con: 5, int: 5, wis: 5, cha: 5 },
		equipment: { head: "", chest: "", arms: "", legs: "", accessories: "" },
		weapons: [],
		storage: { name: "", items: [] },
		skills: { personal: [], class: [], ancestry: [] },
		spells: [],
	};
}

/** modifier = round(score / 5) — MC_players_guide_beta_5_0.pdf */
export function abilityModifier(score: number): number {
	return Math.round(score / 5);
}

/** DR = floor(AC / 3) + drBonus — MC_players_guide_beta_5_0.pdf, Armor System */
export function totalDR(ac: number, drBonus: number): number {
	return Math.floor(ac / 3) + drBonus;
}

/**
 * Bar fill relative to the character's own highest stat (confirmed design
 * choice — see CHARACTER_SHEET_V1_SPEC.md, Stat bars). Returns a 0-100 value.
 */
export function relativeStatBarPercent(score: number, allScores: AbilityScores): number {
	const highest = Math.max(...Object.values(allScores));
	if (highest <= 0) return 0;
	return Math.max(0, Math.min(100, (score / highest) * 100));
}
