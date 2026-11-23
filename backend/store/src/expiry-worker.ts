export class ExpiryWorker {
  private timer: ReturnType<typeof setInterval> | undefined;
  private current: Promise<void> | undefined;
  private stopped = true;
  constructor(
    private readonly expire: () => Promise<unknown>,
    private readonly interval = 5000,
    private readonly report: () => void = () =>
      console.error("No se pudieron liberar reservas; se reintentará"),
  ) {}
  private tick(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.current) return this.current;
    this.current = Promise.resolve()
      .then(() => this.expire())
      .then(
        () => {},
        () => this.report(),
      )
      .finally(() => {
        this.current = undefined;
      });
    return this.current;
  }
  async start(): Promise<void> {
    if (!this.stopped) return;
    this.stopped = false;
    await this.tick();
    if (!this.stopped)
      this.timer = setInterval(() => {
        void this.tick();
      }, this.interval);
  }
  async stop(): Promise<void> {
    this.stopped = true;
    clearInterval(this.timer);
    this.timer = undefined;
    await this.current;
  }
}
