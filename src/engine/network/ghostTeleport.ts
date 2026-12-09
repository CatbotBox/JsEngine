import {Component} from "../core/component";
import type {Int} from "../scene/fieldTypeAliases";

export const NO_TELEPORTS = 0;

export class GhostTeleport extends Component {
    public count: Int = NO_TELEPORTS;
}
