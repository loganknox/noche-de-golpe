// Stands in for the WebSocket in the demo build, which has no server: the match runs in a worker of this page.
export class SoloLink {
  readyState = 0;
  onopen: () => void = () => {};
  onclose: () => void = () => {};
  onmessage: (m: { data: unknown }) => void = () => {};
  private w = new Worker(new URL('./solo.worker.ts', import.meta.url), { type: 'module' });
  private hidden = () => this.w.postMessage(document.hidden);

  constructor() {
    this.w.onmessage = e => this.onmessage(e);
    this.w.onerror = () => { this.close(); this.onclose(); };
    document.addEventListener('visibilitychange', this.hidden);
    queueMicrotask(() => { if (this.readyState) return; this.readyState = 1; this.onopen(); this.hidden(); });
  }
  send(text: string) { this.w.postMessage(text); }
  close() { this.readyState = 3; document.removeEventListener('visibilitychange', this.hidden); this.w.terminate(); }
}
