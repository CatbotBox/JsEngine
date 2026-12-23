import type {SceneLoadReport, SceneSaveReport, SkippedComponentType} from "../../engine/scene";
import type {LoadSceneResult} from "../editorProtocol";
import type {DroppedLink} from "./subtreeLinks";

export const SCENE_FILE_NAME = "scene.json";
export const MAX_LISTED_REPORT_PATHS = 3;

interface CountedPhrase {
    readonly one: string;
    readonly many: string;
}

const ENTITIES: CountedPhrase = {one: "entity", many: "entities"};
const DANGLING_SAVED: CountedPhrase = {one: "dangling reference saved as null", many: "dangling references saved as null"};
const UNSAVED_ASSETS: CountedPhrase = {one: "asset without a file saved as null", many: "assets without a file saved as null"};
const DANGLING_LOADED: CountedPhrase = {one: "dangling reference loaded as null", many: "dangling references loaded as null"};
const DROPPED_COMPONENTS: CountedPhrase = {one: "dropped component", many: "dropped components"};
const LINKS_OUT_OF_SCENE: CountedPhrase = {one: "link to an entity that is not in this scene", many: "links to entities that are not in this scene"};

function counted(count: number, phrase: CountedPhrase): string {
    return `${count} ${count === 1 ? phrase.one : phrase.many}`;
}

function listedPaths(paths: readonly string[]): string {
    const listed = paths.slice(0, MAX_LISTED_REPORT_PATHS).join(", ");
    const more = paths.length - MAX_LISTED_REPORT_PATHS;
    return more > 0 ? `${listed} and ${more} more` : listed;
}

function skippedText(skipped: readonly SkippedComponentType[]): string[] {
    if (skipped.length === 0) return [];
    return [`skipped ${skipped.map(type => `${type.typeName} (${counted(type.entityCount, ENTITIES)})`).join(", ")}`];
}

function pathsText(paths: readonly string[], phrase: CountedPhrase): string[] {
    return paths.length === 0 ? [] : [`${counted(paths.length, phrase)}: ${listedPaths(paths)}`];
}

function withWarnings(summary: string, warnings: readonly string[]): string {
    return warnings.length === 0 ? summary : `${summary}; ${warnings.join("; ")}`;
}

export function sceneSaveStatus(report: SceneSaveReport, fileName: string = SCENE_FILE_NAME): string {
    return withWarnings(`Saved ${fileName}`, [
        ...skippedText(report.skippedComponentTypes),
        ...pathsText(report.danglingEntityRefs, DANGLING_SAVED),
        ...pathsText(report.unsavedAssets, UNSAVED_ASSETS),
    ]);
}

export function sceneLoadStatus(result: LoadSceneResult): string {
    const report: SceneLoadReport = result.report;
    return withWarnings(`Loaded ${counted(result.entityCount, ENTITIES)}`, [
        ...skippedText(report.skippedComponentTypes),
        ...pathsText(report.danglingEntityRefs, DANGLING_LOADED),
        ...pathsText(report.droppedComponents, DROPPED_COMPONENTS),
    ]);
}

function withoutRepeats(names: readonly string[]): string {
    return [...new Set(names)].join(", ");
}

export function droppedLinksStatus(dropped: readonly DroppedLink[]): string {
    const componentNames = dropped.filter(link => link.dropsComponent).map(link => link.typeName);
    return withWarnings(
        `Pasted without ${counted(dropped.length, LINKS_OUT_OF_SCENE)}: ${withoutRepeats(dropped.map(link => `${link.typeName}.${link.key}`))}`,
        componentNames.length === 0 ? [] : [`left out too, as it needs that link: ${withoutRepeats(componentNames)}`],
    );
}
