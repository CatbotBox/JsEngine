import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import type {BlueprintDebugWatch, BlueprintTraceTarget} from "../../model/blueprintDebugWatch";
import {detailsButton, detailsLine} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";

export const BLUEPRINT_DEBUG_HEADING = "Debugging";
export const ADD_BREAKPOINT_TEXT = "Add Breakpoint";
export const REMOVE_BREAKPOINT_TEXT = "Remove Breakpoint";
export const TRACE_TARGET_KEY = "trace";
export const TRACE_TARGET_NAMES: Readonly<Record<BlueprintTraceTarget, string>> = {firstOwner: "First owner", selected: "Selected entity"};

const TRACE_TYPE_NAME = "blueprint.debug";
const TRACE_FIELD: EditorFieldDescription = {key: TRACE_TARGET_KEY, kind: "enum", enumNames: Object.values(TRACE_TARGET_NAMES)};

function targetNamed(name: unknown): BlueprintTraceTarget | undefined {
    return (Object.keys(TRACE_TARGET_NAMES) as BlueprintTraceTarget[]).find(target => TRACE_TARGET_NAMES[target] === name);
}

export function buildBreakpointButton(build: BlueprintDetailsBuild, root: Entity, watch: BlueprintDebugWatch, nodeId: string): Entity {
    const path = build.canvas.editor.path;
    const label = watch.hasBreakpoint(path, nodeId) ? REMOVE_BREAKPOINT_TEXT : ADD_BREAKPOINT_TEXT;
    return detailsButton(build, root, "breakpoint", label, () => void watch.toggleBreakpoints(path, [nodeId]));
}

export function buildTraceTarget(build: BlueprintDetailsBuild, root: Entity, watch: BlueprintDebugWatch): Entity[] {
    const path = build.canvas.editor.path, shownTarget = () => TRACE_TARGET_NAMES[watch.targetOf(path)];
    const rows = build.builder.rows(root, TRACE_TYPE_NAME, {
        typeName: TRACE_TYPE_NAME,
        fields: [TRACE_FIELD],
        valuesOf: () => [shownTarget()],
        commitOf: () => async (_before, after) => {
            const target = targetNamed(after[0]);
            if (target === undefined) return undefined;
            await watch.setTarget(path, target);
            return [TRACE_TARGET_NAMES[target]];
        },
    });
    build.refreshers.push(() => build.form.show(TRACE_TYPE_NAME, TRACE_TARGET_KEY, [shownTarget()]));
    return [detailsLine(build, root, "debugHeading", BLUEPRINT_DEBUG_HEADING, build.look.note), ...rows];
}
