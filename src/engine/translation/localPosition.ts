import {Vec3Component} from "./vec3Component";

export class LocalPosition extends Vec3Component {
    public constructor(x: number = 0, y: number = 0, z: number = 0) {
        super(x, y, z);
    }
}
