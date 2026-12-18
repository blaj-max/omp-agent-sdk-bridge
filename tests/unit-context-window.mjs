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
const settings = (exposeWindows = "both") => ({ exposeWindows });
const MODELS = buildModels(CATALOG);
const byId = (s) => Object.fromEntries(buildVariantModels(MODELS, s).map((m) => [m.id, m]));
const ids = (s) => buildVariantModels(MODELS, s).map((m) => m.id);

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

test("auto: opus-4-7's bare id is 1M and it has no 200K runtime", () => {
	const m = byId(settings());
	assert.equal(m["claude-opus-4-7"].contextWindow, ONE_M);
	assert.ok(!m["claude-opus-4-7-200k"]);
	assert.equal(claudeCodeModelId({ id: "claude-opus-4-7" }, settings()), "claude-opus-4-7");
});

test("both: every model with two windows lists two suffixed, labelled entries and no plain id", () => {
	const m = byId(settings("both"));
	for (const [id, name] of [
		["claude-opus-5-5", "Claude Opus 5.5"],
		["claude-opus-4-6", "Claude Opus 4.6"],
		["claude-sonnet-4-6", "Claude Sonnet 4.6"],
		["claude-sonnet-5-5", "Claude Sonnet 5.5"],
		["claude-fable-5-1", "Claude Fable 5.1"],
		["claude-future-9", "Claude Future 9"],
	]) {
		assert.ok(!m[id], `${id} must not appear as a plain id`);
		assert.equal(m[`${id}-1m`].name, `${name} (1M)`);
		assert.equal(m[`${id}-1m`].contextWindow, ONE_M);
		assert.equal(m[`${id}-200k`].name, `${name} (200K)`);
		assert.equal(m[`${id}-200k`].contextWindow, TWO_K);
	}
});

test("both: a model with only one window keeps its plain id and no label", () => {
	const m = byId(settings("both"));
	assert.equal(m["claude-opus-4-7"].name, "Claude Opus 4.7");
	assert.equal(m["claude-opus-4-7"].contextWindow, ONE_M);
	assert.equal(m["claude-haiku-4-5"].name, "Claude Haiku 4.5");
	assert.equal(m["claude-haiku-4-5"].contextWindow, TWO_K);
	assert.ok(!ids(settings("both")).some((id) => id.startsWith("claude-haiku-4-5-1m") || id === "claude-opus-4-7-200k"));
});

test("both: a plain id for a two-window model is refused with the suffixed choices", () => {
	assert.throws(() => claudeCodeModelId({ id: "claude-opus-5-5" }, settings("both")), /use claude-opus-5-5-1m or claude-opus-5-5-200k/);
	assert.equal(claudeCodeModelId({ id: "claude-opus-4-7" }, settings("both")), "claude-opus-4-7");
});

test("1m: only the 1M window is listed, as the plain id; 200K-only models keep their own", () => {
	const s = settings("1m");
	const m = byId(s);
	assert.deepEqual(ids(s).filter((id) => id.startsWith("claude-opus-5-5")), ["claude-opus-5-5"]);
	assert.equal(m["claude-opus-5-5"].name, "Claude Opus 5.5", "a single entry is unlabelled");
	assert.equal(m["claude-opus-5-5"].contextWindow, ONE_M);
	assert.equal(m["claude-opus-4-6"].contextWindow, ONE_M);
	assert.equal(m["claude-haiku-4-5"].contextWindow, TWO_K, "a model without 1M still appears");
	assert.equal(claudeCodeModelId({ id: "claude-opus-5-5" }, s), "claude-opus-5-5[1m]");
	assert.ok(ids(s).every((id) => !id.endsWith("-200k")), "no 200K entries");
});

test("200k: only the 200K window is listed, as the plain id; 1M-only models keep theirs", () => {
	const s = settings("200k");
	const m = byId(s);
	assert.equal(m["claude-opus-5-5"].contextWindow, TWO_K);
	assert.equal(m["claude-opus-5-5"].name, "Claude Opus 5.5");
	assert.equal(claudeCodeModelId({ id: "claude-opus-5-5" }, s), "claude-opus-5-5");
	assert.equal(m["claude-opus-4-7"].contextWindow, ONE_M, "opus-4-7 only has 1M");
	assert.ok(ids(s).every((id) => !id.endsWith("-1m")), "no 1M entries");
});

test("suffixed ids resolve to their window whatever the exposure is", () => {
	for (const exposure of ["both", "1m", "200k"]) {
		const s = settings(exposure);
		assert.equal(claudeCodeModelId({ id: "claude-opus-5-5-200k" }, s), "claude-opus-5-5");
		assert.equal(claudeCodeModelId({ id: "claude-opus-5-5-1m" }, s), "claude-opus-5-5[1m]");
		assert.equal(claudeCodeModelId({ id: "claude-opus-4-6-1m" }, s), "claude-opus-4-6[1m]");
		assert.throws(() => claudeCodeModelId({ id: "claude-opus-4-7-200k" }, s), /no Claude Code runtime/);
	}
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
