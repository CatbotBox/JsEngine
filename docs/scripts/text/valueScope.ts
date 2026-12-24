import {isSpriteAnimationFile} from "@jsengine/engine/animation";
import type {MarkdownCode} from "@jsengine/engine/markdown";
import {PREFAB_FILE_SUFFIX} from "@jsengine/engine/scene";
import type {CodeMarker} from "./codeMarker";
import {CLIP_OWNER} from "./exampleMarker";
import type {LiveName} from "./exampleMarker";
import {ownersInCode, topTextIn} from "./liveCode";

export interface ShownClip {
    readonly file: string;
    readonly name: string;
}

export interface ValueScope {
    readonly owners: readonly string[];
    readonly writes: "everything" | "notOverridden";
    readonly clip?: ShownClip;
}

const CLIP_NAME_KEY = "name";

export function scopeOfName({owner}: LiveName): ValueScope {
    return {owners: [owner], writes: "everything"};
}

function clipScope(file: string, {language, text}: MarkdownCode): ValueScope {
    const name = isSpriteAnimationFile(file) ? topTextIn(language, text, CLIP_NAME_KEY) : undefined;
    return {owners: [], writes: "everything", ...name === undefined ? {} : {clip: {file, name}}};
}

export function scopeOfCode({file}: Pick<CodeMarker, "file">, code: MarkdownCode, name: LiveName): ValueScope {
    if (name.owner === CLIP_OWNER) return clipScope(file, code);
    const owners = ownersInCode(code.language, code.text);
    return {owners: owners.length === 0 ? [name.owner] : owners, writes: file.endsWith(PREFAB_FILE_SUFFIX) ? "notOverridden" : "everything"};
}
