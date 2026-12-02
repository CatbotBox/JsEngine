import {Component} from "../core/component";
import type {Int} from "../scene/fieldTypeAliases";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";

export const NO_GHOST_OWNER = NO_NETWORK_CONNECTION_ID;

export class GhostOwner extends Component {
    public constructor(public connectionId: Int = NO_GHOST_OWNER) {
        super();
    }
}
