import {Component} from "../core/component";
import {LocalToWorld} from "../translation/localToWorld";
import type {ParticleEffect} from "./particleEffect";

export class ParticleEmitter extends Component {
    public static override readonly requires = [LocalToWorld];

    public effect: ParticleEffect | undefined;
    public playing = true;
    public followed = false;
    public started = false;
    public readonly dueByLayer: number[] = [];

    public restart(): void {
        this.started = false;
        this.dueByLayer.length = 0;
    }
}
