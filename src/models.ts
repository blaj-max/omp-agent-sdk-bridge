// Model catalog + context-window policy for the /model picker.
//
// The picker is driven by OMP's Anthropic catalog as of OMP's last daily refresh (the
// bundled one if there is none), so new Claude models show up without a bridge or OMP release.
// Every model with both runtimes gets two picker entries. The preferred window
// keeps the catalog id; the alternate gets a "-1m" / "-200k" suffix. Both are
// labelled so the selected context size is explicit. Models with only one
// supported runtime remain a single entry.
//
// Deliberately free of runtime imports so tests can load it without OMP.

export type ContextWindowMode = "auto" | "1m" | "200k";
export type WindowKind = "1m" | "200k";
/** Which windows the picker offers. "both" lists every window a model supports. */
export type WindowExposure = "both" | "1m" | "200k";

export type LongContextSettings = {
	/** Which windows appear in `/model`. The unsuffixed id still follows `contextWindow`. */
	exposeWindows: WindowExposure;
	contextWindow: ContextWindowMode;
	/** Model ids pinned to a 200K default (bare id) — escape hatch for a model Claude Code won't serve at 1M. */
	forceTwoHundredK?: string[];
};

export type ClaudeCodeRuntimeModel = {
	/** Id passed to Claude Code (`--model`); may carry the `[1m]` suffix. */
	cliModelId: string;
	/** Window Claude Code serves for that id. */
	servedWindow: number;
};

export const TWO_HUNDRED_K_CONTEXT = 200_000;
export const ONE_M_CONTEXT = 1_000_000;

// --- Measured Claude Code (Agent SDK, claude.ai login) behavior ---
//
// - `[1m]` is the reliable way to request 1M; bare ids serve 200K.
// - An unentitled `[1m]` id is rejected outright (400/429) on every turn. Every
//   model since Opus 4.7 has had 1M included on every plan, so a new model the
//   catalog lists at 1M defaults to it; `forceTwoHundredK` pins one that doesn't.
// Sources: pi-claude-bridge diag/CONTEXT-SIZE.md (through 2026-10-30) and the
// omp-claude-bridge 0.8 measurements.

/** `[1m]` measured to serve 1M on every plan. */
const MEASURED_ONE_M = new Set([
	"claude-fable-5-2",
	"claude-fable-5",
	"claude-fable-5-1",
	"claude-opus-5-5",
	"claude-opus-5",
	"claude-opus-4-8",
	"claude-sonnet-5-5",
	"claude-sonnet-5",
	"claude-haiku-5-5",
]);

/** Bare id already serves 1M, and no 200K runtime exists. */
const BARE_IS_ONE_M = new Set(["claude-opus-4-7"]);

/**
 * `[1m]` is offered, but entitlement varies by account (some accounts get it, some
 * are rejected with 400/429). These keep 200K as the unsuffixed default; the 1M
 * entry is still in the picker for accounts that have it.
 */
const ENTITLEMENT_VARIES_ONE_M = new Set(["claude-opus-4-6", "claude-sonnet-4-6"]);

/** Is a 1M runtime known or plausible (catalog says 1M) for this model? */
function hasOneMRuntime(id: string, catalogWindow: number | undefined): boolean {
	return MEASURED_ONE_M.has(id) || BARE_IS_ONE_M.has(id) || ENTITLEMENT_VARIES_ONE_M.has(id) || (catalogWindow ?? 0) >= ONE_M_CONTEXT;
}

export function runtimeFor(id: string, kind: WindowKind, catalogWindow?: number): ClaudeCodeRuntimeModel | null {
	if (kind === "200k") {
		return BARE_IS_ONE_M.has(id) ? null : { cliModelId: id, servedWindow: TWO_HUNDRED_K_CONTEXT };
	}
	if (BARE_IS_ONE_M.has(id)) return { cliModelId: id, servedWindow: ONE_M_CONTEXT };
	return hasOneMRuntime(id, catalogWindow) ? { cliModelId: `${id}[1m]`, servedWindow: ONE_M_CONTEXT } : null;
}

