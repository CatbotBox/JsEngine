import type {Command} from "./commandRegistry";
import {EDITOR_TOOLS} from "./editorTools";
import type {EditorTool} from "./editorTools";
import {handleRotationProblem, withHandlePositionToggled, withHandleRotationToggled} from "./handleModes";
import {recordOf} from "./recordOf";
import {SNAP_KIND_LABELS, snapStepChoices, snapStepText} from "./snapSteps";
import type {SnapStepChoice} from "./snapSteps";
import {paintProblem} from "./tilePaint";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface ToolCommands {
    readonly tools: Readonly<Record<EditorTool, Command<void>>>;
    readonly handlePosition: Command<void>;
    readonly handleRotation: Command<void>;
    readonly snap: Command<void>;
    readonly snapStep: Command<SnapStepChoice>;
}

export interface ToolCommandHooks {
    capturesKeys(): boolean;

    selectionRotated(): boolean;
}

export const TOOLS_CATEGORY = "Tools";
export const SNAP_CATEGORY = "Snap";
export const TOOL_LABELS: Readonly<Record<EditorTool, string>> = {hand: "Hand", move: "Move", rotate: "Rotate", scale: "Scale", paint: "Paint"};

const TOOL_SHORTCUTS: Readonly<Record<EditorTool, string>> = {hand: "Q", move: "W", rotate: "E", scale: "R", paint: "B"};

export function registerToolCommands(scope: WorkspaceCommandScope, hooks: ToolCommandHooks): ToolCommands {
    const registry = scope.registry;
    return {
        tools: recordOf(EDITOR_TOOLS, tool => scope.action(`tools.${tool}`, TOOLS_CATEGORY, TOOL_LABELS[tool], workspace => workspace.setTool(tool), {
            shortcuts: [TOOL_SHORTCUTS[tool]],
            checked: () => scope.workspaceOrNone()?.tool === tool,
            yieldsKey: () => hooks.capturesKeys(),
            ...tool === "paint" ? {disabledReason: scope.whenOpen(paintProblem)} : {},
        })),
        handlePosition: scope.action("tools.togglePivotCenter", TOOLS_CATEGORY, "Toggle Pivot/Center", workspace => workspace.setHandleModes(withHandlePositionToggled(workspace.handleModes))),
        handleRotation: scope.action("tools.toggleLocalGlobal", TOOLS_CATEGORY, "Toggle Local/Global Handles", workspace => workspace.setHandleModes(withHandleRotationToggled(workspace.handleModes)), {
            disabledReason: scope.whenOpen(workspace => handleRotationProblem(workspace.tool, hooks.selectionRotated())),
        }),
        snap: scope.action("tools.toggleSnap", SNAP_CATEGORY, "Snap", workspace => workspace.setSnapEnabled(!workspace.snapEnabled), {
            checked: () => scope.workspaceOrNone()?.snapEnabled === true,
        }),
        snapStep: registry.addTargeted<SnapStepChoice>({
            id: "tools.snapStep", category: SNAP_CATEGORY, label: "Snap Step",
            labelFor: choice => `${SNAP_KIND_LABELS[choice.kind]} step ${snapStepText(choice)}`,
            choices: snapStepChoices,
            checked: choice => scope.workspaceOrNone()?.snapSteps[choice.kind] === choice.step,
            disabledReason: () => scope.sessionProblem(),
            run: choice => scope.workspace().setSnapStep(choice),
        }),
    };
}
