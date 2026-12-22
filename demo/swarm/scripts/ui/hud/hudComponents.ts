import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {SWARM_CATEGORY} from "../../componentConventions";

export class SwarmHud extends Component {
    public static readonly category = SWARM_CATEGORY;

    public hud: Entity = NULL_ENTITY;
    public status: Entity = NULL_ENTITY;
    public stats: Entity = NULL_ENTITY;
    public banner: Entity = NULL_ENTITY;
    public gameOver: Entity = NULL_ENTITY;
    public gameOverText: Entity = NULL_ENTITY;
    public gameOverMenu: Entity = NULL_ENTITY;
    public gameOverPrompt: Entity = NULL_ENTITY;
    public bossBar: Entity = NULL_ENTITY;
    public titlePanel: Entity = NULL_ENTITY;
    public titleLogo: Entity = NULL_ENTITY;
    public selection: Entity = NULL_ENTITY;
    public shipPicker: Entity = NULL_ENTITY;
    public shipText: Entity = NULL_ENTITY;
    public difficultyPicker: Entity = NULL_ENTITY;
    public difficultyText: Entity = NULL_ENTITY;
    public promptText: Entity = NULL_ENTITY;
    public shipPreview: Entity = NULL_ENTITY;
    public unlockBanner: Entity = NULL_ENTITY;
    public bossIntro: Entity = NULL_ENTITY;
    public tip: Entity = NULL_ENTITY;
}
