import {Component} from "../core/component";
import type {Int} from "../scene/fieldTypeAliases";

export const NO_NETWORK_ID = 0;

export class NetworkId extends Component {
    public constructor(public id: Int = NO_NETWORK_ID) {
        super();
    }
}
