import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {SWARM_CATEGORY} from "../../componentConventions";

export class SwarmHud extends Component {
    public static readonly category = SWARM_CATEGORY;

    public hud: Entity = NULL_ENTITY;
    public status: Entity = NULL_ENTITY;
    public stats: Entity = NULL_ENTITY;
    public banner: Entity = NULL_ENTITY;
    public bannerTitle: Entity = NULL_ENTITY;
    public bannerBody: Entity = NULL_ENTITY;
    public bannerTable: Entity = NULL_ENTITY;
    public bannerNote: Entity = NULL_ENTITY;
    public centre: Entity = NULL_ENTITY;
    public bossBar: Entity = NULL_ENTITY;
    public bossName: Entity = NULL_ENTITY;
    public bossTrough: Entity = NULL_ENTITY;
    public bossFill: Entity = NULL_ENTITY;
    public footer: Entity = NULL_ENTITY;
    public toasts: Entity = NULL_ENTITY;
    public unlockBanner: Entity = NULL_ENTITY;
    public unlockTitle: Entity = NULL_ENTITY;
    public unlockName: Entity = NULL_ENTITY;
    public bossIntro: Entity = NULL_ENTITY;
    public tip: Entity = NULL_ENTITY;
    public tipText: Entity = NULL_ENTITY;
    public augmentChoice: Entity = NULL_ENTITY;
    public gameOver: Entity = NULL_ENTITY;
    public gameOverMenu: Entity = NULL_ENTITY;
    public gameOverPrompt: Entity = NULL_ENTITY;
    public titlePanel: Entity = NULL_ENTITY;
    public titleLogo: Entity = NULL_ENTITY;
    public selection: Entity = NULL_ENTITY;
    public promptText: Entity = NULL_ENTITY;
}

export class SwarmHudVitals extends Component {
    public static readonly category = SWARM_CATEGORY;

    public score: Entity = NULL_ENTITY;
    public scoreValue: Entity = NULL_ENTITY;
    public combo: Entity = NULL_ENTITY;
    public wave: Entity = NULL_ENTITY;
    public waveText: Entity = NULL_ENTITY;
    public enemies: Entity = NULL_ENTITY;
    public supplies: Entity = NULL_ENTITY;
    public livesCount: Entity = NULL_ENTITY;
    public livesIcons: Entity = NULL_ENTITY;
    public bombsCount: Entity = NULL_ENTITY;
    public bombsIcons: Entity = NULL_ENTITY;
    public magazine: Entity = NULL_ENTITY;
    public lastLife: Entity = NULL_ENTITY;
    public augments: Entity = NULL_ENTITY;
    public run: Entity = NULL_ENTITY;
}