/** Window the unsuffixed id should use under the current settings. */
export function defaultWindowFor(id: string, settings: LongContextSettings, catalogWindow?: number): WindowKind {
	const available = (k: WindowKind) => runtimeFor(id, k, catalogWindow) != null;
	let preferred: WindowKind;
	if (settings.forceTwoHundredK?.includes(id)) preferred = "200k";
	else if (settings.contextWindow !== "auto") preferred = settings.contextWindow;
	else if (ENTITLEMENT_VARIES_ONE_M.has(id)) preferred = "200k";
	else preferred = hasOneMRuntime(id, catalogWindow) ? "1m" : "200k"; // new models: trust the catalog
	if (available(preferred)) return preferred;
	return preferred === "1m" ? "200k" : "1m";
}

// --- Effective window ---
//
// Claude Code refuses a request locally (no API call) once the context reaches
// window − min(maxOutputTokens, 20000) − 3000: 977K on 1M, 177K on 200K.
// Registering the served window would let OMP's auto-compaction fire after that
// point, so every long session ended in "Prompt is too long". Register the
// usable window instead; the picker label still names the served one.
export function effectiveWindow(servedWindow: number, maxOutputTokens: number | undefined): number {
	return servedWindow - Math.min(maxOutputTokens ?? 20_000, 20_000) - 3_000;
}

// --- Catalog projection ---

/** OMP ships dated snapshot ids beside bare ids; never show them. */
function isDatedAlias(id: string): boolean {
	return /-20\d{6}$/.test(id);
}

const FAMILY_ORDER = ["fable", "opus", "sonnet", "haiku"];

/** claude-opus-4-7 → { family: "opus", tuple: [4, 7] } */
export function versionRank(id: string): { family: string; tuple: [number, number] } {
	const [, family = "", major, minor] = id.split("-");
	return { family, tuple: [Number(major) || 0, Number(minor) || 0] };
}

function compareModels(a: string, b: string): number {
	const fa = FAMILY_ORDER.indexOf(versionRank(a).family);
	const fb = FAMILY_ORDER.indexOf(versionRank(b).family);
	const ta = fa === -1 ? FAMILY_ORDER.length : fa;
	const tb = fb === -1 ? FAMILY_ORDER.length : fb;
	if (ta !== tb) return ta - tb;
	const [ra, rb] = [versionRank(a).tuple, versionRank(b).tuple];
	if (ra[0] !== rb[0]) return rb[0] - ra[0];
	if (ra[1] !== rb[1]) return rb[1] - ra[1];
	return a.localeCompare(b);
}

/** Models hidden unless the user opts in: not generally served to claude.ai plans. */
export const DEFAULT_EXCLUDED_MODELS = ["mythos"];

export function buildModels<T extends { id: string; [key: string]: any }>(
	catalog: T[],
	exclude: string[] = DEFAULT_EXCLUDED_MODELS,
) {
	return catalog
		.filter((m) => typeof m.id === "string" && m.id.startsWith("claude-") && !isDatedAlias(m.id))
		.filter((m) => !exclude.some((pattern) => pattern && m.id.includes(pattern)))
		.sort((a, b) => compareModels(a.id, b.id))
		.map(({ id, name, reasoning, input, contextWindow, maxTokens, thinking, thinkingLevelMap, cost }) => ({
			id,
			name: name as string,
			reasoning, input, contextWindow: contextWindow as number, maxTokens: maxTokens as number,
			// OMP doesn't apply Anthropic's catalog rules to custom providers. Use
			// its custom-endpoint budget so image six doesn't rewrite the prefix.
			...(input?.includes("image") ? { imageCountBudget: 90 } : {}),
			...(thinking ? { thinking } : {}),
			...(thinkingLevelMap ? { thinkingLevelMap } : {}),
			// OMP's list prices, the same ones every other model's footer and stats use. Your
			// plan doesn't bill per token, so this is the API-equivalent cost of the usage.
			cost: cost ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		}));
}

