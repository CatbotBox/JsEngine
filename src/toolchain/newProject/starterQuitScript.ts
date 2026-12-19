import {ACTIONS_FIELD, INPUT_ACTION_IMPORTS, RESOLVE_ACTIONS, SYSTEM_GROUP} from "./starterScripts";

export const QUIT_SCRIPT_FILE = "scripts/quit.ts";

const QUIT_SYSTEM_NAME = "QuitSystem";

const QUIT_SCRIPT_LINES: readonly string[] = [
    `import {${SYSTEM_GROUP}, System} from "@jsengine/engine/core";`,
    `import {Input} from "@jsengine/engine/input";`,
    ...INPUT_ACTION_IMPORTS,
    "",
    `export class ${QUIT_SYSTEM_NAME} extends System {`,
    `    ${ACTIONS_FIELD}`,
    "",
    "    protected override systemGroup() {",
    `        return ${SYSTEM_GROUP};`,
    "    }",
    "",
    "    protected onCreate(): void {",
    `        ${RESOLVE_ACTIONS}`,
    "    }",
    "",
    "    onUpdate(): void {",
    "        if (this.world.resources.get(Input).actionPressed(this._actions.quit)) this.world.requestQuit();",
    "    }",
    "}",
    "",
];

export function quitScriptText(): string {
    return QUIT_SCRIPT_LINES.join("\n");
}
