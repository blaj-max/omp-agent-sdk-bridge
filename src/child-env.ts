// Environment for every Claude Code subprocess the bridge spawns (provider,
// one-shot summaries, AskClaude). One builder so a guard is added once.

import type { AccountInfo } from "@anthropic-ai/claude-agent-sdk";
export type PromptCacheTtl = "5m" | "1h" | "default";

/** Seconds a prompt-cache entry lives under `ttl`, as Claude Code requests it. */
export function promptCacheSeconds(ttl: PromptCacheTtl = "5m"): number | undefined {
	return ttl === "5m" ? 300 : ttl === "1h" ? 3600 : undefined;
}

// Guards that always hold. Each is a variable Anthropic documents for Claude Code
// (code.claude.com/docs/en/env-vars); undocumented internal flags are never set, and
// tests/unit-modules.mjs fails if one is added.
// - ENABLE_CLAUDEAI_MCP_SERVERS=false: claude.ai-connected MCP servers stay out; OMP serves its own tools.
// - DISABLE_AUTO_COMPACT=1: OMP owns compaction. CC compacting its own copy would
//   diverge from OMP's history, which every rebuild is made from.
// - CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1: no update checks or telemetry from the
//   child. Set here, never on OMP's own process.env, so it can't leak into OMP's bash.
// - CLAUDE_CODE_RESUME_INTERRUPTED_TURN_MAX_AGE_MS=1: a resumed session ending at a tool
//   result reads to CC as an interrupted turn, and CC may insert "Continue from where you
//   left off." ahead of OMP's prompt. OMP supplies every prompt.
const CC_CHILD_ENV = {
	ENABLE_CLAUDEAI_MCP_SERVERS: "false",
	DISABLE_AUTO_COMPACT: "1",
	CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
	CLAUDE_CODE_RESUME_INTERRUPTED_TURN_MAX_AGE_MS: "1",
} as const;

// Set by Claude Code on its own children. When OMP itself was started inside a
// Claude Code session, these values describe that parent session, not this bridge.
// Remove them for an actual nested session; the bridge assigns its own entrypoint
// below for every Claude Code child.
const PARENT_SESSION_VARS = [
	"CLAUDECODE", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_SESSION_ATTENDED",
	"CLAUDE_PID", "CLAUDE_EFFORT", "TRACEPARENT", "CLAUDE_CODE_INVOKED_SKILLS", "CLAUDE_ENV_FILE",
	"CLAUDE_AGENT_SDK_VERSION", "CLAUDE_CODE_EXECPATH",
	"CLAUDE_CODE_SSE_PORT", "CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN",
];

// Identify the actual host application in Claude Code transcripts and request
// metadata. Do not use "cli" or another application's name. Anthropic has not
// documented this variable as a public integration setting; see the README note.
const BRIDGE_ENTRYPOINT = "omp-agent-sdk-bridge";

// Variables that send Claude Code somewhere other than the user's claude.ai login.
// Default ("inherit") leaves them alone: Anthropic's terms for products that run
// Claude Code forbid removing or restricting any of its built-in auth methods, so the
// bridge only *reports* them (authRouteNotice). "subscription" removes them, as the
// user's own explicit choice.
const ROUTE_VARS = [
	"ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL",
	"CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY",
	"CLAUDE_CODE_USE_ANTHROPIC_AWS", "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD", "CLAUDE_CODE_USE_MANTLE",
	"CLAUDE_CODE_SIMPLE",
];

function envName(name: string): string {
	return process.platform === "win32" ? name.toUpperCase() : name;
}

function conflictingRoute(name: string, value: string | undefined): boolean {
	if (!value || !ROUTE_VARS.includes(name)) return false;
	if (name === "ANTHROPIC_BASE_URL") {
		try { return new URL(value).origin !== "https://api.anthropic.com"; } catch { return true; }
	}
	return name.startsWith("CLAUDE_CODE_USE_") ? /^(1|true|yes|on)$/i.test(value) : true;
}

/** A native Claude login can omit apiKeySource during SDK initialization. */
export function isSubscriptionAccount(info: AccountInfo): info is AccountInfo & { subscriptionType: string } {
	return info.apiProvider === "firstParty" && Boolean(info.subscriptionType) &&
		(info.apiKeySource === undefined || info.apiKeySource === "none") &&
		(info.tokenSource === undefined || info.tokenSource === "claude.ai");
}

