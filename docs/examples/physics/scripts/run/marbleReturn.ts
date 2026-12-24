import {System} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {AngularVelocity, Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, TranslationAfterPhysicsSystem} from "@jsengine/engine/physics";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {LooseThing, Marble, MarbleRun, RunPeg} from "./marbleRun";
import type {ViewEdges} from "./marbleRun";
import {MARBLE_RADIUS} from "./runPlan";
import type {Rail, RunPoint, SectionPlace} from "./runPlan";
import {turnTo} from "./turnTo";

const TEXT_TOLERANCE = 0.02;
const OUT_OF_SIGHT_UNITS = 1;
const REST_UNITS_PER_SECOND = 0.06;
const SECONDS_TO_BE_STUCK = 3;
const NEAR_PEG_UNITS = 1.2;
const NEXT_RAIL_SHOWN_UNITS = 0.6;
const AWAY_UNITS = 0.4;
const SECONDS_TO_STAY_AWAY = 5;
const NOWHERE: RunPoint = {x: 0, y: 1e6};

function isBehindText({x, y}: RunPoint, sections: readonly SectionPlace[], reach: number): boolean {
    const isBeside = sections.every(({textLeft, textRight}) => x + reach <= textLeft || x - reach >= textRight);
    return !isBeside && !sections.some(({top, gap}, index) => index > 0 && y + reach <= top + TEXT_TOLERANCE && y - reach >= top - gap - TEXT_TOLERANCE);
}

export class MarbleReturnSystem extends System {
    private readonly _marbles = this.createEntityQuery([Marble, LocalPosition, LocalRotation, Velocity, AngularVelocity]);
    private readonly _loose = this.createEntityQuery([LooseThing, LocalPosition, LocalRotation, Velocity, AngularVelocity]);
    private readonly _pegs = this.createEntityQuery([RunPeg, LocalPosition]);
    private _section = "";
    private _revision = 0;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateBefore() {
        return [TranslationAfterPhysicsSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._marbles);
    }

    onUpdate(): void {
        const {plan, view, sections, revision} = this.world.resources.get(MarbleRun);
        if (plan === undefined || view === undefined) return;
        const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND, {rails} = plan, peg = this.pegIn(rails, view), startsAgain = view.isStrip && (revision !== this._revision || this.world.resources.get(Input).buttonPressed(PointerButton.Left));
        this._revision = revision;
        this._pegs.stream({write: {position: LocalPosition}}).forEach(({position}) => void Object.assign(position, peg));
        this._marbles.stream({write: {marble: Marble, position: LocalPosition, rotation: LocalRotation, velocity: Velocity, turning: AngularVelocity}}).forEach(({marble, position, rotation, velocity, turning}) => {
            position.z = 0;
            const speed = Math.hypot(velocity.xUnitsPerSecond, velocity.yUnitsPerSecond), isAtPeg = Math.hypot(position.x - peg.x, position.y - peg.y) < NEAR_PEG_UNITS;
            marble.secondsAtRest = speed < REST_UNITS_PER_SECOND && !isAtPeg && this.isBefore(rails, position) ? marble.secondsAtRest + seconds : 0;
            const isLost = !Number.isFinite(position.x + position.y) || position.x < view.left || position.x > view.right || !view.isStrip && isBehindText(position, sections, MARBLE_RADIUS) || marble.secondsAtRest > SECONDS_TO_BE_STUCK;
            const isInSight = position.y < view.top + OUT_OF_SIGHT_UNITS && position.y > view.bottom - OUT_OF_SIGHT_UNITS;
            if (!isLost && isInSight && !startsAgain) {
                this._section = this.sectionAt(sections, position);
                return;
            }
            const start = this.startIn(rails, view, isLost ? this._section : undefined);
            Object.assign(position, start ?? NOWHERE);
            marble.secondsAtRest = 0;
            turnTo(rotation, 0);
            Object.assign(velocity, new Velocity());
            Object.assign(turning, new AngularVelocity());
        });
        this.returnLoose(seconds, view, sections);
    }

    private pegIn(rails: readonly Rail[], view: ViewEdges): RunPoint {
        const stop = rails.findIndex((rail, index) => index + 1 < rails.length && rail.end.y > view.bottom && rails[index + 1].end.y < view.bottom + NEXT_RAIL_SHOWN_UNITS);
        return stop < 0 ? rails.at(-1)?.peg ?? NOWHERE : rails[stop].peg;
    }

    private isBefore(rails: readonly Rail[], {y}: RunPoint): boolean {
        const last = rails.at(-1);
        return last !== undefined && y > last.end.y + MARBLE_RADIUS;
    }

    private sectionAt(sections: readonly SectionPlace[], {y}: RunPoint): string {
        return sections.findLast(({top}) => top >= y)?.name ?? sections[0]?.name ?? "";
    }

    private startIn(rails: readonly Rail[], view: ViewEdges, section: string | undefined): RunPoint | undefined {
        const inSight = rails.filter(({start, end}) => start.y < view.top && end.y > view.bottom);
        return (inSight.find(rail => rail.section === section) ?? inSight[0])?.start;
    }

    private returnLoose(seconds: number, view: ViewEdges, sections: readonly SectionPlace[]): void {
        this._loose.stream({write: {thing: LooseThing, position: LocalPosition, rotation: LocalRotation, velocity: Velocity, turning: AngularVelocity}}).forEach(({thing, position, rotation, velocity, turning}) => {
            position.z = 0;
            const isAway = Math.hypot(position.x - thing.homeX, position.y - thing.homeY) > AWAY_UNITS;
            thing.secondsAway = isAway ? thing.secondsAway + seconds : 0;
            const isLost = !Number.isFinite(position.x + position.y) || position.x < view.left || position.x > view.right || !view.isStrip && isBehindText(position, sections, MARBLE_RADIUS);
            if (!isLost && thing.secondsAway < SECONDS_TO_STAY_AWAY) return;
            thing.secondsAway = 0;
            Object.assign(position, {x: thing.homeX, y: thing.homeY});
            turnTo(rotation, thing.homeAngle);
            Object.assign(velocity, new Velocity());
            Object.assign(turning, new AngularVelocity());
        });
    }
}
