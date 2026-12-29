// Events between the views, awaited the way nextCommand() is, never polled. Waiters share one promise;
// fire() settles it and arms the next.
export class Signal {
  constructor() {
    this.arm();
  }
  arm() {
    this.p = new Promise((r) => {
      this.r = r;
    });
  }
  fire() {
    const r = this.r;
    this.arm();
    r();
  }
  next() {
    return this.p;
  }
}
