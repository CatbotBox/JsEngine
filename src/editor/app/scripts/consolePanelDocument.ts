import type {SceneDocument, SchemaEntry} from "@jsengine/engine/scene";
import {appPanelDocument} from "./appPanelDocument";
import {EditorAppConsole, EditorAppConsoleClear, EditorAppConsoleCollapse, EditorAppConsoleLevelToggle, EditorAppConsoleRowPart, EditorAppConsoleSearch} from "./components";

export const CONSOLE_SCHEMAS: readonly SchemaEntry[] = [
    {kind: "component", ctor: EditorAppConsole, name: "EditorAppConsole", fields: []},
    {kind: "component", ctor: EditorAppConsoleRowPart, name: "EditorAppConsoleRowPart", fields: [{key: "part", kind: "string", nullable: false}]},
    {kind: "component", ctor: EditorAppConsoleLevelToggle, name: "EditorAppConsoleLevelToggle", fields: [{key: "level", kind: "string", nullable: false}]},
    {kind: "component", ctor: EditorAppConsoleCollapse, name: "EditorAppConsoleCollapse", fields: []},
    {kind: "component", ctor: EditorAppConsoleSearch, name: "EditorAppConsoleSearch", fields: []},
    {kind: "component", ctor: EditorAppConsoleClear, name: "EditorAppConsoleClear", fields: []},
];

const CONSOLE_PANEL_NAME = "consolePanel";

export function consolePanelDocument(): SceneDocument {
    return appPanelDocument(CONSOLE_PANEL_NAME);
}
