import {Component} from "../core";
import type {Entity} from "../core";
import {NULL_ENTITY} from "../core/entity";

export class PrefabInstanceEntity {
    public constructor(public entity: Entity = NULL_ENTITY, public id: number = 0) {
    }
}

export class PrefabInstance extends Component {
    public constructor(public sourcePath: string = "", public overrides: string[] = [], public entities: PrefabInstanceEntity[] = []) {
        super();
    }
}