/** Only use SDK metadata; never read a saved login, invoke a key helper, or report values. */
export function checkSubscriptionRoute(env: NodeJS.ProcessEnv, info: AccountInfo): void {
	const conflict = Object.keys(env).find((name) => {
		const normalized = envName(name);
		return normalized === "ANTHROPIC_API_KEY" ? Boolean(env[name]) : conflictingRoute(normalized, env[name]);
	});
	if (conflict || !isSubscriptionAccount(info)) {
		const reason = conflict
			? `${envName(conflict)} is set and can override the saved Claude login`
			: "the Agent SDK did not confirm a first-party Claude subscription login";
		throw new Error(`claude-bridge: this provider only uses your Claude subscription; ${reason}. No prompt was sent. Check ` + "`claude /status`" + ` and remove conflicting API/gateway settings from the environment.`);
	}
}

export interface ChildEnvOptions {
	/** Value for CLAUDE_AGENT_SDK_CLIENT_APP, e.g. "omp-agent-sdk-bridge/0.9.0". */
	clientApp?: string;
	/** Prompt-cache lifetime; "default" leaves Claude Code's own choice. Default "5m". */
	promptCacheTtl?: PromptCacheTtl;
}

/**
 * Explain environment variables that can override the saved Claude subscription login.
 * The request gate in startQuery() enforces this; this message only makes the cause visible.
 */
export function authRouteNotice(env: NodeJS.ProcessEnv = process.env): string | undefined {
	const found: string[] = [];
	for (const [key, value] of Object.entries(env)) {
		const name = envName(key);
		if (name === "ANTHROPIC_API_KEY" ? Boolean(value) : conflictingRoute(name, value)) found.push(name);
	}
	if (!found.length) return undefined;
	return `claude-bridge: ${found.join(", ")} can override your saved Claude subscription login. This provider will refuse to send prompts until the conflicting environment settings are removed.`;
}

function findEnvKey(env: NodeJS.ProcessEnv, name: string): string | undefined {
	if (process.platform !== "win32") return Object.hasOwn(env, name) ? name : undefined;
	const upper = name.toUpperCase();
	let found: string | undefined;
	for (const key in env) {
		if (key.toUpperCase() === upper && (found === undefined || key < found)) found = key;
	}
	return found;
}

function getEnvValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
	if (process.platform !== "win32") return env[name];
	const upper = name.toUpperCase();
	let bestKey: string | undefined;
	for (const key in env) {
		if (key.toUpperCase() !== upper || env[key] === undefined) continue;
		if (bestKey === undefined || key < bestKey) bestKey = key;
	}
	return bestKey === undefined ? undefined : env[bestKey];
}

function deleteEnvKey(env: NodeJS.ProcessEnv, name: string): void {
	if (process.platform !== "win32") {
		delete env[name];
		return;
	}
	const upper = name.toUpperCase();
	for (const key in env) {
		if (key.toUpperCase() === upper) delete env[key];
	}
}

function setEnvKey(env: NodeJS.ProcessEnv, name: string, value: string): void {
	deleteEnvKey(env, name);
	env[name] = value;
}

export function ccChildEnv(opts: ChildEnvOptions = {}, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = { ...parent };
	if (getEnvValue(env, "CLAUDECODE")) for (const name of PARENT_SESSION_VARS) deleteEnvKey(env, name);
	// Replace any inherited parent marker (including sdk-ts/sdk-cli) with this
	// bridge's own identity for every provider, summary, AskClaude and cache request.
	setEnvKey(env, "CLAUDE_CODE_ENTRYPOINT", BRIDGE_ENTRYPOINT);
	// Identify the actual host in the Agent SDK's documented User-Agent field.
	if (opts.clientApp) setEnvKey(env, "CLAUDE_AGENT_SDK_CLIENT_APP", opts.clientApp);
	// Five-minute cache entries are cheaper to write on a subscription than one-hour
	// entries. The SDK's documented variables cover both the main and subagent buckets.
	const ttl = opts.promptCacheTtl ?? "5m";
	if (ttl !== "default") {
		setEnvKey(env, "CLAUDE_CODE_PROMPT_CACHE_TTL", ttl);
		setEnvKey(env, "CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL", ttl);
	}
	// Nonessential traffic disables the feature-flag fetch that enables streamed tool
	// input. Restore that documented feature unless the user explicitly disabled it.
	if (getEnvValue(env, "CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING") === undefined) {
		setEnvKey(env, "CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING", "1");
	}
	for (const [name, value] of Object.entries(CC_CHILD_ENV)) setEnvKey(env, name, value);
	return env;
}
