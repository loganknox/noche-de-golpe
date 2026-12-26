// Runs the match away from the frame thread.
import { Solo } from '../../../server/solo.ts';
const port = self as unknown as { onmessage: (e: MessageEvent<string | boolean>) => void; postMessage(m: string): void };
const solo = new Solo(m => port.postMessage(JSON.stringify(m)));
port.onmessage = e => { if (typeof e.data === 'boolean') solo.pause(e.data, performance.now()); else solo.receive(e.data, performance.now()); };
setInterval(() => solo.advance(performance.now()), 4);
