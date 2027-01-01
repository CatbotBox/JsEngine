import {Component, Resource} from "@jsengine/engine/core";
import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {TextSprite} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {formatHudText} from "@jsengine/engine/ui";
import type {KillPopupConfig} from "../../generated/resources";
import {fineArtOf} from "../art/tanksArt";
import {TANKS_CATEGORY} from "../components";
import {TANKS_CONFIG_FILE} from "../session";

const POPUP_PREFAB_FIELD = "TanksConfig.feel.killPopup.prefab";
const NO_KILLS = 0;
const NO_VICTIMS = 0;
const NEW_AGE_MS = 0;
const OLDEST = 0;

export class KillPopup extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class KillPopups extends Resource {
    public readonly victimXs: number[] = [];
    public readonly victimYs: number[] = [];
    private readonly _victimAgesMs: number[] = [];
    private _pendingKills = NO_KILLS;
    private _killsAgeMs = NEW_AGE_MS;
    private readonly _values = {points: NO_KILLS};

    public get pendingKills(): number {
        return this._pendingKills;
    }

    public recordVictim(x: number, y: number): void {
        this.victimXs.push(x);
        this.victimYs.push(y);
        this._victimAgesMs.push(NEW_AGE_MS);
    }

    public recordKills(kills: number): void {
        this._pendingKills += kills;
        this._killsAgeMs = NEW_AGE_MS;
    }

    public present(world: World, buffer: EntityCommandBuffer, config: KillPopupConfig, points: number, liveCount: number, topmostYUnits: number): void {
        let live = liveCount;
        while (this._pendingKills > NO_KILLS && this.victimXs.length > NO_VICTIMS) {
            if (live < config.maxLive) this.spawn(world, buffer, config, points, this.victimXs[OLDEST], Math.max(topmostYUnits, this.victimYs[OLDEST] + config.offsetYUnits));
            live++;
            this._pendingKills--;
            this.victimXs.shift();
            this.victimYs.shift();
            this._victimAgesMs.shift();
        }
    }

    public age(elapsedMs: number, windowMs: number): void {
        this._killsAgeMs += elapsedMs;
        if (this._killsAgeMs > windowMs) this._pendingKills = NO_KILLS;
        for (let index = 0; index < this._victimAgesMs.length; index++) this._victimAgesMs[index] += elapsedMs;
        while (this._victimAgesMs.length > NO_VICTIMS && this._victimAgesMs[OLDEST] > windowMs) {
            this.victimXs.shift();
            this.victimYs.shift();
            this._victimAgesMs.shift();
        }
    }

    private spawn(world: World, buffer: EntityCommandBuffer, config: KillPopupConfig, points: number, x: number, y: number): void {
        const spawned = world.resources.get(PrefabSpawner).spawn(buffer, requirePrefab(config.prefab, POPUP_PREFAB_FIELD, TANKS_CONFIG_FILE));
        this._values.points = points;
        const shown = formatHudText(config.format, this._values), fineImage = fineArtOf(world)?.popup(shown);
        if (fineImage === undefined) {
            const text = spawned.rootComponent(TextSprite);
            text.image = [shown];
            text.foreground = config.color;
        } else {
            buffer.removeComponent(spawned.root, TextSprite);
            buffer.addComponent(spawned.root, new Sprite(fineImage));
        }
        const position = spawned.rootComponent(LocalPosition);
        position.x = x;
        position.y = y;
        spawned.rootComponent(Velocity).yUnitsPerSecond = -config.riseUnitsPerSecond;
        const lifetime = spawned.rootComponent(Lifetime);
        lifetime.durationMs = lifetime.remainingMs = config.durationMs;
    }
}