// --- Picker variants ---

/** Split a registered id into base id + forced window. Base ids never end in these suffixes. */
export function parseVariantId(id: string): { baseId: string; forced?: WindowKind } {
	if (id.endsWith("-1m")) return { baseId: id.slice(0, -3), forced: "1m" };
	if (id.endsWith("-200k")) return { baseId: id.slice(0, -5), forced: "200k" };
	return { baseId: id };
}

/** Catalog name without any window label ("Claude Opus 4.6 (1M)" → "Claude Opus 4.6"). */
function plainName(name: string): string {
	return name.replace(/\s*(?:\((?:1M|200K)\)|\b1M\b)\s*$/i, "").trimEnd();
}

export function buildVariantModels<T extends { id: string; name: string; contextWindow: number; maxTokens: number }>(
	models: T[],
	settings: LongContextSettings,
): T[] {
	const result: T[] = [];
	for (const m of models) {
		const available = (["1m", "200k"] as WindowKind[]).filter((k) => runtimeFor(m.id, k, m.contextWindow) != null);
		const wanted = settings.exposeWindows === "both" ? available : available.filter((k) => k === settings.exposeWindows);
		// A model with none of the exposed windows (e.g. Haiku under "1m") still gets its own.
		const shown = wanted.length ? wanted : available;
		const preferred = defaultWindowFor(m.id, settings, m.contextWindow);
		const defaultKind = shown.includes(preferred) ? preferred : shown[0];
		const kinds: WindowKind[] = [defaultKind, ...shown.filter((k) => k !== defaultKind)];
		const variants = kinds.map((kind) => ({ kind, runtime: runtimeFor(m.id, kind, m.contextWindow)! }));
		// A window label only means something when there is another window to pick.
		const labelled = variants.length > 1;
		for (const { kind, runtime } of variants) {
			result.push({
				...m,
				id: kind === defaultKind ? m.id : `${m.id}-${kind}`,
				name: labelled
					? `${plainName(m.name)} (${runtime.servedWindow >= ONE_M_CONTEXT ? "1M" : "200K"})`
					: plainName(m.name),
				contextWindow: effectiveWindow(runtime.servedWindow, m.maxTokens),
			});
		}
	}
	return result;
}

/** Runtime for a registered (possibly suffixed) picker id. */
export function resolveRuntime(registeredId: string, settings: LongContextSettings, catalogWindow?: number): ClaudeCodeRuntimeModel {
	const { baseId, forced } = parseVariantId(registeredId);
	const kind = forced ?? defaultWindowFor(baseId, settings, catalogWindow);
	const runtime = runtimeFor(baseId, kind, catalogWindow);
	if (!runtime) throw new Error(`claude-bridge: model ${registeredId} has no Claude Code runtime for a ${kind} window`);
	return runtime;
}

export function claudeCodeModelId(model: { id: string }, settings: LongContextSettings, catalogWindow?: number): string {
	return resolveRuntime(model.id, settings, catalogWindow).cliModelId;
}

/** Exact match first, then the newest partial match ("opus" → newest Opus). */
export function resolveModel<T extends { id: string }>(models: T[], input: string): T | undefined {
	const lower = input.toLowerCase();
	const exact = models.find((m) => m.id === lower);
	if (exact) return exact;
	const { baseId, forced } = parseVariantId(lower);
	const base = models.find((m) => m.id === baseId);
	const candidates = base ? [base] : models.filter((m) => parseVariantId(m.id).baseId.includes(baseId));
	if (!candidates.length) return undefined;
	const match = candidates.reduce((best, m) => {
		const [a, b] = [versionRank(m.id).tuple, versionRank(best.id).tuple];
		const newer = a[0] !== b[0] ? a[0] > b[0] : a[1] > b[1];
		return newer ? m : best;
	});
	// Keep the requested window on the returned model: callers resolve its runtime
	// later, and returning the unsuffixed catalog entry would lose that choice.
	return forced ? { ...match, id: `${parseVariantId(match.id).baseId}-${forced}` } : match;
}
