import type {DecodedImage} from "../../engine/assets/image/decodedImage";
import {errorText} from "../../engine/debugging/errorText";
import {parseSceneDocument} from "../../engine/scene/sceneDocument";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {groupOutline, outlineCode} from "./codeOutline";
import type {OutlineGroup} from "./codeOutline";
import {formatFileSize} from "./fileFacts";
import type {FileFact} from "./fileFacts";
import {documentRootCount} from "./prefabInstancePaths";
import {projectFileKind} from "./projectFiles";
import type {ProjectFileKind} from "./projectFiles";
import {decodeProjectImage} from "./projectImages";

export type FileContents =
    | {readonly kind: "nothing"}
    | {readonly kind: "message", readonly text: string}
    | {readonly kind: "facts", readonly facts: readonly FileFact[]}
    | {readonly kind: "image", readonly image: DecodedImage}
    | {readonly kind: "outline", readonly groups: readonly OutlineGroup[]}
    | {readonly kind: "excerpt", readonly lines: readonly string[]};

export const NO_OUTLINE_TEXT = "No components, systems, resources or exports found.";
export const LOADING_CONTENTS: FileContents = {kind: "message", text: "Loading…"};

const NOTHING: FileContents = {kind: "nothing"};
const BYTES_PER_KILOBYTE = 1024;
const MAX_IMAGE_BYTES = 16 * BYTES_PER_KILOBYTE * BYTES_PER_KILOBYTE;
const MAX_CODE_BYTES = 2 * BYTES_PER_KILOBYTE * BYTES_PER_KILOBYTE;
const MAX_EXCERPT_BYTES = 64 * BYTES_PER_KILOBYTE;
const MAX_SHOWN_BYTES: Partial<Record<ProjectFileKind, number>> = {
    image: MAX_IMAGE_BYTES,
    pattern: MAX_IMAGE_BYTES,
    code: MAX_CODE_BYTES,
    dataAsset: MAX_EXCERPT_BYTES,
    other: MAX_EXCERPT_BYTES,
};
const EXCERPT_LINES = 12;
const NUL_CHARACTER = "\u0000";
const LINE_BREAK = /\r?\n/;

function excerptOf(text: string): FileContents {
    return text.includes(NUL_CHARACTER) ? NOTHING : {kind: "excerpt", lines: text.split(LINE_BREAK).slice(0, EXCERPT_LINES)};
}

function outlineOf(source: string): FileContents {
    const groups = groupOutline(outlineCode(source));
    return groups.length === 0 ? {kind: "message", text: NO_OUTLINE_TEXT} : {kind: "outline", groups};
}

async function contentsOf(files: ProjectFileSystem, path: string): Promise<FileContents> {
    switch (projectFileKind(path)) {
        case "image":
        case "pattern": {
            const image = decodeProjectImage(path, await files.read(path));
            return image === undefined ? NOTHING : {kind: "image", image};
        }
        case "code":
            return outlineOf(await files.readText(path));
        case "scene":
        case "prefab": {
            const document = parseSceneDocument(await files.readText(path), path);
            return {kind: "facts", facts: [["Entities", String(document.entities.length)], ["Root entities", String(documentRootCount(document))]]};
        }
        case "dataAsset":
        case "other":
            return excerptOf(await files.readText(path));
        default:
            return NOTHING;
    }
}

export async function readFileContents(files: ProjectFileSystem, path: string): Promise<FileContents> {
    try {
        return await contentsOf(files, path);
    } catch (error) {
        return {kind: "message", text: errorText(error)};
    }
}

export function tooLargeToShow(path: string, sizeBytes: number): FileContents | undefined {
    const limit = MAX_SHOWN_BYTES[projectFileKind(path)];
    return limit === undefined || sizeBytes <= limit ? undefined : {kind: "message", text: `Larger than ${formatFileSize(limit)}, so its contents are not shown.`};
}
