import type {EditorAppProject} from "./editorAppProject";
import {closeEditorAppProject} from "./projectClosing";

export async function openRepairedProject(project: EditorAppProject): Promise<void> {
    const {code, start} = project, id = project.session?.services?.path, {paths = [], active} = code.documents ?? {}, caret = active?.editing.caret;
    code.repaired = false;
    if (id === undefined || start === undefined) return;
    await closeEditorAppProject(project);
    await start.open(id, project.opener);
    code.bind(project.workspace);
    for (const path of paths) await code.documents?.open(path);
    if (active === undefined) return;
    code.show(active.path);
    if (caret !== undefined) code.active?.editing.placeCaretAt(caret, false);
}
