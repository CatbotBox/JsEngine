import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TANKS_CATEGORY} from "../../components";

export class TanksTitle extends Component {
    public static readonly category = TANKS_CATEGORY;

    public panel: Entity = NULL_ENTITY;
    public logo: Entity = NULL_ENTITY;
    public menu: Entity = NULL_ENTITY;
    public mode: Entity = NULL_ENTITY;
    public difficulty: Entity = NULL_ENTITY;
    public stage: Entity = NULL_ENTITY;
    public quit: Entity = NULL_ENTITY;
    public note: Entity = NULL_ENTITY;
    public hints: Entity = NULL_ENTITY;
    public records: Entity = NULL_ENTITY;
}
