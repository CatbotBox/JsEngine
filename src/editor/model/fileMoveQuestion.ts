import {UsesChangedError} from "../project/projectFileMoves";
import type {FileMove} from "../project/projectFileMoves";
import {filesUnder} from "../project/projectFileUses";
import type {VersionedPath} from "../project/projectFileUses";
import type {ChoiceOption} from "./editorPrompts";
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

type UpdateChoice = "update" | "moveOnly";

export const CODE_STAYS_TEXT = "Lines of code are not changed; change them yourself.";
export const UPDATES_WHILE_STOPPED_TEXT = "While the game runs, the files that use it cannot be updated and nothing can be undone.";

const NAME_SEPARATOR = ", ";
const SENTENCE_SEPARATOR = " ";
const NO_USERS: readonly UnsavedUser[] = [];

function namesOf(users: readonly UnsavedUser[]): string {
    return users.map(({name}) => name).join(NAME_SEPARATOR);
}

export function savedFirstText(names: string): string {
    return `Unsaved changes are saved first: ${names}.`;
}

export function stepsLostText(names: readonly string[]): string {
    return `Earlier undo steps are lost in ${names.join(NAME_SEPARATOR)}; this one can be undone.`;
}

function choicesOf(verb: MoveVerb, hasFiles: boolean, canUpdate: boolean, savesFirst: boolean): readonly ChoiceOption<UpdateChoice>[] {
    if (!hasFiles) return [{label: verb, value: "moveOnly", primary: true}];
    const moveOnly: ChoiceOption<UpdateChoice> = {label: `${verb} Only`, value: "moveOnly"};
    return canUpdate ? [{label: savesFirst ? `Save All, ${verb} and Update` : `${verb} and Update`, value: "update", primary: true}, moveOnly] : [moveOnly];
}

async function unsavedUsers(panel: ProjectPanelState, moves: readonly FileMove[], using: readonly VersionedPath[]): Promise<readonly UnsavedUser[]> {
    const files = (await panel.workspace.session.files.list()).filter(({kind}) => kind === "file").map(({path}) => path);
    return await unsavedUsersOf(panel.services.documents, filesUnder(moves.map(({from}) => from), files), new Set(using.map(({path}) => path)));
}

export async function unsavedUsersProblem(panel: ProjectPanelState, moves: readonly FileMove[]): Promise<string | undefined> {
    const {dataFiles} = await panel.workspace.session.files.usesOf(moves.map(({from}) => from)), users = await unsavedUsers(panel, moves, dataFiles);
    return users.length === 0 ? undefined : `Save or revert ${namesOf(users)} first; the change would be written over the unsaved changes`;
}

async function usesOnceSaved(panel: ProjectPanelState, moves: readonly FileMove[], before: readonly VersionedPath[], saved: readonly UnsavedUser[]): Promise<readonly VersionedPath[] | undefined> {
    const {workspace, services: {documents}} = panel;
    await documents.saveAll();
    return await workspace.run(async () => {
        const {dataFiles} = await workspace.session.files.usesOf(moves.map(({from}) => from)), left = await unsavedUsers(panel, moves, dataFiles);
        if (left.length > 0) throw new Error(`${namesOf(left)} was not saved; nothing was renamed`);
        const savedPaths = new Set(saved.map(({pathOrNone}) => pathOrNone)), versions = new Map(before.map(({path, version}) => [path, version]));
        const changed = dataFiles.find(({path, version}) => versions.has(path) && versions.get(path) !== version && !savedPaths.has(path));
        if (changed !== undefined) throw new UsesChangedError(changed.path);
        return dataFiles;
    });
}

export async function askAboutUses(panel: ProjectPanelState, {verb, text, moves}: MoveQuestion): Promise<MoveDecision | undefined> {
    const {workspace, services: {documents, prompts}} = panel, canUpdate = workspace.recording;
    const found = await workspace.run(async () => {
        const uses = await workspace.session.files.usesOf(moves.map(({from}) => from));
        return {uses, unsaved: canUpdate ? await unsavedUsers(panel, moves, uses.dataFiles) : NO_USERS};
    });
    if (found === undefined) return undefined;
    const {uses, unsaved} = found, {dataFiles} = uses, codeLines = codeLineTexts(uses.codeLines), hasFiles = dataFiles.length > 0 || unsaved.length > 0;
    if (!hasFiles && codeLines.length === 0) return {expectedOrNone: canUpdate ? dataFiles : undefined, codeLines};
    const losing = canUpdate ? documentsLosingSteps(documents, dataFiles.map(({path}) => path)) : [];
    const sentences = [
        text,
        ...codeLines.length > 0 ? [CODE_STAYS_TEXT] : [],
        ...hasFiles && !canUpdate ? [UPDATES_WHILE_STOPPED_TEXT] : [],
        ...unsaved.length > 0 ? [savedFirstText(namesOf(unsaved))] : [],
        ...losing.length > 0 ? [stepsLostText(losing)] : [],
    ];
    const choice = await prompts.askForChoice({title: verb, message: sentences.join(SENTENCE_SEPARATOR), list: usedByList(uses), choices: choicesOf(verb, hasFiles, canUpdate, unsaved.length > 0)});
    if (choice === undefined) return undefined;
    if (choice === "moveOnly") return {expectedOrNone: hasFiles || !canUpdate ? undefined : dataFiles, codeLines};
    const expected = unsaved.length === 0 ? dataFiles : await usesOnceSaved(panel, moves, dataFiles, unsaved);
    return expected === undefined ? undefined : {expectedOrNone: expected, codeLines};
}
