import type {World} from "../../core";
import type {Input} from "../../input/input";
import type {ResolvedInputActions} from "../../input/inputActionResolution";
import {MENU_ACTION_NAMES} from "../../ui/gameMenu/gameMenu";
import type {UiTextField} from "../../ui/textField/uiTextField";
import {NEXT_CHOICE, NO_RECENT_ADDRESS, PREVIOUS_CHOICE, steppedRecentIndex, withCharacterAdded, withLastCharacterRemoved, withLastCharacterStepped} from "../addressPicker";
import {coopSettingsOf} from "../coopSettings";
import {joinTargetOf} from "../joinAddress";
import type {JoinTarget} from "../joinAddress";
import {rememberJoinAttempt, savedJoinAddresses} from "../recentJoinAddresses";

export const COOP_MENU_ACTION_NAMES = {
    join: MENU_ACTION_NAMES.confirm,
    characterNext: "addressCharacterNext",
    characterPrevious: "addressCharacterPrevious",
    characterAdd: "addressCharacterAdd",
    characterRemove: "addressCharacterRemove",
    recentNext: "recentAddressNext",
    recentPrevious: "recentAddressPrevious",
} as const;

export type CoopMenuActions = ResolvedInputActions<typeof COOP_MENU_ACTION_NAMES>;

const NO_TEXT = "";
const NO_STEP = 0;
const NONE_RECENT: readonly string[] = [];

function recentStepOf(input: Input, actions: CoopMenuActions): number {
    if (input.actionPressed(actions.recentNext)) return NEXT_CHOICE;
    return input.actionPressed(actions.recentPrevious) ? PREVIOUS_CHOICE : NO_STEP;
}

export class CoopAddressEditor {
    private _recent = NONE_RECENT;
    private _recentIndex = NO_RECENT_ADDRESS;
    private _problem = NO_TEXT;
    private _seenText = NO_TEXT;

    public get recent(): readonly string[] {
        return this._recent;
    }

    public get problem(): string {
        return this._problem;
    }

    public begin(world: World, field: UiTextField): void {
        const saved = savedJoinAddresses(world);
        this._recent = saved.recent;
        this._recentIndex = NO_RECENT_ADDRESS;
        this._problem = NO_TEXT;
        this.write(field, saved.last);
    }

    public forgetSolvedProblem(field: UiTextField): void {
        if (field.text !== this._seenText) this._problem = NO_TEXT;
        this._seenText = field.text;
    }

    public editsWithPad(world: World, field: UiTextField, input: Input, actions: CoopMenuActions): boolean {
        const text = this.paddedText(field, input, actions, coopSettingsOf(world).padCharacters);
        if (text === field.text) return false;
        field.text = text;
        return true;
    }

    public submit(world: World, field: UiTextField): JoinTarget | undefined {
        const {target, problem} = joinTargetOf(field.text, coopSettingsOf(world).defaultPort);
        this._problem = target === undefined ? problem : NO_TEXT;
        if (target === undefined) return undefined;
        rememberJoinAttempt(world, target.address);
        this.write(field, target.address);
        return target;
    }

    private paddedText({text, maxLength}: UiTextField, input: Input, actions: CoopMenuActions, characters: string): string {
        if (input.actionPressed(actions.characterNext)) return withLastCharacterStepped(text, characters, NEXT_CHOICE);
        if (input.actionPressed(actions.characterPrevious)) return withLastCharacterStepped(text, characters, PREVIOUS_CHOICE);
        if (input.actionPressed(actions.characterAdd)) return withCharacterAdded(text, characters, maxLength);
        if (input.actionPressed(actions.characterRemove)) return withLastCharacterRemoved(text);
        const step = recentStepOf(input, actions);
        if (step === NO_STEP) return text;
        this._recentIndex = steppedRecentIndex(this._recentIndex, this._recent.length, step);
        return this._recent[this._recentIndex] ?? text;
    }

    private write(field: UiTextField, text: string): void {
        if (field.text !== text) field.text = text;
        this._seenText = text;
    }
}
