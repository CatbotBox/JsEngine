import type {EditorOp} from "../editorProtocol";

const READ_ONLY_OPS: ReadonlySet<EditorOp> = new Set<EditorOp>([
    "describeSchemas", "listEntities", "listEntityChanges", "getEntity", "getField", "serializeEntities", "captureEntities", "getPrefabOverrides", "checkPrefabInstances", "getEntitySystems", "listSystems", "getSystem",
    "pickEntities", "setEditorCamera", "getViewInfo", "pickUiNodes", "getUiViewInfo", "setSelection", "setOthersSelection", "exportSnapshot", "readScene", "describeAssetTypes", "getTickStats", "getResource", "listSettings",
    "defaultComponentFields", "defaultResourceFields", "getNetworkStats", "setBlueprintDebug", "clearBlueprintDebug", "controlEmitterPreview", "getConnectedTiles", "getTilePalette",
]);

const SCENE_EDIT_OPS: ReadonlySet<EditorOp> = new Set<EditorOp>([
    "setField", "setFields", "paintTiles", "addComponent", "removeComponent", "createEntity", "destroyEntity", "setEnabled", "renameEntity", "setParent", "instantiateEntities",
    "revertPrefabInstance", "applyPrefabInstance", "setResourceField", "addResource", "removeResource",
]);

const LONG_OPS: ReadonlySet<EditorOp> = new Set<EditorOp>(["loadScene", "importSnapshot", "setMode", "updatePrefabInstances", "instantiateEntities", "reloadDataAsset", "reloadPrefab"]);

export function isReadOnlyOp(op: EditorOp): boolean {
    return READ_ONLY_OPS.has(op);
}

export function isSceneEditOp(op: EditorOp): boolean {
    return SCENE_EDIT_OPS.has(op);
}

export function isLongOp(op: EditorOp): boolean {
    return LONG_OPS.has(op);
}
