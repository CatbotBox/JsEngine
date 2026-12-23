import type {SchemaEntry} from "@jsengine/engine/scene";
import {EditorAppBlueprintDetails} from "./blueprintComponents";
import {EditorAppFileInspector} from "./fileInspectorComponents";
import * as inspectorComponents from "./inspectorComponents";
import * as systemsComponents from "./systemsComponents";

export const INSPECTOR_PANEL_NAME = "inspectorPanel";

export const INSPECTOR_PANEL_SCHEMAS: readonly SchemaEntry[] = [...Object.values(inspectorComponents), ...Object.values(systemsComponents), EditorAppBlueprintDetails, EditorAppFileInspector]
    .map((ctor): SchemaEntry => ({kind: "component", ctor, name: ctor.name, fields: []}));
