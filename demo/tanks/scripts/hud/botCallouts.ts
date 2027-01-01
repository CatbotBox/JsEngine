import {EntityQuery} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {formatHudText} from "@jsengine/engine/ui";
import type {BotStyle, TanksConfig} from "../../generated/resources";
import {BOT_TEAM, isAlive, Tank} from "../components";
import {markBotStyleSeen, tanksProgressOf} from "../progress/progress";
import {tankKindAt} from "../tankKinds";

const NO_STYLE = -1;
const NO_TEXT = "";
const NO_TIME = 0;
const TANK_ROWS = {read: {tank: Tank}};

export function firstUnseenStyle(styles: readonly Pick<BotStyle, "name">[], present: ReadonlySet<number>, seen: ReadonlySet<string>): number {
    return styles.findIndex((style, index) => present.has(index) && !seen.has(style.name));
}

export class BotCallouts {
    private readonly _tanks: EntityQuery<[typeof Tank]>;
    private readonly _present = new Set<number>();
    private _style = NO_STYLE;
    private _startedAtMs = NO_TIME;
    private _text = NO_TEXT;

    public constructor(private readonly _world: World) {
        this._tanks = new EntityQuery(_world, [Tank]);
    }

    public styleAt(config: TanksConfig, phaseTimeMs: number): BotStyle | undefined {
        if (phaseTimeMs < this._startedAtMs) this.stop();
        if (this._style !== NO_STYLE && phaseTimeMs - this._startedAtMs >= config.hud.botCalloutMs) {
            markBotStyleSeen(this._world, config.bot.styles[this._style].name);
            this.stop();
        }
        if (this._style === NO_STYLE) this.start(config, phaseTimeMs);
        return config.bot.styles[this._style];
    }

    public get text(): string {
        return this._text;
    }

    public stop(): void {
        this._style = NO_STYLE;
        this._startedAtMs = NO_TIME;
        this._text = NO_TEXT;
    }

    private start(config: TanksConfig, phaseTimeMs: number): void {
        const styles = config.bot.styles, seen = tanksProgressOf(this._world).seenBotStyles;
        if (styles.every(style => seen.has(style.name))) return;
        this._present.clear();
        this._tanks.stream(TANK_ROWS).consume(({tank}) => {
            if (tank.team === BOT_TEAM && isAlive(tank)) this._present.add(tank.botStyle);
        });
        this._style = firstUnseenStyle(styles, this._present, seen);
        if (this._style === NO_STYLE) return;
        const style = styles[this._style];
        this._startedAtMs = phaseTimeMs;
        this._text = formatHudText(style.callout, {hits: tankKindAt(config, style.kind).hitPoints});
    }
}
