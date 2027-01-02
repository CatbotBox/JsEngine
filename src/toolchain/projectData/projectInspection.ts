import type {ProjectManifest} from "../../engine/project/projectManifest";
import {BLUEPRINT_FILE_SUFFIX, SCENE_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {declaredTargets, SERVER_TARGET, serverPortOf, serverTargetOf, targetRenderDefaults} from "../../engine/project/projectTargets";
import {DATA_ASSET_FILE_SUFFIX, PREFAB_FILE_SUFFIX} from "../../engine/scene";
import {documentPathsUnder} from "../projectDocuments";
import {textNode} from "./textTree";
import type {Inspection, TextNode} from "./textTree";

interface TargetSummary {
    readonly target: string;
    readonly backend?: string;
    readonly pixelScale?: number;
    readonly port?: number;
}

const NAME_SEPARATOR = ", ";

function targetSummaries(manifest: ProjectManifest): TargetSummary[] {
    const renderTargets = declaredTargets(manifest.targets).map(target => ({target, ...targetRenderDefaults(manifest.targets, target)}));
    const server = serverTargetOf(manifest.targets);
    return server === undefined ? renderTargets : [...renderTargets, {target: SERVER_TARGET, port: serverPortOf(server)}];
}

function targetLine(summary: TargetSummary): string {
    const settings = Object.entries(summary).filter(([key, value]) => key !== "target" && value !== undefined).map(([key, value]) => `${key}=${String(value)}`);
    return [summary.target, ...settings].join(" ");
}

function fileNamesByFolder(paths: readonly string[], suffix: string): TextNode[] {
    const byFolder = new Map<string, string[]>();
    for (const path of paths) {
        const folder = path.slice(0, path.lastIndexOf("/") + 1);
        byFolder.set(folder, [...byFolder.get(folder) ?? [], path.slice(folder.length, -suffix.length)]);
    }
    return [...byFolder].map(([folder, names]) => textNode(`${folder}*${suffix}: ${names.join(NAME_SEPARATOR)}`));
}

function listNode(label: string, items: readonly string[]): TextNode[] {
    return items.length === 0 ? [] : [textNode(label, items.map(item => textNode(item)))];
}

function inlineListNode(label: string, items: readonly string[] | undefined): TextNode[] {
    return items === undefined || items.length === 0 ? [] : [textNode(`${label}: ${items.join(NAME_SEPARATOR)}`)];
}

function valueNode(label: string, value: string | undefined): TextNode[] {
    return value === undefined ? [] : [textNode(`${label}: ${value}`)];
}

function documentsEndingWith(folder: string, suffix: string): string[] {
    return documentPathsUnder(folder, name => name.toLowerCase().endsWith(suffix));
}

export function inspectProject(folder: string, manifest: ProjectManifest): Inspection {
    const resources = manifest.resources ?? [];
    const boundPaths = new Set(resources.map(binding => binding.path));
    const targets = targetSummaries(manifest);
    const documents = {
        scenes: documentsEndingWith(folder, SCENE_FILE_SUFFIX),
        prefabs: documentsEndingWith(folder, PREFAB_FILE_SUFFIX),
        assets: documentsEndingWith(folder, DATA_ASSET_FILE_SUFFIX),
        blueprints: documentsEndingWith(folder, BLUEPRINT_FILE_SUFFIX),
    };
    const json = {
        name: manifest.name,
        entry: manifest.entry,
        startScene: manifest.startScene,
        resources,
        targets,
        systems: manifest.systems,
        schemas: manifest.schemas,
        keep: manifest.keep,
        editorExtensions: manifest.editorExtensions,
        ...documents,
    };
    const nodes = [
        ...valueNode("name", manifest.name),
        ...valueNode("entry", manifest.entry),
        ...valueNode("startScene", manifest.startScene),
        ...listNode("resources", resources.map(binding => `${binding.type} ${binding.path}`)),
        ...inlineListNode("targets", targets.map(targetLine)),
        ...inlineListNode("systems include", manifest.systems?.include),
        ...inlineListNode("systems exclude", manifest.systems?.exclude),
        ...inlineListNode("schemas exclude", manifest.schemas?.exclude),
        ...inlineListNode("keep", manifest.keep),
        ...valueNode("editorExtensions", manifest.editorExtensions),
        ...fileNamesByFolder(documents.scenes, SCENE_FILE_SUFFIX),
        ...fileNamesByFolder(documents.prefabs, PREFAB_FILE_SUFFIX),
        ...fileNamesByFolder(documents.assets.filter(path => !boundPaths.has(path)), DATA_ASSET_FILE_SUFFIX),
        ...fileNamesByFolder(documents.blueprints, BLUEPRINT_FILE_SUFFIX),
    ];
    return {json, nodes};
}
