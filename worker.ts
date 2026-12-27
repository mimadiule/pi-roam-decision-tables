// The rules kind's agent tools (`hongb__decisiontables__rules__make`, `__list`, `__read`, `__write`, `__evaluate`): each
// opens the rules thing for its call as the agents, with the tick it needs there, and answers a value the model
// reads in a script. The rules are files in the thing's folders; a tool names one by its path (as `list` answers).

import { arr, defineFacet, obj, opt, str, until, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	MAKER_NOTE,
	makeAsAgents,
	type SessionObjects,
	thingTools,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { FilePath, FolderPath, RuleJson, RulesId, RulesKind } from "./contract.ts";
import { decisionTablesPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	thingTools(self, RulesKind, {
		description:
			"Decision Tables: business rules as GoRules ZEN decisions (JDM JSON files) in folders of the machine Pi runs on, " +
			"validated and evaluated by the zen-engine. Pi stores the folders' paths alone.",
		tools: ({ here }) => [make(here), list(), read(), write(), evaluate()],
	});
});

/** Where a rules thing's id comes from, as the tools' descriptions say it. */
const RULES_FROM = `\`rules\` from pi__things__workspace__things({ kind: "${decisionTablesPlugin.name}.rules" }) or a make's answer`;

/** hongb__decisiontables__rules__make: a rules thing (folders) in the session, or in `workspace`. */
function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Makes a Zen rules thing in your session, or in a place (${WORKSPACE_FROM}): folders of JDM JSON files ` +
			`on Pi's machine, each listed live (none: set them later with its edit tick). Answers \`{ rules }\`. ${MAKER_NOTE}`,
		parameters: obj({
			workspace: opt(WorkspaceId),
			name: str({ min: 1, max: 200 }),
			folders: opt(arr(FolderPath)),
		}),
		structuredOutputSchema: obj({ rules: RulesId }),
		execute: async ({ workspace, name, folders }, _api, context) =>
			answered({
				rules: await chord(
					(ctx) => makeAsAgents(here, workspace, RulesKind, { name, input: { folders } }, ctx),
					context,
				),
			}),
	});
}

/** hongb__decisiontables__rules__list: the folders and their rule files. */
function list() {
	return defineTool({
		name: "list",
		description:
			`Lists the rule files of a rules thing's folders (${RULES_FROM}): each by its path, which the other tools ` +
			"take as `path`. Answers `{ folders, files, problem }`.",
		parameters: obj({ rules: RulesId }),
		structuredOutputSchema: obj({
			folders: arr(FolderPath),
			files: arr(obj({ path: FilePath, name: str(), mtime: str(), size: str() })),
			problem: str(),
		}),
		execute: async ({ rules }, _api, context) =>
			answered(
				await chord(async (ctx) => {
					const ref = await getThingWith(RulesKind, rules, "read", ctx);
					// The listing is read when the object goes live: a holder that reads at once would see none yet.
					await until(ref.listed!, (listed) => listed, ctx);
					return {
						folders: ref.folders!.value,
						problem: ref.problem!.value,
						files: ref.files!.value.map((row) => ({
							path: row.path,
							name: row.name,
							mtime: String(row.mtime),
							size: String(row.size),
						})),
					};
				}, context),
			),
	});
}

/** hongb__decisiontables__rules__read: a file's JDM text. */
function read() {
	return defineTool({
		name: "read",
		description: `Reads a rule file's JDM text whole (${RULES_FROM}; \`path\` is a file of its \`list\`). Answers \`{ jdm }\`.`,
		parameters: obj({ rules: RulesId, path: FilePath }),
		structuredOutputSchema: obj({ jdm: str() }),
		execute: async ({ rules, path }, _api, context) =>
			answered({
				jdm: (
					await chord(
						async (ctx) => (await getThingWith(RulesKind, rules, "read", ctx)).readText({ path }, ctx),
						context,
					)
				).jdm,
			}),
	});
}

/** hongb__decisiontables__rules__write: a file's whole new JDM text, checked before anything is written. */
function write() {
	return defineTool({
		name: "write",
		description:
			"Writes a rule file's whole JDM text, atomically (`path` in one of its folders; a new file when it doesn't " +
			"exist; you need the rules thing's write tick). Refused, writing nothing, when it is not a JSON object with `nodes` and `edges` " +
			"arrays or the zen-engine refuses to compile it: the error names what to fix. A decision table's rules are " +
			'keyed by their column ids, as in `{ _id: "vip", amount: ">= 1000", tier: "\\"vip\\"", discount: "0.2" }`; "*" ' +
			'matches nothing, leave a column out instead. Answers `{ written: "yes" }`.',
		parameters: obj({ rules: RulesId, path: FilePath, jdm: RuleJson }),
		structuredOutputSchema: obj({ written: str({ pattern: "^yes$" }) }),
		execute: async ({ rules, path, jdm }, _api, context) =>
			answered({
				written: await chord(async (ctx) => {
					await (await getThingWith(RulesKind, rules, "write", ctx)).writeText({ path, jdm }, ctx);
					return "yes" as const;
				}, context),
			}),
	});
}

/** hongb__decisiontables__rules__evaluate: a file's decision on a JSON input. */
function evaluate() {
	return defineTool({
		name: "evaluate",
		description:
			`Evaluates a rule file (${RULES_FROM}; \`path\`) against \`input\`, the text of a JSON object. Answers ` +
			"`{ result }`: the decision's result as JSON text. A rule that does not compile, matches no rule, or fails " +
			"on the input is refused with its error.",
		parameters: obj({ rules: RulesId, path: FilePath, input: str() }),
		structuredOutputSchema: obj({ result: str() }),
		execute: async ({ rules, path, input }, _api, context) =>
			answered({
				result: (
					await chord(
						async (ctx) => (await getThingWith(RulesKind, rules, "read", ctx)).evaluate({ path, input }, ctx),
						context,
					)
				).result,
			}),
	});
}
