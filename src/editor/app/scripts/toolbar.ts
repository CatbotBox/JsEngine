import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiButton, UiEvents, UiInteractable, UiText, UiTooltip} from "@jsengine/engine/ui";
import type {RegisteredCommand} from "../../model/commandRegistry";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {commandTitle} from "../../model/toolbarTexts";
import {EditorAppCommandButton, EditorAppPlayState} from "./components";
import type {EditorAppCommands} from "./editorAppCommands";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {toolbarHintOf, toolbarTextOf} from "./toolbarLooks";

export interface ToolbarButtonLook {
    readonly label: string;
    readonly disabled: boolean;
    readonly checked: boolean;
    readonly tooltip: string;
}

const UNCHECKED_BACKGROUND = TextColor.DEFAULT;
const INCLUDE_DISABLED = true;
const ALSO_DISABLED = {includeDisabled: INCLUDE_DISABLED};
const EVERY_BUTTON = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const CLICKABLE_BUTTONS = {includeEntity: true as const};
const BUTTON_COMMANDS = {read: {command: EditorAppCommandButton}};
const BUTTON_LOOKS = {read: {command: EditorAppCommandButton}, write: {button: UiButton, text: UiText, interactable: UiInteractable}};
const STATE_TEXTS = {write: {text: UiText}};

function registeredCommand(commands: EditorAppCommands, id: string): RegisteredCommand {
    const command = commands.registry.get(id);
    if (command === undefined) throw new Error(`EditorAppCommandButton names "${id}", which is not a registered editor command`);
    return command;
}

export function toolbarButtonLook(commands: EditorAppCommands, id: string, workspaceOrNone: EditorWorkspace | undefined): ToolbarButtonLook {
    const state = registeredCommand(commands, id).stateAlone();
    return {label: toolbarTextOf(id, state, workspaceOrNone), disabled: !state.enabled, checked: state.checked === true, tooltip: commandTitle(state, toolbarHintOf(id))};
}

export class EditorAppToolbarSystem extends System {
    private readonly _buttons = this.createEntityQuery([EditorAppCommandButton, UiButton, UiText, UiInteractable]);
    private readonly _states = this.createEntityQuery([EditorAppPlayState, UiText]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._buttons);
        this.requireAnyForUpdate(this._states);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const commands = project.commands;
        const events = this.world.resources.tryGet(UiEvents);
        if (events !== undefined) {
            this._buttons.stream(BUTTON_COMMANDS, CLICKABLE_BUTTONS).consume(({entity, command}) => {
                if (events.clicked(entity)) registeredCommand(commands, command.command).runAlone();
            });
        }
        project.play.refreshTicks(this.world.time.deltaTimeMs);
        const workspace = project.workspace;
        const checkedBackground = editorAppLookOf(this.world).toolbarChecked;
        this._buttons.stream(BUTTON_LOOKS, EVERY_BUTTON).consume(({entity, command, button, text, interactable}) =>
            this.applyLook(entity, toolbarButtonLook(commands, command.command, workspace), checkedBackground, button, text, interactable) ? undefined : Unchanged);
        const stateText = project.play.stateText;
        this._states.stream(STATE_TEXTS, ALSO_DISABLED).consume(({text}) => {
            if (text.text === stateText) return Unchanged;
            text.text = stateText;
            return undefined;
        });
    }

    private applyLook(entity: Entity, look: ToolbarButtonLook, checkedBackground: TextColor, button: UiButton, text: UiText, interactable: UiInteractable): boolean {
        const tooltip = this.entityManager.getComponent<UiTooltip>(entity, UiTooltip);
        if (tooltip !== undefined && tooltip.text !== look.tooltip) tooltip.text = look.tooltip;
        const background = look.checked ? checkedBackground : UNCHECKED_BACKGROUND;
        if (text.text === look.label && interactable.disabled === look.disabled && button.background === background) return false;
        text.text = look.label;
        interactable.disabled = look.disabled;
        button.background = background;
        return true;
    }
}
