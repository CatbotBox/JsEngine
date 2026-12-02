import {NULL_ENTITY, Resource} from "../../core";
import type {Entity} from "../../core";

export const NOT_STACKED = -1;
export const FOCUS_PENDING = true;
export const FOCUS_SETTLED = false;

export class UiModalStack extends Resource {
    private readonly _modals: Entity[] = [];
    private readonly _returnFocus: Entity[] = [];
    private readonly _openedFocusVisible: boolean[] = [];
    private readonly _focusPending: boolean[] = [];

    public get count(): number {
        return this._modals.length;
    }

    public get topmost(): Entity {
        const modals = this._modals;
        return modals.length === 0 ? NULL_ENTITY : modals[modals.length - 1];
    }

    public modalAt(index: number): Entity {
        return this._modals[index];
    }

    public returnFocusAt(index: number): Entity {
        return this._returnFocus[index];
    }

    public openedFocusVisibleAt(index: number): boolean {
        return this._openedFocusVisible[index];
    }

    public focusPendingAt(index: number): boolean {
        return this._focusPending[index];
    }

    public indexOf(modal: Entity): number {
        return this._modals.indexOf(modal);
    }

    public push(modal: Entity, returnFocus: Entity, openedFocusVisible: boolean, focusPending: boolean): void {
        this._modals.push(modal);
        this._returnFocus.push(returnFocus);
        this._openedFocusVisible.push(openedFocusVisible);
        this._focusPending.push(focusPending);
    }

    public setReturnFocusAt(index: number, returnFocus: Entity): void {
        this._returnFocus[index] = returnFocus;
    }

    public settleFocusAt(index: number): void {
        this._focusPending[index] = FOCUS_SETTLED;
    }

    public removeAt(index: number): void {
        const modals = this._modals, returnFocus = this._returnFocus, openedFocusVisible = this._openedFocusVisible, focusPending = this._focusPending;
        for (let next = index + 1; next < modals.length; next++) {
            modals[next - 1] = modals[next];
            returnFocus[next - 1] = returnFocus[next];
            openedFocusVisible[next - 1] = openedFocusVisible[next];
            focusPending[next - 1] = focusPending[next];
        }
        modals.length--;
        returnFocus.length--;
        openedFocusVisible.length--;
        focusPending.length--;
    }
}
