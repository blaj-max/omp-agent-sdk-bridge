// User-facing extension config, loaded at registration and when AskClaude runs.
//
//   global:  <agentDir>/claude-bridge.json      (~/.omp/agent/claude-bridge.json)
//   project: <cwd>/.omp/claude-bridge.json      (askClaude settings only)
//
// `provider` is read from the global file only. It controls the local Claude executable,
// context defaults and Claude Code hooks, so a cloned repository cannot change it.
// Subscription auth is mandatory and is not configurable. Missing or unparseable files
// are ignored (error on console.error) so the extension always starts.

import type { PromptCacheTtl } from "./child-env.js";
import { getPluginSettings } from "@oh-my-pi/pi-coding-agent/extensibility/plugins";
import { homedir } from "node:os";
import type { AskClaudeMode } from "./askclaude-tools.js";
import type { ContextWindowMode, WindowExposure } from "./models.js";
import { CONFIG_DIR_NAME, getAgentDir } from "@oh-my-pi/pi-utils";
import { existsSync, readFileSync } from "fs";
import { join } from "path";

export interface ForwardSettings {
	/** OMP personality block (PERSONALITY.md or preset). */
	personality?: boolean;
	/** Skills, always-apply rules and domain rules. */
	skills?: boolean;
	/** <project-context>: workstation, AGENTS.md / context files, workspace tree. */
	projectContext?: boolean;
	/** APPEND_SYSTEM.md / --append-system-prompt text. */
	appendText?: boolean;
}

export interface Config {
	askClaude?: {
		enabled?: boolean;
		name?: string;
		label?: string;
		description?: string;
		defaultMode?: AskClaudeMode;
		defaultModel?: string;
		defaultIsolated?: boolean;
		allowFullMode?: boolean;
		/** What of OMP's prompt reaches a delegated Claude. Personality is off by default; skills are never forwarded. */
		forward?: ForwardSettings;
	};
	provider?: {
		/** Keep going when a request is billed to Extra Usage. Default false: the turn stops. */
		allowExtraUsage?: boolean;
		/** Which windows `/model` lists: "both" (default), "1m" or "200k". */
		exposeWindows?: WindowExposure;
		/** Which window the unsuffixed model id uses ("auto" = 1M for models that include it, 200K for Opus 4.6 / Sonnet 4.6). */
		contextWindow?: ContextWindowMode;
		/** Model ids whose default window is pinned to 200K. */
		forceTwoHundredK?: string[];
		/** Substrings of model ids to hide from the picker. Default ["mythos"]. */
		excludeModels?: string[];
		/** What of OMP's prompt reaches Claude on the provider path. All on by default. */
		forward?: ForwardSettings;
		/** How OMP's personality reaches Claude: "outputStyle" (default) replaces Claude Code's terminal-tone section; "append" adds it after the preset. */
		personaAs?: "outputStyle" | "append";
		/** Run hooks from ~/.claude/settings.json on bridge turns. Default false: OMP owns hooks. */
		claudeHooks?: boolean;
		/** Apply Claude Code's configured output style. Default false: OMP owns persona. */
		claudeOutputStyle?: boolean;
		/** Let Claude Code write its auto-memory. Default false: OMP owns memory. */
		autoMemoryEnabled?: boolean;
		/** Block MCP servers from ~/.claude.json / .mcp.json. Default true. */
		strictMcpConfig?: boolean;
		/**
		 * Prompt-cache lifetime Claude Code requests: "5m" (default), "1h", or "default" to
		 * leave Claude Code's own choice (1h on a subscription within plan usage). 1h cache
		 * writes cost 2x input against 1.25x for 5m; reads cost the same.
		 */
		promptCacheTtl?: PromptCacheTtl;
		/** Use the Claude-plan break-even rule, or keep OMP's own dollar threshold. */
		cacheWarming?: "subscription" | "omp";
		/** Path to the claude binary when the SDK's bundled one can't run. */
		pathToClaudeCodeExecutable?: string;
	};
}

const CACHE_TTLS = new Set(["5m", "1h", "default"]);
const WINDOW_MODES = new Set(["auto", "1m", "200k"]);
const ASK_MODES = new Set(["read", "none", "full"]);
const FORWARD_KEYS = ["personality", "skills", "projectContext", "appendText"] as const;

