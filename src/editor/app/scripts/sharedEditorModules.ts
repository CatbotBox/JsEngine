import * as core from "@jsengine/engine/core";
import * as input from "@jsengine/engine/input";
import * as rendering from "@jsengine/engine/rendering";
import * as ui from "@jsengine/engine/ui";
import * as uiAudio from "@jsengine/engine/ui/audio";
import * as uiCurve from "@jsengine/engine/ui/curve";
import * as uiTextArea from "@jsengine/engine/ui/textArea";
import {SHARED_EDITOR_MODULES_KEY} from "../../project/editorExtensions";
import type {SharedEditorModules} from "../../project/editorExtensions";

const SHARED_MODULES: SharedEditorModules = {
    "@jsengine/engine/core": core,
    "@jsengine/engine/input": input,
    "@jsengine/engine/rendering": rendering,
    "@jsengine/engine/ui": ui,
    "@jsengine/engine/ui/audio": uiAudio,
    "@jsengine/engine/ui/curve": uiCurve,
    "@jsengine/engine/ui/textArea": uiTextArea,
};

export function shareEditorModules(): void {
    (globalThis as Record<string, unknown>)[SHARED_EDITOR_MODULES_KEY] = SHARED_MODULES;
}
