import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import {MMO_CATEGORY} from "../land/groundComponents";

export const NO_RECORD = "";

export class PlayerRecord extends Component {
    public static readonly schema = componentSchema(PlayerRecord, "PlayerRecord").category(MMO_CATEGORY).build();

    public key = NO_RECORD;
}
