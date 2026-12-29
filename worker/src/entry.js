// Adds one private door for the editorial desk. It has no public address: only a Worker
// in this Cloudflare account with a service binding can call it.
import { WorkerEntrypoint } from 'cloudflare:workers';
import app from './index.js';
import { deskSend, deskOutside, deskTask, deskInbox, deskMailStatus } from './deskMail.js';

export default app;

export class DeskMail extends WorkerEntrypoint {
  async send(message) { return deskSend(this.env, message); }
  async task(message) { return deskTask(this.env, message); }
  async outside(message) { return deskOutside(this.env, message); }
  async inbox(since) { return deskInbox(this.env, since); }
  async status() { return deskMailStatus(this.env); }
}
