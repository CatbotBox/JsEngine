import type {ProjectFileSystem} from "../project/projectFileSystem";
import type {ChoiceOption, EditorPrompts} from "./editorPrompts";
import {holdsChanges, namesOfChanges, namesText} from "./keptChanges";
import type {KeptChanges, KeptProjectSettings, KeptSceneTab, KeptText} from "./keptChanges";
import type {KeptRecord} from "./keptChangeRecords";
import {readVersionedText} from "./loadedFileVersions";

export const KEPT_CHANGES_TITLE = "Unsaved Changes";

type OfferChoice = "all" | "unchangedFiles" | "discard";

export type KeptChangesAnswer =
    | {readonly kind: "later"}
    | {readonly kind: "discard"}
    | {readonly kind: "bringBack", readonly now: KeptChanges, readonly later: KeptChanges};

export interface KeptChangesOffer {
    readonly record: KeptRecord;
    readonly sharedWithOthers: () => boolean;
    readonly loadedTexts: ReadonlyMap<string, string>;
}

type FileState = "asKept" | "alreadyThere" | "changed";
type FileStates = ReadonlyMap<string, FileState>;

interface KeptFile {
    readonly path: string;
    readonly text?: string;
    readonly baseVersion?: string;
    readonly baseText?: string;
}

const BRING_BACK: ChoiceOption<OfferChoice> = {label: "Bring Back", value: "all"};
const BRING_BACK_ALL: ChoiceOption<OfferChoice> = {label: "Bring Back All", value: "all"};
const LEAVE_OUT_CHANGED_FILES: ChoiceOption<OfferChoice> = {label: "Leave Out Changed Files", value: "unchangedFiles", primary: true};
const DISCARD: ChoiceOption<OfferChoice> = {label: "Discard", value: "discard"};
const LATER: KeptChangesAnswer = {kind: "later"};
const DISCARDED: KeptChangesAnswer = {kind: "discard"};

function filesOf({sceneTabs, blueprints, dataAssets, settings}: KeptChanges): KeptFile[] {
    const scenes = sceneTabs.flatMap(tab => tab.scenes).flatMap(({path, changes}) => path === null || changes === undefined ? [] : [{path, text: changes.sceneText, baseVersion: changes.baseVersion}]);
    return [...scenes, ...blueprints, ...dataAssets, ...[settings?.manifest, settings?.inputMap].filter(file => file !== undefined)];
}

async function stateOf({path, text, baseVersion, baseText}: KeptFile, loadedTexts: ReadonlyMap<string, string>, files: ProjectFileSystem): Promise<FileState> {
    const onDisk = await readVersionedText(files, path).catch(() => undefined);
    if (text !== undefined && (onDisk?.text === text || loadedTexts.get(path) === text)) return "alreadyThere";
    return onDisk !== undefined && (onDisk.version === baseVersion || onDisk.text === baseText) ? "asKept" : "changed";
}

async function fileStates(changes: KeptChanges, loadedTexts: ReadonlyMap<string, string>, files: ProjectFileSystem): Promise<FileStates> {
    const states = new Map<string, FileState>();
    for (const file of filesOf(changes)) states.set(file.path, await stateOf(file, loadedTexts, files));
    return states;
}

function partOf({sceneTabs, blueprints, dataAssets, settings}: KeptChanges, included: (pathOrNull: string | null) => boolean): KeptChanges {
    const texts = (kept: readonly KeptText[]): KeptText[] => kept.filter(({path}) => included(path));
    const tabs = sceneTabs
        .map((tab): KeptSceneTab => ({...tab, scenes: tab.scenes.map(scene => included(scene.path) ? scene : {...scene, changes: undefined})}))
        .filter(tab => tab.scenes.some(scene => scene.changes !== undefined));
    return {sceneTabs: tabs, blueprints: texts(blueprints), dataAssets: texts(dataAssets), settings: settings === undefined ? undefined : settingsPartOf(settings, included)};
}

function settingsPartOf({manifest, inputMap, network}: KeptProjectSettings, included: (pathOrNull: string | null) => boolean): KeptProjectSettings | undefined {
    const part: KeptProjectSettings = {
        manifest: manifest !== undefined && included(manifest.path) ? manifest : undefined,
        inputMap: inputMap !== undefined && included(inputMap.path) ? inputMap : undefined,
        network: included(null) ? network : undefined,
    };
    return Object.values(part).some(file => file !== undefined) ? part : undefined;
}

function inTabsOfTheirOwn(tabs: readonly KeptSceneTab[]): KeptSceneTab[] {
    return tabs.flatMap(({shown, scenes}) => scenes.flatMap(({changes}) => changes === undefined ? [] : [{kind: "scene", shown, scenes: [{path: null, loaded: true, active: true, changes}]}]));
}

export function besideSharedScenes(changes: KeptChanges, loadedTexts: ReadonlyMap<string, string>): KeptChanges {
    const missing = changes.sceneTabs.map(tab => ({...tab, scenes: tab.scenes.filter(scene => scene.path === null || loadedTexts.get(scene.path) !== scene.changes?.sceneText)}));
    return {...changes, sceneTabs: inTabsOfTheirOwn(missing)};
}

function offerText({keptAtMs}: KeptRecord, changes: KeptChanges, changedFiles: readonly string[], sharedWithOthers: boolean): string {
    const lines = [`This project was closed with unsaved changes in ${namesText(namesOfChanges(changes))}. They were last kept on ${new Date(keptAtMs).toLocaleString()}.`];
    if (changedFiles.length > 0) lines.push(`Changed on disk since then: ${namesText(changedFiles)}. The kept changes do not contain what changed there, so saving them would undo it.`);
    if (sharedWithOthers && changes.sceneTabs.length > 0) lines.push("Others have this project open, so changed scenes come back as untitled scenes in tabs of their own; the shared scenes stay as they are.");
    lines.push("Cancel asks again the next time the project opens.");
    return lines.join(" ");
}

function choicesFor(allChanged: boolean, someChanged: boolean): readonly ChoiceOption<OfferChoice>[] {
    if (allChanged) return [BRING_BACK, DISCARD];
    return someChanged ? [LEAVE_OUT_CHANGED_FILES, BRING_BACK_ALL, DISCARD] : [{...BRING_BACK, primary: true}, DISCARD];
}

export async function askToBringBack({record, sharedWithOthers, loadedTexts}: KeptChangesOffer, prompts: EditorPrompts, files: ProjectFileSystem): Promise<KeptChangesAnswer> {
    const states = await fileStates(record.changes, loadedTexts, files), changedOnDisk = (path: string | null): boolean => path !== null && states.get(path) === "changed";
    const changes = partOf(record.changes, path => path === null || states.get(path) !== "alreadyThere");
    if (!holdsChanges(changes)) return DISCARDED;
    const changedFiles = [...states].filter(([, state]) => state === "changed").map(([path]) => path), unchanged = partOf(changes, path => !changedOnDisk(path));
    const choice = await prompts.askForChoice({title: KEPT_CHANGES_TITLE, message: offerText(record, changes, changedFiles, sharedWithOthers()), choices: choicesFor(!holdsChanges(unchanged), changedFiles.length > 0)});
    if (choice === undefined) return LATER;
    if (choice === "discard") return DISCARDED;
    const now = choice === "all" ? changes : unchanged, later = partOf(changes, path => choice !== "all" && changedOnDisk(path));
    return {kind: "bringBack", now: sharedWithOthers() ? besideSharedScenes(now, loadedTexts) : now, later};
}
