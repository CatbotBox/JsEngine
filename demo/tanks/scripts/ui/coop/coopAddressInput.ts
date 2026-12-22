import type {World} from "@jsengine/engine/core";
import type {Input} from "@jsengine/engine/input";
import {UiTextField} from "@jsengine/engine/ui";
import type {ProjectInputActions} from "../../../generated/inputActions";
import type {CoopMenuConfig} from "../../../generated/config";
import {NEXT_CHOICE, NO_RECENT_ADDRESS, PREVIOUS_CHOICE, steppedRecentIndex, withCharacterAdded, withLastCharacterRemoved, withLastCharacterStepped} from "./addressPicker";
import {joinTargetOf} from "./joinAddress";
import type {JoinTarget} from "./joinAddress";
import {rememberJoinAttempt, savedJoinAddresses} from "./recentAddresses";
import type {CoopMenuParts} from "./coopMenuParts";

const NO_TEXT = "";
const NO_STEP = 0;

function recentStepOf(input: Input, actions: ProjectInputActions): number {
    if (input.actionPressed(actions.recentAddressNext)) return NEXT_CHOICE;
    if (input.actionPressed(actions.recentAddressPrevious)) return PREVIOUS_CHOICE;
    return NO_STEP;
}

export class CoopAddressInput {
    private _recent: readonly string[] = [];
    private _recentIndex = NO_RECENT_ADDRESS;
    private _problem = NO_TEXT;
    private _seenText = NO_TEXT;

    public get recent(): readonly string[] {
        return this._recent;
    }

    public get problem(): string {
        return this._problem;
    }

    public begin(world: World, parts: CoopMenuParts): void {
        const saved = savedJoinAddresses(world);
        this._recent = saved.recent;
        this._recentIndex = NO_RECENT_ADDRESS;
        this._problem = NO_TEXT;
        this.write(world, parts, saved.last);
    }

    public follow(world: World, parts: CoopMenuParts): void {
        const text = this.fieldOf(world, parts)?.text ?? NO_TEXT;
        if (text === this._seenText) return;
        this._seenText = text;
        this._problem = NO_TEXT;
    }

    public padChanges(world: World, parts: CoopMenuParts, input: Input, actions: ProjectInputActions, characters: string): boolean {
        const field = this.fieldOf(world, parts);
        if (field === undefined) return false;
        const text = this.paddedText(field, input, actions, characters);
        if (text === field.text) return false;
        field.text = text;
        return true;
    }

    public submit(world: World, parts: CoopMenuParts, menu: CoopMenuConfig): JoinTarget | undefined {
        const check = joinTargetOf(this.fieldOf(world, parts)?.text ?? NO_TEXT, menu.defaultPort);
        const target = check.target;
        if (target === undefined) {
            this._problem = check.problem;
            return undefined;
        }
        rememberJoinAttempt(world, target.address);
        this.write(world, parts, target.address);
        return target;
    }

    private paddedText(field: UiTextField, input: Input, actions: ProjectInputActions, characters: string): string {
        const text = field.text;
        if (input.actionPressed(actions.addressCharacterNext)) return withLastCharacterStepped(text, characters, NEXT_CHOICE);
        if (input.actionPressed(actions.addressCharacterPrevious)) return withLastCharacterStepped(text, characters, PREVIOUS_CHOICE);
        if (input.actionPressed(actions.addressCharacterAdd)) return withCharacterAdded(text, characters, field.maxLength);
        if (input.actionPressed(actions.addressCharacterRemove)) return withLastCharacterRemoved(text);
        const step = recentStepOf(input, actions);
        if (step === NO_STEP) return text;
        this._recentIndex = steppedRecentIndex(this._recentIndex, this._recent.length, step);
        return this._recent[this._recentIndex] ?? text;
    }

    private write(world: World, parts: CoopMenuParts, text: string): void {
        const field = this.fieldOf(world, parts);
        if (field !== undefined && field.text !== text) field.text = text;
        this._seenText = text;
    }

    private fieldOf(world: World, parts: CoopMenuParts): UiTextField | undefined {
        return world.entityManager.getComponent<UiTextField>(parts.address, UiTextField);
    }
}
