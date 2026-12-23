import type {InspectorSubject} from "../../model/inspectedSubject";
import type {EditorAppProject} from "./editorAppProject";

const NO_WORKSPACE_SUBJECT: InspectorSubject = "entity";

export function inspectorSubjectOf(project: EditorAppProject): InspectorSubject {
    const workspace = project.workspace;
    if (workspace === undefined) return NO_WORKSPACE_SUBJECT;
    return workspace.inspected.shownWith({
        systemSelected: workspace.selectedSystem !== undefined,
        blueprintShown: project.blueprints.active !== undefined,
        fileInspected: workspace.inspectedFile !== undefined,
    });
}
