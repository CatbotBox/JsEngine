import {Children, Parent} from "@jsengine/engine/translation";
import type {Component, Entity, EntityCommandBuffer} from "@jsengine/engine/core";
import type {EditorEntitySummary} from "../../editorProtocol";
import type {ComponentCommands} from "../../model/componentCommands";
import type {CurveFileReading} from "../../model/curveFiles";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {ImageFieldTarget} from "../../model/imageExtraction";
import type {FileReadings} from "./fileReadings";

export interface InspectorServices {
    entityChoices(): readonly EditorEntitySummary[];

    assetChoices(assetType: string): Promise<readonly string[]>;

    assetFileSuffixes(assetType: string): readonly string[] | undefined;

    animationClipNames(path: string): Promise<readonly string[] | undefined>;

    curveFile(path: string): CurveFileReading;

    openProjectFile(path: string): void;

    isDataAssetType(assetType: string): boolean;

    openDataAsset(path: string): void;

    createDataAsset(assetType: string): Promise<string | undefined>;

    pickEntity(): Promise<Entity | undefined>;

    readonly extractInlineImageOrNone: ((target: ImageFieldTarget) => void) | undefined;

    foldoutOpen(path: string, openByDefault: boolean): boolean;

    trackFoldout(foldout: Entity, path: string): void;

    spawnUnder(parent: Entity, name: string, components: readonly Component[]): Entity;

    adopt(parent: Entity, children: readonly Entity[]): void;

    discard(entity: Entity): void;

    reportError(error: unknown): void;
}

export interface FoldoutStates {
    readonly openPaths: Map<string, boolean>;
    readonly nestedFoldouts: Map<Entity, string>;
}

function extractionOf(workspace: EditorWorkspace, componentCommandsOrNone: ComponentCommands | undefined): ((target: ImageFieldTarget) => void) | undefined {
    const extract = componentCommandsOrNone?.extractImage;
    if (extract === undefined) return undefined;
    return target => {
        if (extract.runWith(target)) return;
        const reason = extract.stateOf(target).reason;
        if (reason !== undefined) workspace.notice("warn", reason);
    };
}

export function workspaceInspectorServices(workspace: EditorWorkspace, buffer: EntityCommandBuffer, files: FileReadings, foldouts: FoldoutStates, componentCommandsOrNone?: ComponentCommands): InspectorServices {
    return {
        entityChoices: () => workspace.entities,
        assetChoices: assetType => workspace.assetChoices(assetType),
        assetFileSuffixes: assetType => workspace.assetTypes.get(assetType)?.fileSuffixes,
        animationClipNames: path => files.clipNames.names(path),
        curveFile: path => files.curves.reading(path),
        openProjectFile: path => void workspace.openProjectFile(path),
        isDataAssetType: assetType => workspace.assetTypes.get(assetType)?.dataAsset === true,
        openDataAsset: path => workspace.openDataAsset(path),
        createDataAsset: assetType => workspace.askAndCreateDataAsset(assetType),
        pickEntity: () => workspace.pickEntity(),
        extractInlineImageOrNone: extractionOf(workspace, componentCommandsOrNone),
        foldoutOpen: (path, openByDefault) => foldouts.openPaths.get(path) ?? openByDefault,
        trackFoldout: (foldout, path) => void foldouts.nestedFoldouts.set(foldout, path),
        spawnUnder: (parent, name, components) => buffer.createEntity(name, [new Parent(parent), ...components]),
        adopt: (parent, children) => buffer.addComponents(parent, [new Children(...children)]),
        discard: entity => buffer.destroyEntity(entity),
        reportError: error => workspace.reportError(error),
    };
}