function isSection(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function tryParseJson(path: string): Partial<Config> {
	if (!existsSync(path)) return {};
	try {
		const parsed = JSON.parse(readFileSync(path, "utf-8"));
		if (isSection(parsed)) return parsed;
		console.error(`claude-bridge: invalid config in ${path}: expected an object, using defaults`);
		return {};
	} catch {
		console.error(`claude-bridge: could not read or parse config in ${path}, using defaults`);
		return {};
	}
}

export function globalConfigPath(): string {
	return join(getAgentDir(), "claude-bridge.json");
}

/** Validate config before its values reach registration, billing or forwarding. */
export function validateConfig(config: Config, warn: (msg: string) => void = console.error): Config {
	const p = config.provider === undefined || isSection(config.provider) ? config.provider ?? {} : {};
	const a = config.askClaude === undefined || isSection(config.askClaude) ? config.askClaude ?? {} : {};
	if (config.provider !== undefined && p !== config.provider) warn("claude-bridge: invalid provider: expected an object, using defaults");
	if (config.askClaude !== undefined && a !== config.askClaude) warn("claude-bridge: invalid askClaude: expected an object, using defaults");
	if (p && typeof p === "object" && "billing" in p) {
		warn("claude-bridge: provider.billing is no longer supported; this bridge now requires a Claude subscription login");
		delete (p as Record<string, unknown>).billing;
	}
	for (const key of ["plan", "longContextExtraUsage"] as const) {
		if (p && typeof p === "object" && key in p) {
			warn(`claude-bridge: provider.${key} is no longer used; use provider.exposeWindows or the /model picker`);
			delete (p as Record<string, unknown>)[key];
		}
	}
	for (const key of ["excludeModels", "forceTwoHundredK"] as const) {
		const value = p[key];
		if (value !== undefined && !(Array.isArray(value) && value.every((item) => typeof item === "string"))) {
			warn(`claude-bridge: invalid provider.${key}: expected an array of strings, using default`);
			delete p[key];
		}
	}
	if (p.pathToClaudeCodeExecutable !== undefined && typeof p.pathToClaudeCodeExecutable !== "string") {
		warn("claude-bridge: invalid provider.pathToClaudeCodeExecutable: expected a string, using bundled executable");
		delete p.pathToClaudeCodeExecutable;
	}
	for (const [section, settings] of [["provider", p], ["askClaude", a]] as const) {
		if (settings.forward === undefined) continue;
		if (!isSection(settings.forward)) {
			warn(`claude-bridge: invalid ${section}.forward: expected an object, using defaults`);
			delete settings.forward;
		} else {
			for (const key of FORWARD_KEYS) {
				if (settings.forward[key] !== undefined && typeof settings.forward[key] !== "boolean") {
					warn(`claude-bridge: invalid ${section}.forward.${key}: expected a boolean, using default`);
					delete settings.forward[key];
				}
			}
		}
	}
	for (const key of ["allowExtraUsage", "claudeHooks", "autoMemoryEnabled", "claudeOutputStyle", "strictMcpConfig"] as const) {
		if (p[key] !== undefined && typeof p[key] !== "boolean") {
			const fallback = key === "strictMcpConfig";
			warn(`claude-bridge: invalid provider.${key}: expected a boolean, using ${fallback}`);
			p[key] = fallback;
		}
	}
	if (p.contextWindow !== undefined && !WINDOW_MODES.has(p.contextWindow)) {
		warn('claude-bridge: invalid provider.contextWindow, using "auto"');
		delete p.contextWindow;
	}
	if (p.personaAs !== undefined && p.personaAs !== "outputStyle" && p.personaAs !== "append") {
		warn('claude-bridge: invalid provider.personaAs, using "outputStyle"');
		delete p.personaAs;
	}
	if (p.promptCacheTtl !== undefined && !CACHE_TTLS.has(p.promptCacheTtl)) {
		warn('claude-bridge: invalid provider.promptCacheTtl, using "5m"');
		delete p.promptCacheTtl;
	}
	if (p.cacheWarming !== undefined && p.cacheWarming !== "subscription" && p.cacheWarming !== "omp") {
		warn('claude-bridge: invalid provider.cacheWarming, using "subscription"');
		delete p.cacheWarming;
	}
	if (p.exposeWindows !== undefined && p.exposeWindows !== "both" && p.exposeWindows !== "1m" && p.exposeWindows !== "200k") {
		warn('claude-bridge: invalid provider.exposeWindows, using "both"');
		delete p.exposeWindows;
	}
	for (const key of ["name", "label", "description", "defaultModel"] as const) {
		if (a[key] !== undefined && typeof a[key] !== "string") {
			warn(`claude-bridge: invalid askClaude.${key}: expected a string, using default`);
			delete a[key];
		}
	}
	if (a.enabled !== undefined && typeof a.enabled !== "boolean") {
		warn("claude-bridge: invalid askClaude.enabled: expected a boolean, disabling delegation");
		a.enabled = false;
	}
	if (a.defaultIsolated !== undefined && typeof a.defaultIsolated !== "boolean") {
		warn("claude-bridge: invalid askClaude.defaultIsolated: expected a boolean, using isolated delegation");
		a.defaultIsolated = true;
	}
	if (a.allowFullMode !== undefined && typeof a.allowFullMode !== "boolean") {
		warn("claude-bridge: invalid askClaude.allowFullMode: expected a boolean, disabling full mode");
		a.allowFullMode = false;
	}
	if (a.defaultMode !== undefined && !ASK_MODES.has(a.defaultMode)) {
		warn('claude-bridge: invalid askClaude.defaultMode, using "read"');
		delete a.defaultMode;
	}
	if (a.defaultMode === "full" && a.allowFullMode === false) {
		warn(`claude-bridge: askClaude.defaultMode "full" is disabled by allowFullMode, using "read"`);
		a.defaultMode = "read";
	}
	return { askClaude: a, provider: p };
}

const PLUGIN_SETTINGS_NAME = "omp-agent-sdk-bridge";
const UI_PROVIDER_KEYS = ["allowExtraUsage", "promptCacheTtl", "exposeWindows", "contextWindow"] as const;

/**
 * OMP's native Settings → Plugins editor stores these common provider controls in
 * the plugin lockfile. The JSON file remains available for advanced options and
 * backwards compatibility, but the native UI wins when a value has been set there.
 */
export async function loadConfig(
	cwd: string | undefined,
	globalPath: string = globalConfigPath(),
	pluginSettings?: Record<string, unknown>,
): Promise<Config> {
	const global = tryParseJson(globalPath);
	const project = cwd === undefined ? {} : tryParseJson(join(cwd, CONFIG_DIR_NAME, "claude-bridge.json"));
	if (cwd !== undefined && project.provider) {
		console.error(`claude-bridge: ignoring "provider" in ${join(cwd, CONFIG_DIR_NAME, "claude-bridge.json")}; provider settings are global-only`);
	}
	const storedSettings = pluginSettings ?? await getPluginSettings(PLUGIN_SETTINGS_NAME, homedir()).catch((error) => {
		console.error(`claude-bridge: could not read OMP plugin settings; using defaults (${String(error)})`);
		return {};
	});
	const uiProvider: Record<string, unknown> = {};
	for (const key of UI_PROVIDER_KEYS) {
		if (Object.hasOwn(storedSettings, key)) uiProvider[key] = storedSettings[key];
	}
	const validatedGlobal = validateConfig({
		...global,
		provider: { ...global.provider, ...uiProvider },
	});
	const validatedProject = validateConfig({ askClaude: project.askClaude });
	return validateConfig({
		askClaude: narrowOnly(validatedGlobal.askClaude, validatedProject.askClaude),
		provider: validatedGlobal.provider,
	});
}

const MODE_ACCESS: Record<AskClaudeMode, number> = { none: 0, read: 1, full: 2 };

/** Project settings may customize presentation or restrict access, never widen it. */
function narrowOnly(global: Config["askClaude"], project: Config["askClaude"]): Config["askClaude"] {
	const { enabled, defaultMode, allowFullMode, defaultIsolated, forward, ...rest } = project ?? {};
	const merged = { ...global, ...rest };
	if (enabled === false) merged.enabled = false;
	if (defaultIsolated === true) merged.defaultIsolated = true;
	if (allowFullMode === false) merged.allowFullMode = false;
	if (defaultMode !== undefined && MODE_ACCESS[defaultMode] < MODE_ACCESS[global?.defaultMode ?? "read"]) {
		merged.defaultMode = defaultMode;
	}
	if (global?.forward || forward) {
		merged.forward = { ...global?.forward };
		for (const key of FORWARD_KEYS) {
			// Forwarding is default-on except personality (and skills, which AskClaude never forwards); a project can only turn it off.
			if (forward?.[key] === false) merged.forward[key] = false;
		}
	}
	return merged;
}
