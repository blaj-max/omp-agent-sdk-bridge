import test from "node:test";
import assert from "node:assert/strict";

import {
	buildModels, buildVariantModels, claudeCodeModelId, effectiveWindow, parseVariantId, resolveModel,
} from "../src/models.ts";

// Shaped like OMP 18's Anthropic catalog entries (see getModels("anthropic")).
const CATALOG = [
	{ id: "claude-haiku-4-5", name: "Claude Haiku 4.5", contextWindow: 200_000, maxTokens: 64_000, thinking: { mode: "budget" } },
	{ id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5", contextWindow: 200_000, maxTokens: 64_000 },
	{ id: "claude-opus-4-6", name: "Claude Opus 4.6", contextWindow: 1_000_000, maxTokens: 128_000 },
	{ id: "claude-opus-4-7", name: "Claude Opus 4.7", contextWindow: 1_000_000, maxTokens: 128_000 },
	{ id: "claude-opus-5-5", name: "Claude Opus 5.5", contextWindow: 1_000_000, maxTokens: 128_000 },
	{ id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", contextWindow: 1_000_000, maxTokens: 128_000 },
	{ id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", contextWindow: 1_000_000, maxTokens: 128_000 },
	{ id: "claude-fable-5-1", name: "Claude Fable 5.1", contextWindow: 1_000_000, maxTokens: 128_000 },
	{ id: "claude-mythos-5", name: "Claude Mythos 5", contextWindow: 1_000_000, maxTokens: 128_000 },
	{ id: "claude-future-9", name: "Claude Future 9", contextWindow: 1_000_000, maxTokens: 128_000 },
];

const ONE_M = 1_000_000 - 23_000;
const TWO_K = 200_000 - 23_000;
const settings = (contextWindow = "auto", extra = {}) => ({ exposeWindows: "both", contextWindow, ...extra });
const MODELS = buildModels(CATALOG);
const byId = (s) => Object.fromEntries(buildVariantModels(MODELS, s).map((m) => [m.id, m]));

test("catalog projection: newest first, flagship families first, no dated aliases, mythos hidden by default", () => {
	assert.deepEqual(MODELS.map((m) => m.id), [
		"claude-fable-5-1",
		"claude-opus-5-5", "claude-opus-4-7", "claude-opus-4-6",
		"claude-sonnet-5-5", "claude-sonnet-4-6",
		"claude-haiku-4-5",
		"claude-future-9",
	]);
	assert.ok(buildModels(CATALOG, []).some((m) => m.id === "claude-mythos-5"), "empty exclude list shows mythos");
	assert.ok(MODELS.every((m) => m.cost.input === 0), "subscription models carry no per-token price");
});

test("effective window leaves Claude Code's blocking margin (977K on 1M, 177K on 200K)", () => {
	assert.equal(effectiveWindow(1_000_000, 128_000), 977_000);
	assert.equal(effectiveWindow(200_000, 64_000), 177_000);
	assert.equal(effectiveWindow(200_000, 8_000), 189_000);
});

test("auto: models with both runtimes expose labelled 1M and 200K entries", () => {
	const m = byId(settings());
	for (const [id, name] of [
		["claude-opus-5-5", "Claude Opus 5.5"],
		["claude-fable-5-1", "Claude Fable 5.1"],
		["claude-sonnet-5-5", "Claude Sonnet 5.5"],
		["claude-future-9", "Claude Future 9"],
	]) {
		assert.equal(m[id].contextWindow, ONE_M, `${id} keeps 1M as the automatic default`);
		assert.equal(m[id].name, `${name} (1M)`);
		assert.equal(m[`${id}-200k`].contextWindow, TWO_K);
		assert.equal(m[`${id}-200k`].name, `${name} (200K)`);
		assert.equal(claudeCodeModelId({ id: `${id}-200k` }, settings()), id);
	}
});

test("auto: opus-4-7's bare id is 1M and it has no 200K runtime", () => {
	const m = byId(settings());
	assert.equal(m["claude-opus-4-7"].contextWindow, ONE_M);
	assert.ok(!m["claude-opus-4-7-200k"]);
	assert.equal(claudeCodeModelId({ id: "claude-opus-4-7" }, settings()), "claude-opus-4-7");
});

test("auto: Opus 4.6 and Sonnet 4.6 default to 200K for every account; 1M stays pickable", () => {
	assert.equal(byId(settings())["claude-opus-4-6"].contextWindow, TWO_K);
	assert.equal(byId(settings())["claude-sonnet-4-6"].contextWindow, TWO_K);
	// The other window is always pickable.
	assert.equal(byId(settings())["claude-opus-4-6-1m"].contextWindow, ONE_M);
	// Only a real pair is labelled with its window.
	assert.equal(byId(settings())["claude-opus-4-6"].name, "Claude Opus 4.6 (200K)");
	assert.equal(byId(settings())["claude-opus-4-6-1m"].name, "Claude Opus 4.6 (1M)");
	assert.equal(byId(settings())["claude-haiku-4-5"].name, "Claude Haiku 4.5", "a 200K-only model is unlabelled too");
});

test("a new model the catalog lists at 1M gets both variants; 1M remains the automatic default", () => {
	const m = byId(settings());
	assert.equal(m["claude-future-9"].contextWindow, ONE_M);
	assert.equal(m["claude-future-9"].name, "Claude Future 9 (1M)");
	assert.equal(m["claude-future-9-200k"].contextWindow, TWO_K);
	assert.equal(claudeCodeModelId({ id: "claude-future-9" }, settings(), 1_000_000), "claude-future-9[1m]");
	assert.equal(claudeCodeModelId({ id: "claude-future-9-200k" }, settings(), 1_000_000), "claude-future-9");
	// Escape hatch changes the default, not availability of the other picker entry.
	const pinned = settings("auto", { forceTwoHundredK: ["claude-future-9"] });
	assert.equal(byId(pinned)["claude-future-9"].contextWindow, TWO_K);
	assert.equal(byId(pinned)["claude-future-9-1m"].contextWindow, ONE_M);
	assert.equal(claudeCodeModelId({ id: "claude-future-9" }, pinned, 1_000_000), "claude-future-9");
});

test("a 200K-only model has no 1M variant", () => {
	const m = byId(settings());
	assert.equal(m["claude-haiku-4-5"].contextWindow, TWO_K);
	assert.ok(!m["claude-haiku-4-5-1m"]);
});

test("contextWindow 200k changes the default but keeps both variants selectable", () => {
	const m = byId(settings("200k"));
	assert.equal(m["claude-opus-5-5"].contextWindow, TWO_K);
	assert.equal(m["claude-opus-5-5"].name, "Claude Opus 5.5 (200K)");
	assert.equal(m["claude-opus-5-5-1m"].contextWindow, ONE_M);
	assert.equal(claudeCodeModelId({ id: "claude-opus-5-5" }, settings("200k")), "claude-opus-5-5");
	assert.equal(m["claude-opus-4-6"].contextWindow, TWO_K);
	assert.equal(m["claude-opus-4-6-1m"].contextWindow, ONE_M);
	// opus-4-7 has no 200K runtime: its only window stays unsuffixed.
	assert.equal(m["claude-opus-4-7"].contextWindow, ONE_M);
});

test("forceTwoHundredK changes the default while preserving both variants", () => {
	const s = settings("auto", { forceTwoHundredK: ["claude-sonnet-5-5"] });
	const m = byId(s);
	assert.equal(m["claude-sonnet-5-5"].contextWindow, TWO_K);
	assert.equal(m["claude-sonnet-5-5-1m"].contextWindow, ONE_M);
	assert.equal(claudeCodeModelId({ id: "claude-sonnet-5-5" }, s), "claude-sonnet-5-5");
	assert.equal(m["claude-opus-5-5"].contextWindow, ONE_M);
	assert.equal(m["claude-opus-5-5-200k"].contextWindow, TWO_K);
});

test("exposeWindows 1m lists only 1M entries; the unsuffixed id is 1M, 200K-only models keep theirs", () => {
	const s = settings("auto", { exposeWindows: "1m" });
	const m = byId(s);
	assert.equal(m["claude-opus-5-5"].contextWindow, ONE_M);
	assert.equal(m["claude-opus-5-5"].name, "Claude Opus 5.5", "a single entry is unlabelled");
	assert.ok(!m["claude-opus-5-5-200k"]);
	assert.equal(m["claude-opus-4-6"].contextWindow, ONE_M, "entitlement-varying model is 1M when only 1M is exposed");
	assert.ok(!m["claude-opus-4-6-200k"]);
	assert.equal(m["claude-haiku-4-5"].contextWindow, TWO_K, "a model without 1M still appears");
	assert.equal(m["claude-haiku-4-5"].name, "Claude Haiku 4.5");
});

test("exposeWindows 200k lists only 200K entries, even for models that default to 1M", () => {
	const m = byId(settings("auto", { exposeWindows: "200k" }));
	assert.equal(m["claude-opus-5-5"].contextWindow, TWO_K);
	assert.ok(!m["claude-opus-5-5-1m"]);
	assert.equal(m["claude-opus-4-7"].contextWindow, ONE_M, "opus-4-7 has only a 1M runtime, so it stays");
});

test("suffixed variant ids still resolve when their window is not exposed", () => {
	const s = settings("auto", { exposeWindows: "1m" });
	assert.equal(claudeCodeModelId({ id: "claude-opus-5-5-200k" }, s), "claude-opus-5-5");
});

test("suffixed variant ids map to the matching runtime", () => {
	assert.equal(claudeCodeModelId({ id: "claude-opus-5-5" }, settings()), "claude-opus-5-5[1m]");
	assert.equal(claudeCodeModelId({ id: "claude-opus-5-5-200k" }, settings()), "claude-opus-5-5");
	assert.equal(claudeCodeModelId({ id: "claude-opus-5-5-1m" }, settings()), "claude-opus-5-5[1m]");
	assert.equal(claudeCodeModelId({ id: "claude-opus-4-6-1m" }, settings()), "claude-opus-4-6[1m]");
	assert.equal(claudeCodeModelId({ id: "claude-opus-4-6" }, settings()), "claude-opus-4-6");
	assert.throws(() => claudeCodeModelId({ id: "claude-opus-4-7-200k" }, settings()), /no Claude Code runtime/);
});

test("parseVariantId splits suffixes; base ids pass through", () => {
	assert.deepEqual(parseVariantId("claude-opus-5-5-200k"), { baseId: "claude-opus-5-5", forced: "200k" });
	assert.deepEqual(parseVariantId("claude-fable-5-1-1m"), { baseId: "claude-fable-5-1", forced: "1m" });
	assert.deepEqual(parseVariantId("claude-fable-5-1"), { baseId: "claude-fable-5-1" });
});

test("resolveModel: family shortcut picks the newest; exact id wins", () => {
	assert.equal(resolveModel(MODELS, "opus").id, "claude-opus-5-5");
	assert.equal(resolveModel(MODELS, "sonnet").id, "claude-sonnet-5-5");
	assert.equal(resolveModel(MODELS, "claude-opus-4-6").id, "claude-opus-4-6");
	assert.equal(resolveModel(MODELS, "nope"), undefined);
});

test("resolveModel preserves an explicit window through the runtime call used by AskClaude", () => {
	for (const [input, expectedId, expectedRuntime] of [
		["claude-opus-4-6-1m", "claude-opus-4-6-1m", "claude-opus-4-6[1m]"],
		["CLAUDE-OPUS-4-6-1M", "claude-opus-4-6-1m", "claude-opus-4-6[1m]"],
		["claude-opus-5-5-200k", "claude-opus-5-5-200k", "claude-opus-5-5"],
		["opus-200k", "claude-opus-5-5-200k", "claude-opus-5-5"],
		["sonnet-1m", "claude-sonnet-5-5-1m", "claude-sonnet-5-5[1m]"],
	]) {
		const model = resolveModel(MODELS, input);
		assert.equal(model.id, expectedId);
		assert.equal(claudeCodeModelId(model, settings()), expectedRuntime);
	}
	assert.equal(resolveModel(MODELS, "not-a-model-1m"), undefined);
	assert.ok(MODELS.every((m) => !m.id.endsWith("-200k") && !m.id.endsWith("-1m")), "catalog is not mutated");
});

test("resolveModel also accepts already-registered picker variants", () => {
	const variants = buildVariantModels(MODELS, settings());
	const model = resolveModel(variants, "claude-opus-4-6-1m");
	assert.equal(model, variants.find((m) => m.id === "claude-opus-4-6-1m"));
	assert.equal(claudeCodeModelId(model, settings()), "claude-opus-4-6[1m]");
});
