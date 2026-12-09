import assert from "node:assert/strict";
import test from "node:test";
import { runHardwareTriage } from "./triage";

test("GPU swap and load conditions match distinct cases and leave multiple causes open", () => {
	const result = runHardwareTriage(
		"After swapping GPU, my PC black screens under load.",
	);
	assert.deepEqual(result.modules, [{ id: "gpu", phrase: "GPU" }]);
	assert.deepEqual(result.symptoms, [
		{ id: "black-screen", phrase: "black screens" },
	]);
	assert.deepEqual(result.cues, [
		{ id: "hardware-changed", phrase: "swapping GPU" },
		{ id: "under-load", phrase: "under load" },
	]);
	assert.deepEqual(
		result.cases.slice(0, 2).map(({ item }) => item.id),
		["case-01", "case-02"],
	);
	assert.equal(result.hypotheses[0]?.failure.id, "gpu-power-delivery");
	assert.ok(result.hypotheses.length > 1);
});

test("storage evidence outranks unrelated prefilled module and symptom", () => {
	const result = runHardwareTriage("The NVMe SSD is slow and reads stall.", {
		module: "gpu",
		symptom: "black-screen",
	});
	assert.deepEqual(result.moduleIds, ["storage"]);
	assert.deepEqual(result.symptomIds, ["disk-slowness"]);
	assert.equal(result.cases[0]?.item.id, "case-05");
	assert.equal(result.hypotheses[0]?.failure.id, "storage-health-degradation");
});

test("unknown text and conditions alone do not invent a component or diagnosis", () => {
	const unclear = runHardwareTriage("Everything feels wrong.");
	assert.equal(unclear.noTextMatch, true);
	assert.deepEqual(unclear.hypotheses, []);
	assert.deepEqual(unclear.cases, []);
	const cueOnly = runHardwareTriage("It happens under load.");
	assert.equal(cueOnly.hasAnchor, false);
	assert.deepEqual(cueOnly.cases, []);
});

test("explicit manual selections can still supply context", () => {
	const result = runHardwareTriage("", {
		module: "ram",
		symptom: "bsod",
		fault: "ram-memory-instability",
	});
	assert.equal(result.noTextMatch, false);
	assert.equal(result.hypotheses[0]?.selected, true);
	assert.equal(result.cases[0]?.item.id, "case-04");
});

test("common negations, aliases and Chinese symptoms are handled", () => {
	const result = runHardwareTriage(
		"No BSOD. After upgrading my graphics card, 显示器黑屏.",
	);
	assert.ok(result.moduleIds.includes("gpu"));
	assert.ok(result.moduleIds.includes("display"));
	assert.deepEqual(result.symptomIds, ["black-screen"]);
	assert.deepEqual(
		result.cues.map(({ id }) => id),
		["hardware-changed"],
	);
});

test("CPU cooler fan is distinct from case fans", () => {
	assert.deepEqual(runHardwareTriage("CPU fan").moduleIds, ["cpu", "cooling"]);
	assert.deepEqual(runHardwareTriage("case fan rattle").moduleIds, ["fans"]);
});
