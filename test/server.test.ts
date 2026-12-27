// The rules kind on the server: Set folders points at folders (wherever they are) and their files list; Write
// puts a rule file and the listing follows (a change elsewhere too); a Viewer reads and evaluates, and can't
// write; Pi stores no rule.
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { RulesKind } from "../contract.ts";
import { decisionTablesPlugin } from "../plugin.ts";
import ruleServer from "../server.ts";

const ROOT = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]):/, "$1:");

const RULE = JSON.stringify({
	nodes: [
		{ id: "input", type: "inputNode", name: "Input" },
		{
			id: "table",
			type: "decisionTableNode",
			name: "size",
			content: {
				field: "size",
				hitPolicy: "first",
				inputs: [{ id: "in", field: "count", type: "number" }],
				outputs: [{ id: "out", field: "size", type: "string" }],
				rules: [{ _id: "r1", in: ">10", out: '"big"' }],
			},
		},
		{ id: "output", type: "outputNode", name: "Output" },
	],
	edges: [
		{ id: "e1", sourceId: "input", targetId: "table" },
		{ id: "e2", sourceId: "table", targetId: "output" },
	],
});

let k: KindServer<typeof RulesKind>;
let folder: string;
let other: string;
beforeEach(async () => {
	k = await kindServer({ name: decisionTablesPlugin.name, root: ROOT, server: ruleServer }, RulesKind, context);
	folder = await mkdtemp(join(tmpdir(), "decision-tables-"));
	other = await mkdtemp(join(tmpdir(), "decision-tables-other-"));
});
afterEach(() => k.close());

/** The rules thing with both folders set (Ann, an editor). */
async function pointed(): Promise<Awaited<ReturnType<typeof k.thingIn>>> {
	const ann = await k.person("Ann");
	const rules = await k.thingIn(k.pi);
	await k.role(k.pi, rules, { kind: "person", person: ann.person }, "editor");
	await k.holding(ann, k.pi, rules, async (ref, ctx) => {
		await ref.setFolders!({ folders: [folder, other] }, ctx);
	});
	return rules;
}

it("a make with folders starts pointed at them", async () => {
	await writeFile(join(folder, "outside.json"), RULE);
	const rules = await k.thingIn(k.pi, "rules", { folders: [folder] });
	const ann = await k.person("Ann");
	await k.role(k.pi, rules, { kind: "person", person: ann.person }, "editor");
	await k.holding(ann, k.pi, rules, async (ref, ctx) => {
		assert.deepEqual(ref.folders!.value, [folder]);
		await until(ref.files!, (files) => files.some((row) => row.name === "outside.json"), within("the listing", ctx));
	});
});

it("refuses a make whose folder is not one", async () => {
	await assert.rejects(k.thingIn(k.pi, "rules", { folders: [join(folder, "nope")] }), /not a folder on this machine/);
});

it("sets folders, lists their files, and follows a write and a change elsewhere", async () => {
	await writeFile(join(folder, "outside.json"), RULE);
	const rules = await pointed();
	const ann = await k.person("Ann");
	await k.holding(ann, k.pi, rules, async (ref, ctx) => {
		assert.deepEqual(ref.folders!.value, [folder, other]);
		await until(ref.files!, (files) => files.some((row) => row.name === "outside.json"), within("the listing", ctx));
		// A write into the other folder: listed there, by its path.
		await ref.writeText!({ path: join(other, "new.json"), jdm: RULE }, ctx);
		await until(
			ref.files!,
			(files) => files.some((row) => row.path === join(other, "new.json")),
			within("the listing", ctx),
		);
		assert.equal(await readFile(join(other, "new.json"), "utf8"), RULE);
		// A change by hand elsewhere: the listing follows, with the new size.
		await writeFile(join(folder, "outside.json"), `${RULE}\n`);
		await until(
			ref.files!,
			(files) => (files.find((row) => row.name === "outside.json")?.size ?? 0) === RULE.length + 1,
			within("the listing", ctx),
		);
		const read = await ref.readText!({ path: join(other, "new.json") }, ctx);
		assert.equal(read.jdm, RULE);
	});
	assert.deepEqual(await readFile(join(other, "new.json"), "utf8"), RULE);
});

it("refuses a folder that isn't one, a write outside the folders, and a write the engine can't compile", async () => {
	const rules = await pointed();
	const ann = await k.person("Ann");
	await k.holding(ann, k.pi, rules, async (ref, ctx) => {
		await assert.rejects(ref.setFolders!({ folders: [join(folder, "nope")] }, ctx), /not a folder on this machine/);
		assert.deepEqual(ref.folders!.value, [folder, other]);
		await assert.rejects(
			ref.writeText!({ path: join(tmpdir(), "elsewhere.json"), jdm: RULE }, ctx),
			/not in a folder of this thing/,
		);
		await assert.rejects(
			ref.writeText!(
				{ path: join(folder, "bad.json"), jdm: '{"nodes":[{"id":"x","type":"bogus"}],"edges":[]}' },
				ctx,
			),
			/zen-engine refuses/,
		);
		await assert.rejects(readFile(join(folder, "bad.json")), /ENOENT/);
	});
});

it("reads, writes and evaluates a file whose name has a space, and names a file it cannot read", async () => {
	const rules = await pointed();
	const ann = await k.person("Ann");
	const spaced = join(folder, "my rule.json");
	await k.holding(ann, k.pi, rules, async (ref, ctx) => {
		await ref.writeText!({ path: spaced, jdm: RULE }, ctx);
		await until(ref.files!, (files) => files.some((row) => row.name === "my rule.json"), within("the listing", ctx));
		const read = await ref.readText!({ path: spaced }, ctx);
		assert.equal(read.jdm, RULE);
		const answered = await ref.evaluate!({ path: spaced, input: '{"count":42}' }, ctx);
		assert.deepEqual(JSON.parse(answered.result), { size: "big" });
		await assert.rejects(ref.evaluate!({ path: spaced, input: '{"count":5}' }, ctx), /no rule matched/);
		await assert.rejects(ref.readText!({ path: join(folder, "gone.json") }, ctx), /cannot read .*gone\.json/);
	});
});

it("lets a Viewer read and evaluate, not write or set the folders", async () => {
	const rules = await pointed();
	const ann = await k.person("Ann");
	const sam = await k.person("Sam");
	await k.role(k.pi, rules, { kind: "person", person: sam.person }, "viewer");
	await k.holding(ann, k.pi, rules, async (ref, ctx) => {
		await ref.writeText!({ path: join(folder, "size.json"), jdm: RULE }, ctx);
	});
	await k.holding(sam, k.pi, rules, async (ref, ctx) => {
		assert.equal(ref.writeText, undefined);
		assert.equal(ref.setFolders, undefined);
		await until(ref.files!, (files) => files.length === 1, within("the listing", ctx));
		const read = await ref.readText!({ path: join(folder, "size.json") }, ctx);
		assert.equal(read.jdm, RULE);
		const answered = await ref.evaluate!({ path: join(folder, "size.json"), input: '{"count":42}' }, ctx);
		assert.deepEqual(JSON.parse(answered.result), { size: "big" });
		await assert.rejects(ref.evaluate!({ path: join(folder, "size.json"), input: '{"count"=42}' }, ctx), /not JSON/);
	});
});
