import {Component} from "../../core";
import type {Entity} from "../../core";

export const NO_VECTOR_PARTS: readonly Entity[] = [];

export class UiVectorFieldState extends Component {
    public labels: readonly Entity[] = NO_VECTOR_PARTS;
    public values: readonly Entity[] = NO_VECTOR_PARTS;
    public units: readonly Entity[] = NO_VECTOR_PARTS;
}
