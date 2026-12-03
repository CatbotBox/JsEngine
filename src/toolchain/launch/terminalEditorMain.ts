import {join} from "path";
import {provideProjectWorldHost} from "../../editor/model/providedProjectWorldHost";
import {TERMINAL_MAIN_FILE} from "../projectLayout";
import {editorAppFolder} from "../projectSites";
import {createTerminalProjectServer, terminalProjectWorldHost} from "./terminalEditorHost";

const EXIT_EVENT = "exit";

function startTerminalEditor(): void {
    const server = createTerminalProjectServer();
    process.once(EXIT_EVENT, () => server.close());
    provideProjectWorldHost(terminalProjectWorldHost(server));
    require(join(editorAppFolder(), TERMINAL_MAIN_FILE));
}

if (require.main === module) startTerminalEditor();
