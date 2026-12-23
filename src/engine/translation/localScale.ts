import {Vec3Component} from "./vec3Component";

export class LocalScale extends Vec3Component {
    public constructor(x: number = 1, y: number = 1, z: number = 1) {
        super(x, y, z);
    }
}
