import {Resource} from "../core/resource";
import type {Entity} from "../core/entity";

export type InteractionRule = (person: Entity, spot: Entity) => boolean;

export class InteractionRules extends Resource {
    private readonly _rules: InteractionRule[] = [];

    public add(rule: InteractionRule): void {
        this._rules.push(rule);
    }

    public allow(person: Entity, spot: Entity): boolean {
        return this._rules.every(rule => rule(person, spot));
    }
}
