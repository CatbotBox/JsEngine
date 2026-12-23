import type {ComponentSchemaRegistry, FieldDecodeContext, FieldEncodeContext} from "../../engine/scene";

function ignore(): void {
}

export function detachedDecodeContext(registry: ComponentSchemaRegistry): FieldDecodeContext {
    return {entityOf: () => undefined, reportDanglingEntity: ignore, fieldTypes: registry};
}

export function detachedEncodeContext(registry: ComponentSchemaRegistry): FieldEncodeContext {
    return {sceneIdOf: () => undefined, reportDanglingEntity: ignore, reportUnsavedAsset: ignore, fieldTypes: registry};
}
