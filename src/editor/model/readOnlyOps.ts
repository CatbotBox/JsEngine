import type {EditorOp} from "../editorProtocol";

const READ_ONLY_OPS: ReadonlySet<EditorOp> = new Set<EditorOp>([
    "describeSchemas", "listEntities", "getEntity", "getField", "serializeEntities", "captureEntities", "getPrefabOverrides", "getEntitySystems", "listSystems", "getSystem",
    "pickEntities", "setEditorCamera", "getViewInfo", "pickUiNodes", "getUiViewInfo", "setSelection", "exportSnapshot", "describeAssetTypes", "getTickStats", "getResource", "listSettings",
    "defaultResourceFields", "getNetworkStats", "setBlueprintDebug", "clearBlueprintDebug",
]);

export function isReadOnlyOp(op: EditorOp): boolean {
    return READ_ONLY_OPS.has(op);
}
