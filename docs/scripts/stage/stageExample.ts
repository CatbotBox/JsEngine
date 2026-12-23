import type {Component, Entity, World} from "@jsengine/engine/core";
import {fieldOfControl, plainWords, rangeOf, valueOnRange} from "./exampleControl";
import type {ControlRange, ControlValue} from "./exampleControl";
import {EVERY_ENTITY, ExampleRun} from "./exampleRun";
import type {ViewSize} from "./exampleRun";

type Fields = Component & Record<string, ControlValue>;

const FIELD_SEPARATOR = ".";
const ENDED = "It has ended";

export interface ExampleControl {
    readonly key: string;
    readonly component: string;
    readonly field: string;
    readonly words: string;
}

export interface ReadyControl {
    readonly initial: ControlValue;
    readonly range: ControlRange;
}

function controlOf(key: string): ExampleControl {
    const [component, field] = key.split(FIELD_SEPARATOR);
    return {key, component, field, words: plainWords(field)};
}

function firstCauseOf(problem: unknown): unknown {
    return problem instanceof Error && problem.cause !== undefined ? firstCauseOf(problem.cause) : problem;
}

export class StageExample {
    public isPaused = false;
    public isSlow = false;
    public readonly controls: readonly ExampleControl[];
    private readonly _ready = new Map<string, ReadyControl>();
    private readonly _changed = new Map<string, ControlValue>();
    private _run: ExampleRun | undefined;
    private _replaced: ExampleRun | undefined;
    private _problem: unknown;

    public constructor(private readonly world: World, private readonly project: string, controls: readonly string[], private readonly place: Entity) {
        this.controls = controls.map(controlOf);
    }

    public get run(): ExampleRun | undefined {
        return this._run;
    }

    public get running(): ExampleRun | undefined {
        return this._run?.isRunning === true ? this._run : undefined;
    }

    public get hasPicture(): boolean {
        return this._run?.hasPicture === true || this._replaced !== undefined;
    }

    public get problem(): string | undefined {
        if (this._problem === undefined && this._run?.hasStopped !== true) return undefined;
        const problem = firstCauseOf(this._problem ?? this._run?.hosted.error ?? ENDED);
        return problem instanceof Error ? problem.message : String(problem);
    }

    public start(size: ViewSize): void {
        this._problem = undefined;
        try {
            this._run = new ExampleRun(this.world, this.place, this.project, size);
        } catch (error) {
            this._run = undefined;
            this._problem = error;
        }
    }

    public startAgain(size: ViewSize): void {
        this._replaced?.end();
        this._replaced = undefined;
        if (this._run?.hasPicture === true) this._replaced = this._run;
        else this._run?.end();
        this._replaced?.run({goesOn: false, isSlow: this.isSlow});
        this.isPaused = false;
        this.start(size);
    }

    public update(isSeen: boolean): void {
        const {_run: run} = this;
        if (run?.hasPicture === true || this.problem !== undefined) {
            this._replaced?.end();
            this._replaced = undefined;
        }
        if (run === undefined) return;
        run.run({goesOn: isSeen && !this.isPaused, isSlow: this.isSlow});
        if (!run.isRunning) return;
        run.fitText();
        if (run.hasPicture) for (const control of this.controls) this.readyWith(run, control);
        for (const control of this.controls) this.writeChanged(run, control);
    }

    public resize(size: ViewSize): void {
        this._run?.resize(size);
        this._replaced?.resize(size);
    }

    public step(): void {
        if (this.isPaused) this.running?.stepTick();
    }

    public readyOf({key}: ExampleControl): ReadyControl | undefined {
        return this._ready.get(key);
    }

    public valueOf({key}: ExampleControl): ControlValue | undefined {
        return this._changed.get(key) ?? this._ready.get(key)?.initial;
    }

    public isChanged({key}: ExampleControl): boolean {
        return this._changed.has(key);
    }

    public change(control: ExampleControl, value: ControlValue): void {
        const ready = this.readyOf(control);
        if (ready === undefined) return;
        const wanted = typeof value === "number" ? valueOnRange(ready.range, value) : value;
        if (wanted === ready.initial) this.reset(control);
        else this._changed.set(control.key, wanted);
    }

    public reset(control: ExampleControl): void {
        const run = this.running, ready = this.readyOf(control);
        if (!this._changed.delete(control.key) || run === undefined || ready === undefined) return;
        this.write(run, control, ready.initial);
    }

    public end(): void {
        this._run?.end();
        this._replaced?.end();
        this._run = undefined;
        this._replaced = undefined;
    }

    private readyWith(run: ExampleRun, control: ExampleControl): void {
        if (this._ready.has(control.key)) return;
        const schema = run.registry!.byName(control.component), field = fieldOfControl(schema, control.field);
        if (schema === undefined || field === undefined) return;
        const [first] = run.entitiesWith(schema.ctor, EVERY_ENTITY);
        const component = first === undefined ? schema.create() : run.child.entityManager.getComponent(first, schema.ctor);
        const initial = (component as Fields)[control.field];
        this._ready.set(control.key, {initial, range: rangeOf(field, initial)});
    }

    private writeChanged(run: ExampleRun, control: ExampleControl): void {
        const value = this._changed.get(control.key);
        if (value !== undefined) this.write(run, control, value);
    }

    private write(run: ExampleRun, {component, field}: ExampleControl, value: ControlValue): void {
        const schema = run.registry!.byName(component);
        if (schema === undefined) return;
        for (const entity of run.entitiesWith(schema.ctor, EVERY_ENTITY)) {
            const written = run.child.entityManager.getComponent(entity, schema.ctor) as Fields;
            if (written[field] !== value) written[field] = value;
        }
    }
}
