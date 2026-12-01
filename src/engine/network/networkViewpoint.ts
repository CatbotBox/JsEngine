import {Component} from "../core/component";
import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";

export class NetworkViewpoint extends Component {
    public constructor(public entity: Entity = NULL_ENTITY) {
        super();
    }
}
