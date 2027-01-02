import {codePlacesIn} from "../../model/code/codePlaces";
import type {EditorAppProject} from "./editorAppProject";

export function openCodeNamedIn(project: EditorAppProject, text: string): boolean {
    const files = project.projectPanel?.existingPaths(), place = codePlacesIn(text).find(({path}) => files?.has(path) === true);
    if (place === undefined) return false;
    project.code.openAt(place);
    return true;
}
