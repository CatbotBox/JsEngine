import {readFileSync, writeFileSync} from "fs";
import {join} from "path";
import {isSpriteAnimationFile, migrateSpriteAnimationJson, parseSpriteAnimationFile, spriteAnimationFileText} from "../engine/animation/spriteAnimationFile";
import {isTextAnimationFile, migrateTextAnimationJson, parseTextAnimationFile, textAnimationFileText} from "../engine/animation/textAnimationFile";
import {easeCurveFileText, isEaseCurveFile, migrateEaseCurveJson, parseEaseCurveFile} from "../engine/animation/easeCurveFile";
import {isSpritePatternFile, migrateSpritePatternJson, parseSpritePatternFile, spritePatternFileText} from "../engine/rendering/2d/spritePatternFile";
import {isSpriteImageSidecarFile, migrateSpriteImageSidecarJson, parseSpriteImageSidecar, spriteImageSidecarText} from "../engine/rendering/2d/spriteImageSidecar";
import {audioClipSidecarText, isAudioClipSidecarFile, migrateAudioClipSidecarJson, parseAudioClipSidecar} from "../engine/audio/audioClipSidecar";
import {blueprintJsonText, isBlueprintFile, migrateBlueprintJson, parseBlueprintFile} from "../engine/blueprints/blueprintFile";
import {
    COMPONENTS_MOVED_TO_RESOURCES,
    dataAssetDocumentText,
    migrateDataAssetJson,
    migrateSceneJson,
    parseDataAssetDocument,
    parseSceneDocument,
    sceneDocumentText,
    sceneJsonEquals,
} from "../engine/scene";
import type {SceneJsonObject, SceneJsonValue} from "../engine/scene";
import {CliError} from "./cliArguments";
import {withLineBreaksOf} from "./documentLineBreaks";
import {displayPath} from "./project";
import {documentPathsUnder, isSceneOrPrefab, isVersionedProjectFile} from "./projectDocuments";

export interface MigratedDocument {
    readonly path: string;
    readonly fromVersion: number;
    readonly toVersion: number;
    readonly text: string;
}

interface VersionedFileKind {
    migrate(source: unknown, path: string): SceneJsonObject;
    validate(migrated: SceneJsonObject, path: string): void;
    text(migrated: SceneJsonObject): string;
}

function sceneFilesMoving(movedComponentTypeNames: readonly string[]): VersionedFileKind {
    return {
        migrate: (source, path) => migrateSceneJson(source, path, movedComponentTypeNames),
        validate: (migrated, path) => void parseSceneDocument(migrated, path),
        text: sceneDocumentText,
    };
}

const DATA_ASSET_FILES: VersionedFileKind = {
    migrate: migrateDataAssetJson,
    validate: (migrated, path) => void parseDataAssetDocument(migrated, path),
    text: dataAssetDocumentText,
};

const AUDIO_CLIP_SIDECAR_FILES: VersionedFileKind = {
    migrate: migrateAudioClipSidecarJson,
    validate: (migrated, path) => void parseAudioClipSidecar(migrated, path),
    text: audioClipSidecarText,
};

const SPRITE_IMAGE_SIDECAR_FILES: VersionedFileKind = {
    migrate: migrateSpriteImageSidecarJson,
    validate: (migrated, path) => void parseSpriteImageSidecar(migrated, path),
    text: spriteImageSidecarText,
};

const EASE_CURVE_FILES: VersionedFileKind = {
    migrate: migrateEaseCurveJson,
    validate: (migrated, path) => void parseEaseCurveFile(migrated, path),
    text: easeCurveFileText,
};

const SPRITE_PATTERN_FILES: VersionedFileKind = {
    migrate: migrateSpritePatternJson,
    validate: (migrated, path) => void parseSpritePatternFile(migrated, path),
    text: spritePatternFileText,
};

const SPRITE_ANIMATION_FILES: VersionedFileKind = {
    migrate: migrateSpriteAnimationJson,
    validate: (migrated, path) => void parseSpriteAnimationFile(migrated, path),
    text: spriteAnimationFileText,
};

const TEXT_ANIMATION_FILES: VersionedFileKind = {
    migrate: migrateTextAnimationJson,
    validate: (migrated, path) => void parseTextAnimationFile(migrated, path),
    text: textAnimationFileText,
};

const BLUEPRINT_FILES: VersionedFileKind = {
    migrate: migrateBlueprintJson,
    validate: (migrated, path) => void parseBlueprintFile(migrated, path),
    text: blueprintJsonText,
};

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function parsedJson(path: string, text: string): unknown {
    try {
        return JSON.parse(text) as unknown;
    } catch (error) {
        throw new Error(`${path} is not valid JSON: ${describeError(error)}`);
    }
}

function fileKindOf(path: string, sceneFiles: VersionedFileKind): VersionedFileKind {
    if (isAudioClipSidecarFile(path)) return AUDIO_CLIP_SIDECAR_FILES;
    if (isSpriteImageSidecarFile(path)) return SPRITE_IMAGE_SIDECAR_FILES;
    if (isEaseCurveFile(path)) return EASE_CURVE_FILES;
    if (isBlueprintFile(path)) return BLUEPRINT_FILES;
    if (isSceneOrPrefab(path)) return sceneFiles;
    if (isSpriteAnimationFile(path)) return SPRITE_ANIMATION_FILES;
    if (isTextAnimationFile(path)) return TEXT_ANIMATION_FILES;
    return isSpritePatternFile(path) ? SPRITE_PATTERN_FILES : DATA_ASSET_FILES;
}

function migratedDocument(path: string, original: string, sceneFiles: VersionedFileKind): MigratedDocument | undefined {
    const source = parsedJson(path, original);
    const kind = fileKindOf(path, sceneFiles);
    const migrated = kind.migrate(source, path);
    const fromVersion = (source as SceneJsonObject).version as number;
    if (migrated.version === fromVersion && sceneJsonEquals(source as SceneJsonValue, migrated)) return undefined;
    kind.validate(migrated, path);
    return {path, fromVersion, toVersion: migrated.version as number, text: withLineBreaksOf(original, kind.text(migrated))};
}

export function pendingMigrations(folder: string, movedComponentTypeNames: readonly string[] = COMPONENTS_MOVED_TO_RESOURCES): MigratedDocument[] {
    const sceneFiles = sceneFilesMoving(movedComponentTypeNames);
    const migrated: MigratedDocument[] = [];
    const problems: string[] = [];
    for (const path of documentPathsUnder(folder, isVersionedProjectFile)) {
        try {
            const document = migratedDocument(path, readFileSync(join(folder, path), "utf8"), sceneFiles);
            if (document !== undefined) migrated.push(document);
        } catch (error) {
            problems.push(describeError(error));
        }
    }
    if (problems.length > 0) throw new CliError(`${displayPath(folder)} has documents that cannot be migrated; fix them and try again`, problems);
    return migrated;
}

export function writeMigrations(folder: string, documents: readonly MigratedDocument[]): void {
    for (const document of documents) writeFileSync(join(folder, document.path), document.text);
}
