import {UsesChangedError} from "../project/projectFileMoves";
import type {FileMove} from "../project/projectFileMoves";
import {filesUnder} from "../project/projectFileUses";
import type {ProjectFileUses, VersionedPath} from "../project/projectFileUses";
import type {ChoiceOption} from "./editorPrompts";
import type {EditorWorkspace} from "./editorWorkspace";
import {codeLineTexts, usedByList} from "./fileUseTexts";
import type {ProjectPanelState} from "./projectPanelState";
import {documentsLosingSteps, unsavedUsersOf} from "./unsavedPathUses";
import type {UnsavedUser} from "./unsavedPathUses";

export type MoveVerb = "Rename" | "Move";

export interface MoveQuestion {
    readonly verb: MoveVerb;
    readonly text: string;
    readonly moves: readonly FileMove[];
}

export interface MoveDecision {
    readonly expectedOrNone: readonly VersionedPath[] | undefined;
    readonly codeLines: readonly string[];
}

interface OpenUses {
    readonly unsaved: readonly UnsavedUser[];
    readonly losingSteps: readonly string[];
}

type UpdateChoice = "update" | "moveOnly";

export const CODE_STAYS_TEXT = "Lines of code are not changed; change them yourself.";
export const UPDATES_WHILE_STOPPED_TEXT = "While the game runs, the files that use it cannot be updated and nothing can be undone.";

const NAME_SEPARATOR = ", ";
const SENTENCE_SEPARATOR = " ";
const NOTHING_OPEN: OpenUses = {unsaved: [], losingSteps: []};
const ALONE = 1;

function namesOf(users: readonly UnsavedUser[]): string {
    return users.map(({name}) => name).join(NAME_SEPARATOR);
}

export function savedFirstText(names: string): string {
    return `Unsaved changes are saved first: ${names}.`;
}

export function stepsLostText(names: readonly string[]): string {
    return `Earlier undo steps are lost in ${names.join(NAME_SEPARATOR)}; this one can be undone.`;
}

export function saveFirstText(names: string): string {
    return `Save or revert ${names} first; the change would be written over the unsaved changes`;
}

export function othersEditText(editors: readonly string[]): string {
    return `Nothing was renamed or moved, because others have unsaved changes in files it affects: ${editors.join("; ")}`;
}

export function leftEditsText(paths: readonly string[]): string {
    return `Nothing was renamed or moved, because somebody who left the session made unsaved changes in ${paths.join(NAME_SEPARATOR)}; open and save it first`;
}

function choicesOf(verb: MoveVerb, hasFiles: boolean, canUpdate: boolean, savesFirst: boolean): readonly ChoiceOption<UpdateChoice>[] {
    if (!hasFiles) return [{label: verb, value: "moveOnly", primary: true}];
    const moveOnly: ChoiceOption<UpdateChoice> = {label: `${verb} Only`, value: "moveOnly"};
    return canUpdate ? [{label: savesFirst ? `Save All, ${verb} and Update` : `${verb} and Update`, value: "update", primary: true}, moveOnly] : [moveOnly];
}

export function isShared({collaboration}: EditorWorkspace): boolean {
    return (collaboration?.members.length ?? ALONE) > ALONE;
}

function rewrittenPaths({dataFiles}: ProjectFileUses): string[] {
    return dataFiles.map(({path}) => path);
}

async function reopenedPaths({workspace}: ProjectPanelState, moves: readonly FileMove[]): Promise<Set<string>> {
    const files = (await workspace.session.files.list()).filter(({kind}) => kind === "file").map(({path}) => path);
    return filesUnder(moves.map(({from}) => from), files);
}

async function openUses(panel: ProjectPanelState, moves: readonly FileMove[], uses: ProjectFileUses): Promise<OpenUses> {
    const moved = await reopenedPaths(panel, moves), reloaded = new Set([...rewrittenPaths(uses), ...isShared(panel.workspace) ? moved : []]);
    return {unsaved: await unsavedUsersOf(panel.services.documents, moved, reloaded), losingSteps: documentsLosingSteps(panel.services.documents, [...reloaded])};
}

function editorsProblem({workspace}: ProjectPanelState, {unsavedEdits}: ProjectFileUses): string | undefined {
    const pathsByEditor = new Map<string, string[]>();
    for (const {path, editorOrNone} of unsavedEdits) {
        if (editorOrNone !== undefined && editorOrNone.id !== workspace.collaboration?.selfIdOrNone) pathsByEditor.set(editorOrNone.name, [...pathsByEditor.get(editorOrNone.name) ?? [], path]);
    }
    return pathsByEditor.size === 0 ? undefined : othersEditText([...pathsByEditor].map(([name, paths]) => `${name} in ${paths.join(NAME_SEPARATOR)}`));
}

