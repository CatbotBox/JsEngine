import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiButton, UiEvents, UiInteractable, UiText} from "@jsengine/engine/ui";
import {PAUSE_COMMAND_ID, PAUSE_LABEL, PLAY_COMMAND_ID, STEP_COMMAND_ID, STEP_LABEL} from "../../model/playModeRules";
import type {ProjectPlay} from "../../model/projectPlay";
import {EditorAppCommandButton, EditorAppPlayState} from "./components";
import {EditorAppProject} from "./editorAppProject";

export interface PlayButtonLook {
    readonly label: string;
    readonly problem: string | undefined;
    readonly checked: boolean;
}

interface PlayCommand {
    look(play: ProjectPlay): PlayButtonLook;

    run(play: ProjectPlay): Promise<void>;
}

const PLAY_COMMANDS: ReadonlyMap<string, PlayCommand> = new Map([
    [PLAY_COMMAND_ID, {look: play => ({label: play.playLabel, problem: play.playProblem, checked: play.mode !== "edit"}), run: play => play.togglePlay()}],
    [PAUSE_COMMAND_ID, {look: play => ({label: PAUSE_LABEL, problem: play.pauseProblem, checked: play.mode === "paused"}), run: play => play.togglePause()}],
    [STEP_COMMAND_ID, {look: play => ({label: STEP_LABEL, problem: play.stepProblem, checked: false}), run: play => play.step()}],
]);
const CHECKED_BACKGROUND = TextColor.BLUE;
const UNCHECKED_BACKGROUND = TextColor.DEFAULT;
const INCLUDE_DISABLED = true;
const ALSO_DISABLED = {includeDisabled: INCLUDE_DISABLED};
const CLICKABLE_BUTTONS = {includeEntity: true as const};
const BUTTON_COMMANDS = {read: {command: EditorAppCommandButton}};
const BUTTON_LOOKS = {read: {command: EditorAppCommandButton}, write: {button: UiButton, text: UiText, interactable: UiInteractable}};
const STATE_TEXTS = {write: {text: UiText}};

function playCommandNamed(command: string): PlayCommand {
    const found = PLAY_COMMANDS.get(command);
    if (found === undefined) throw new Error(`EditorAppCommandButton names "${command}", which is not one of the play commands ${[...PLAY_COMMANDS.keys()].join(", ")}`);
    return found;
}

export function playButtonLook(command: string, play: ProjectPlay): PlayButtonLook {
    return playCommandNamed(command).look(play);
}

function applyLook(look: PlayButtonLook, button: UiButton, text: UiText, interactable: UiInteractable): boolean {
    const disabled = look.problem !== undefined;
    const background = look.checked ? CHECKED_BACKGROUND : UNCHECKED_BACKGROUND;
    if (text.text === look.label && interactable.disabled === disabled && button.background === background) return false;
    text.text = look.label;
    interactable.disabled = disabled;
    button.background = background;
    return true;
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
        const resources = this.world.resources;
        const play = resources.getOrCreate(EditorAppProject).play;
        const events = resources.tryGet(UiEvents);
        if (events !== undefined) this.runTriggeredCommands(events, play);
        play.refreshTicks(this.world.time.deltaTimeMs);
        this._buttons.stream(BUTTON_LOOKS, ALSO_DISABLED).consume(({command, button, text, interactable}) =>
            applyLook(playButtonLook(command.command, play), button, text, interactable) ? undefined : Unchanged);
        const stateText = play.stateText;
        this._states.stream(STATE_TEXTS, ALSO_DISABLED).consume(({text}) => {
            if (text.text === stateText) return Unchanged;
            text.text = stateText;
            return undefined;
        });
    }

    private runTriggeredCommands(events: UiEvents, play: ProjectPlay): void {
        for (const shortcut of events.of("shortcut")) void PLAY_COMMANDS.get(shortcut.name)?.run(play);
        this._buttons.stream(BUTTON_COMMANDS, CLICKABLE_BUTTONS).consume(({entity, command}) => {
            if (events.clicked(entity)) void playCommandNamed(command.command).run(play);
        });
    }
}
