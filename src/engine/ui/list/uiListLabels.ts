import {Resource} from "../../core";
import type {Entity} from "../../core";

export interface UiListLabelProvider {
    labelsRowsOf(list: Entity): boolean;
    labelOf(list: Entity, index: number): string;
}

export class UiListLabels extends Resource {
    private _providers: readonly UiListLabelProvider[] = [];

    public get providers(): readonly UiListLabelProvider[] {
        return this._providers;
    }

    public add(provider: UiListLabelProvider): void {
        this._providers = [...this._providers, provider];
    }

    public remove(provider: UiListLabelProvider): void {
        this._providers = this._providers.filter(existing => existing !== provider);
    }

    public providerFor(list: Entity): UiListLabelProvider | undefined {
        const providers = this._providers;
        for (let i = 0; i < providers.length; i++) {
            if (providers[i].labelsRowsOf(list)) return providers[i];
        }
        return undefined;
    }
}
