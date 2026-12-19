import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import type {BlueprintDebugWatch, BlueprintTraceTarget} from "../../model/blueprintDebugWatch";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildSection, detailsRows} from "./blueprintDetailsSections";

export const DEBUG_SECTION_KEY = "debugging";
export const BLUEPRINT_DEBUG_HEADING = "Debugging";
export const BREAKPOINT_KEY = "breakpoint";
export const TRACE_TARGET_KEY = "trace";
export const TRACE_TARGET_NAMES: Readonly<Record<BlueprintTraceTarget, string>> = {firstOwner: "First owner", selected: "Selected entity"};

const TRACE_TYPE_NAME = "blueprint.debug";
const TRACE_FIELD: EditorFieldDescription = {key: TRACE_TARGET_KEY, kind: "enum", enumNames: Object.values(TRACE_TARGET_NAMES)};
const BREAKPOINT_FIELD: EditorFieldDescription = {key: BREAKPOINT_KEY, kind: "boolean"};

export function breakpointTypeName(nodeId: string): string {
    return `blueprint.node.${nodeId}.debug`;
}

function targetNamed(name: unknown): BlueprintTraceTarget | undefined {
    return (Object.keys(TRACE_TARGET_NAMES) as BlueprintTraceTarget[]).find(target => TRACE_TARGET_NAMES[target] === name);
}

export function buildBreakpoint(build: BlueprintDetailsBuild, root: Entity, watch: BlueprintDebugWatch, nodeId: string): Entity {
    const path = build.canvas.editor.path, typeName = breakpointTypeName(nodeId);
    return buildSection(build, root, {key: DEBUG_SECTION_KEY, heading: BLUEPRINT_DEBUG_HEADING, addOrNone: undefined}, content => detailsRows(build, content, typeName, {
        typeName,
        fields: [BREAKPOINT_FIELD],
        valuesOf: () => [watch.hasBreakpoint(path, nodeId)],
        commitOf: () => async (_before, after) => {
            const wanted = after[0];
            if (typeof wanted !== "boolean") return undefined;
            if (wanted !== watch.hasBreakpoint(path, nodeId)) await watch.toggleBreakpoints(path, [nodeId]);
            return [watch.hasBreakpoint(path, nodeId)];
        },
    }));
}

export function buildTraceTarget(build: BlueprintDetailsBuild, root: Entity, watch: BlueprintDebugWatch): Entity {
    const path = build.canvas.editor.path, shownTarget = () => TRACE_TARGET_NAMES[watch.targetOf(path)];
    build.refreshers.push(() => build.form.show(TRACE_TYPE_NAME, TRACE_TARGET_KEY, [shownTarget()]));
    return buildSection(build, root, {key: DEBUG_SECTION_KEY, heading: BLUEPRINT_DEBUG_HEADING, addOrNone: undefined}, content => detailsRows(build, content, TRACE_TYPE_NAME, {
        typeName: TRACE_TYPE_NAME,
        fields: [TRACE_FIELD],
        valuesOf: () => [shownTarget()],
        commitOf: () => async (_before, after) => {
            const target = targetNamed(after[0]);
            if (target === undefined) return undefined;
            await watch.setTarget(path, target);
            return [TRACE_TARGET_NAMES[target]];
        },
    }));
}
