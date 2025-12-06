declare module '@observablehq/runtime' {
  export class Runtime {
    constructor(...args: any[]);
    module(def: any, factory?: any): any;
    dispose(): void;
  }
  export { Runtime };
}