function leftEditsProblem({unsavedEdits}: ProjectFileUses, unsaved: readonly UnsavedUser[]): string | undefined {
    const left = unsavedEdits.filter(({path, editorOrNone}) => editorOrNone === undefined && !unsaved.some(({pathOrNone}) => pathOrNone === path)).map(({path}) => path);
    return left.length === 0 ? undefined : leftEditsText(left);
}

export async function othersProblem(panel: ProjectPanelState, moves: readonly FileMove[]): Promise<string | undefined> {
    return editorsProblem(panel, await panel.workspace.session.files.usesOf(moves.map(({from}) => from)));
}

export async function unsavedProblem(panel: ProjectPanelState, moves: readonly FileMove[]): Promise<string | undefined> {
    const uses = await panel.workspace.session.files.usesOf(moves.map(({from}) => from)), {unsaved} = await openUses(panel, moves, uses);
    return editorsProblem(panel, uses) ?? leftEditsProblem(uses, unsaved) ?? (unsaved.length === 0 ? undefined : saveFirstText(namesOf(unsaved)));
}

async function usesOnceSaved(panel: ProjectPanelState, moves: readonly FileMove[], before: readonly VersionedPath[], saved: readonly UnsavedUser[]): Promise<readonly VersionedPath[] | undefined> {
    const {workspace, services: {documents}} = panel;
    await documents.saveAll();
    return await workspace.run(async () => {
        const uses = await workspace.session.files.usesOf(moves.map(({from}) => from)), {dataFiles} = uses, {unsaved} = await openUses(panel, moves, uses);
        if (unsaved.length > 0) throw new Error(`${namesOf(unsaved)} was not saved; nothing was renamed or moved`);
        const savedPaths = new Set(saved.map(({pathOrNone}) => pathOrNone)), versions = new Map(before.map(({path, version}) => [path, version]));
        const changed = dataFiles.find(({path, version}) => versions.has(path) && versions.get(path) !== version && !savedPaths.has(path));
        if (changed !== undefined) throw new UsesChangedError(changed.path);
        return dataFiles;
    });
}

export async function askAboutUses(panel: ProjectPanelState, {verb, text, moves}: MoveQuestion): Promise<MoveDecision | undefined> {
    const {workspace, services: {prompts}} = panel, canUpdate = workspace.recording;
    const found = await workspace.run(async () => {
        const uses = await workspace.session.files.usesOf(moves.map(({from}) => from));
        const open = canUpdate ? await openUses(panel, moves, uses) : NOTHING_OPEN;
        const problem = editorsProblem(panel, uses) ?? (canUpdate ? leftEditsProblem(uses, open.unsaved) : undefined);
        if (problem !== undefined) throw new Error(problem);
        return {uses, ...open};
    });
    if (found === undefined) return undefined;
    const {uses, unsaved, losingSteps} = found, {dataFiles} = uses, codeLines = codeLineTexts(uses.codeLines), hasFiles = dataFiles.length > 0 || unsaved.length > 0;
    if (!hasFiles && codeLines.length === 0 && losingSteps.length === 0) return {expectedOrNone: canUpdate ? dataFiles : undefined, codeLines};
    const sentences = [
        text,
        ...codeLines.length > 0 ? [CODE_STAYS_TEXT] : [],
        ...hasFiles && !canUpdate ? [UPDATES_WHILE_STOPPED_TEXT] : [],
        ...unsaved.length > 0 ? [savedFirstText(namesOf(unsaved))] : [],
        ...losingSteps.length > 0 ? [stepsLostText(losingSteps)] : [],
    ];
    const choice = await prompts.askForChoice({title: verb, message: sentences.join(SENTENCE_SEPARATOR), list: usedByList(uses), choices: choicesOf(verb, hasFiles, canUpdate, unsaved.length > 0)});
    if (choice === undefined) return undefined;
    if (choice === "moveOnly") return {expectedOrNone: hasFiles || !canUpdate ? undefined : dataFiles, codeLines};
    const expected = unsaved.length === 0 ? dataFiles : await usesOnceSaved(panel, moves, dataFiles, unsaved);
    return expected === undefined ? undefined : {expectedOrNone: expected, codeLines};
}
