/** A damped spring. Kick it and it wobbles back to its target. */
export class Spring {
  value: number;
  target: number;
  velocity = 0;
  private readonly stiffness: number;
  private readonly damping: number;

  constructor(target: number, stiffness = 420, damping = 15) {
    this.value = target;
    this.target = target;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  kick(velocity: number): void {
    this.velocity += velocity;
  }

  update(deltaMs: number): number {
    let left = Math.min(deltaMs, 100) / 1000;
    while (left > 0) {
      const step = Math.min(left, 1 / 120);
      this.velocity +=
        (this.stiffness * (this.target - this.value) - this.damping * this.velocity) * step;
      this.value += this.velocity * step;
      left -= step;
    }
    return this.value;
  }
}
