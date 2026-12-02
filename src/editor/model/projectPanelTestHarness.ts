import type {EditorEvent} from "../editorProtocol";
import {noPreviewAudioContext} from "./audioClipPreview";
import {editorSessionOf} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {FakeEditorWorld} from "./fakeEditorWorld";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {MemoryProjectTree} from "./memoryProjectTree";
import {ProjectPanel} from "./projectPanel";

const PROJECT = {name: "Panel fixture", startScene: "scenes/main.scene.json"};
const ROOT_LABEL = "fixture";
const NO_REBUILDS = false;
const NO_EVENTS = {onEvent: (_listener: (event: EditorEvent) => void) => () => undefined};

export interface ProjectPanelFixture {
    readonly files: MemoryProjectTree;
    readonly prompts: RecordingEditorPrompts;
    readonly workspace: EditorWorkspace;
    readonly panel: ProjectPanel;
}

export async function projectPanelFixture(texts: Readonly<Record<string, string>>, directories: readonly string[] = []): Promise<ProjectPanelFixture> {
    const files = new MemoryProjectTree(ROOT_LABEL);
    for (const [path, text] of Object.entries(texts)) await files.write(path, text);
    for (const directory of directories) await files.makeDirectory(directory);
    files.log.length = 0;
    const prompts = new RecordingEditorPrompts();
    const session = editorSessionOf({client: new FakeEditorWorld().client, events: NO_EVENTS}, {files, project: PROJECT});
    const workspace = new EditorWorkspace(session, {storage: new MemoryEditorStorage(), prompts, createPreviewAudioContext: noPreviewAudioContext});
    const panel = new ProjectPanel(workspace, {prompts, rebuildsOnCodeChange: NO_REBUILDS});
    panel.bind();
    await panel.reload();
    return {files, prompts, workspace, panel};
}
