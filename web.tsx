// The rules on the page: the kind's title and icon, its one view (the folders, a pick of their files, the chosen
// rule's tables and an evaluation), its Settings part (the folders), its texts. People read and evaluate here; a
// rule's text is edited in the file itself (any editor, git) and by the agents.
import { Button, EmptyState, IconButton, Input, SearchableDropdown, Stack, Text } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	CloseIcon,
	ErrorLine,
	FolderIcon,
	FolderOpenIcon,
	type ThingSettingsProps,
	type ThingViewProps,
	thingPage,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { type FileRow, RulesKind, RulesView } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, RulesKind, {
		title: messages.message("kindTitle"),
		icon: FolderIcon,
		views: [
			{
				id: RulesView,
				title: messages.message("view"),
				area: "main",
				component: RulesScreen,
				read: ["folders", "files", "problem", "listed"],
			},
		],
		settings: { component: RulesSettings, read: ["folders"] },
	});
	self.contribute(Translations, messages.translations);
});

/** What the Settings part reads: its registration's `read` (`web.tsx`). */
export const SETTINGS_READ = ["folders"] as const;

/** The folders: a line each (Edit, people only: a remove beside it) and a field to add one; a reader sees the lines. */
function RulesSettings({ held, readOnly }: ThingSettingsProps<typeof RulesKind, typeof SETTINGS_READ>) {
	const { folders } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState("");
	const set = async (next: string[]) => {
		if (edit === undefined) return;
		await action.run((ctx) => edit.setFolders({ folders: next }, ctx));
	};
	const add = () => {
		const folder = draft.trim();
		if (folder === "" || folders.includes(folder)) return setDraft("");
		void set([...folders, folder]).then(() => setDraft(""));
	};
	return (
		<Stack gap="xSmall">
			<Text>{t("folders")}</Text>
			{folders.length === 0 && <Text>{t("noFolder")}</Text>}
			{folders.map((folder) => (
				<Stack key={folder} direction="row" gap="small" align="center">
					<code data-zen-folder>{folder}</code>
					{edit !== undefined && (
						<Button data-zen-remove onClick={() => set(folders.filter((one) => one !== folder))}>
							{t("remove")}
						</Button>
					)}
				</Stack>
			))}
			{edit !== undefined && (
				<Stack direction="row" gap="small" align="center">
					<Input
						data-zen-folder-input
						aria-label={t("newFolder")}
						value={draft}
						placeholder="D:\\rules"
						onChange={(event) => setDraft(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") add();
						}}
					/>
					<Button data-zen-add onClick={add}>
						{t("add")}
					</Button>
				</Stack>
			)}
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/**
 * The folders of the thing, managed on the page: each with Remove, and below a Pick button (the system's own
 * folder dialog, on the machine Pi runs on) and a field for a path typed by hand with Add. Readers see the list.
 */
function Folders({
	held,
	folders,
}: {
	held: ThingViewProps<typeof RulesKind, ["folders", "files", "problem", "listed"]>["held"];
	folders: string[];
}) {
	const edit = held.can.edit?.setFolders;
	const pick = held.can.edit?.pick;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const set = (next: string[]) =>
		edit === undefined ? Promise.resolve() : action.run((ctx) => edit({ folders: next }, ctx));
	const add = (folder: string) => {
		if (folder === "" || folders.includes(folder)) return;
		void set([...folders, folder]);
	};
	const chosen = async () => {
		if (pick === undefined) return;
		const answer = await action.run((ctx) => pick({}, ctx));
		if (answer.kind === "done" && answer.value.folder !== "") add(answer.value.folder);
	};
	if (folders.length === 0 && pick !== undefined)
		return (
			<Stack gap="xSmall" data-zen-folders>
				<EmptyState.Root data-zen-folders-empty>
					<EmptyState.Body>
						<EmptyState.Illustration>
							<FolderOpenIcon style={{ width: 48, height: 48, opacity: 0.6 }} />
						</EmptyState.Illustration>
						<EmptyState.Copy>
							<EmptyState.Title level={2}>{t("emptyTitle")}</EmptyState.Title>
							<EmptyState.Description>{t("emptyText")}</EmptyState.Description>
						</EmptyState.Copy>
						<EmptyState.Actions>
							<Button
								data-zen-pick
								hierarchy="primary"
								iconStart={<FolderOpenIcon />}
								pending={action.pending}
								onClick={chosen}
							>
								{t("pick")}
							</Button>
						</EmptyState.Actions>
					</EmptyState.Body>
				</EmptyState.Root>
				<ErrorLine text={action.error} />
			</Stack>
		);
	return (
		<Stack gap="xSmall" data-zen-folders>
			<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
				<strong>{t("folders")}</strong>
				{pick !== undefined && (
					<Button data-zen-pick iconStart={<FolderOpenIcon />} pending={action.pending} onClick={chosen}>
						{t("pick")}
					</Button>
				)}
			</div>
			<Stack gap="xSmall" data-zen-folder-list>
				{folders.map((folder) => (
					<Stack key={folder} direction="row" gap="small" align="center">
						<FolderIcon />
						<code data-zen-folder style={{ flex: 1, overflowWrap: "anywhere" }}>
							{folder}
						</code>
						{edit !== undefined && (
							<IconButton
								data-zen-remove
								aria-label={t("remove")}
								hierarchy="tertiary"
								onClick={() => set(folders.filter((one) => one !== folder))}
							>
								<CloseIcon />
							</IconButton>
						)}
					</Stack>
				))}
			</Stack>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/**
 * The picker of a folder's files: Elanor's searchable dropdown (a menu on a desktop, a sheet on a phone), the
 * chosen file's name on its trigger; typing filters the names.
 */
function FilePick({
	rows,
	shown,
	onPick,
	label,
	none,
}: {
	rows: FileRow[];
	shown: string | undefined;
	onPick: (path: string) => void;
	label: string;
	none: string;
}) {
	const chosen = rows.find((row) => row.path === shown) ?? null;
	return (
		<SearchableDropdown.Root
			items={rows}
			itemToStringLabel={(row: FileRow) => row.name}
			itemToStringValue={(row: FileRow) => row.path}
			value={chosen}
			onValueChange={(value) => {
				if (value !== null) onPick((value as FileRow).path);
			}}
		>
			<SearchableDropdown.Trigger aria-label={label} data-zen-file>
				<SearchableDropdown.Value data-zen-file-chosen>
					{chosen === null ? none : chosen.name}
				</SearchableDropdown.Value>
				<SearchableDropdown.Icon />
			</SearchableDropdown.Trigger>
			<SearchableDropdown.Portal>
				<SearchableDropdown.Positioner>
					<SearchableDropdown.Popup aria-label={label}>
						<SearchableDropdown.InputGroup>
							<SearchableDropdown.Input aria-label={label} data-zen-file-search placeholder={label} />
						</SearchableDropdown.InputGroup>
						<SearchableDropdown.Empty>{none}</SearchableDropdown.Empty>
						<SearchableDropdown.List aria-label={label}>
							{rows.map((row) => (
								<SearchableDropdown.Item key={row.path} data-zen-file-option={row.path} value={row}>
									{row.name}
									<SearchableDropdown.ItemIndicator />
								</SearchableDropdown.Item>
							))}
						</SearchableDropdown.List>
					</SearchableDropdown.Popup>
				</SearchableDropdown.Positioner>
			</SearchableDropdown.Portal>
		</SearchableDropdown.Root>
	);
}

/** What a JDM decision table holds, as the view reads it. */
type Table = {
	field?: string;
	hitPolicy?: string;
	inputs?: { id: string; field: string; type: string }[];
	outputs?: { id: string; field: string; type: string }[];
	rules?: Record<string, string>[];
};

type Node = {
	id: string;
	type: string;
	name?: string;
	content?: unknown;
};

/** The decision tables of a JDM text, and the other nodes' names and types. */
function readModel(jdm: string): { tables: { node: Node; table: Table }[]; others: Node[] } {
	const tables: { node: Node; table: Table }[] = [];
	const others: Node[] = [];
	try {
		const model = JSON.parse(jdm) as { nodes?: Node[] };
		for (const node of model.nodes ?? []) {
			if (node.type === "decisionTableNode" && node.content && typeof node.content === "object") {
				tables.push({ node, table: node.content as Table });
			} else {
				others.push(node);
			}
		}
	} catch {
		// An unparseable file shows nothing; Evaluate says the real error.
	}
	return { tables, others };
}

/** The rules: every folder with a pick of its files, the picked rule's tables, and an evaluation. */
function RulesScreen({ held }: ThingViewProps<typeof RulesKind, ["folders", "files", "problem", "listed"]>) {
	const { folders, files, problem, listed } = held.data;
	const read = held.can.read?.readText;
	const evaluate = held.can.read?.evaluate;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const [picked, setPicked] = useState<string>();
	const [text, setText] = useState<{ jdm: string; mtime: number }>();
	const [input, setInput] = useState("{}");
	const [result, setResult] = useState<string | undefined>(undefined);

	// The file shown: the one picked, else the first.
	const shown = files.some((row) => row.path === picked) ? picked : files[0]?.path;
	const mtime = files.find((row) => row.path === shown)?.mtime;

	// Its text, read again whenever the file changes (here or elsewhere): `mtime` is read for that alone.
	// biome-ignore lint/correctness/useExhaustiveDependencies: mtime is the change signal, read and action are stable
	useEffect(() => {
		if (shown === undefined || read === undefined) return;
		void action
			.overlap((ctx) => read({ path: shown }, ctx))
			.then((answer) => {
				if (answer.kind === "done") setText({ jdm: answer.value.jdm, mtime: answer.value.mtime });
			});
	}, [shown, mtime]);

	const { tables, others } = readModel(text?.jdm ?? "");
	return (
		<Stack gap="medium">
			<Folders held={held} folders={folders} />
			<Stack gap="xSmall">
				{!listed ? (
					<Text>{t("listing")}</Text>
				) : (
					folders.map((folder) => {
						const rows = files.filter((row) => row.folder === folder);
						return (
							<Stack key={folder} gap="xSmall">
								<Text>
									<code data-zen-folder-path>{folder}</code>
								</Text>
								{rows.length === 0 ? (
									<Text>{problem !== "" ? problem : t("noFiles")}</Text>
								) : (
									<FilePick
										rows={rows}
										shown={shown}
										onPick={setPicked}
										label={t("file")}
										none={t("chooseFile")}
									/>
								)}
							</Stack>
						);
					})
				)}
			</Stack>
			{shown !== undefined && (
				<Stack gap="small">
					<Text style={{ fontWeight: 600 }} data-zen-shown>
						{shown ?? ""}
					</Text>
					<ErrorLine text={action.error} />
					{tables.map(({ node, table }) => (
						<Stack key={node.id} gap="small">
							<p style={{ fontWeight: 600, margin: 0 }}>
								{node.name ?? node.id} · {table.hitPolicy ?? "first"} · → {table.field}
							</p>
							<table style={{ borderCollapse: "collapse" }}>
								<thead>
									<tr>
										{table.inputs?.map((column) => (
											<th
												key={column.id}
												style={{ borderBottom: "1px solid", padding: "2px 8px", textAlign: "left" }}
											>
												{column.field} ({column.type})
											</th>
										))}
										{table.outputs?.map((column) => (
											<th
												key={column.id}
												style={{ borderBottom: "1px solid", padding: "2px 8px", textAlign: "left" }}
											>
												{column.field} ({column.type})
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{table.rules?.map((rule, index) => (
										<tr key={rule._id ?? index}>
											{table.inputs?.map((column) => (
												<td key={column.id} style={{ padding: "2px 8px" }}>
													<code>{rule[column.id] ?? ""}</code>
												</td>
											))}
											{table.outputs?.map((column) => (
												<td key={column.id} style={{ padding: "2px 8px" }}>
													<code>{rule[column.id] ?? ""}</code>
												</td>
											))}
										</tr>
									))}
								</tbody>
							</table>
						</Stack>
					))}
					{others.length > 0 && (
						<Text>
							{t("nodes")}: {others.map((node) => `${node.name ?? node.id} (${node.type})`).join(", ")}
						</Text>
					)}
				</Stack>
			)}
			{shown !== undefined && evaluate !== undefined && (
				<Stack gap="small">
					<Text>{t("input")}</Text>
					<Input data-zen-input value={input} onChange={(event) => setInput(event.target.value)} />
					<Button
						data-zen-evaluate
						pending={action.pending}
						onClick={() => {
							setResult(undefined);
							void action
								.run((ctx) => evaluate({ path: shown, input }, ctx))
								.then((answer) => {
									if (answer.kind === "done") setResult(answer.value.result);
								});
						}}
					>
						{t("evaluate")}
					</Button>
					{result !== undefined && (
						<Text data-zen-result>
							{t("result")}: <code>{result}</code>
						</Text>
					)}
				</Stack>
			)}
		</Stack>
	);
}
