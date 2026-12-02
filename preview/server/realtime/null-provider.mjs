import { createHmac } from 'node:crypto';
import { RealtimeBroadcaster } from './broadcaster.mjs';

export class NullBroadcaster extends RealtimeBroadcaster {
  constructor({ record = false, allowTestAuth = false, failNext = false } = {}) {
    super('null');
    this.record = record;
    this.allowTestAuth = allowTestAuth;
    this.failNext = failNext;
    this.published = [];
  }

  isConfigured() {
    return this.allowTestAuth;
  }

  publicConfig() {
    return {
      enabled: false,
      provider: 'null',
      authEndpoint: '/api/broadcasting/auth'
    };
  }

  async publish(channels, event, envelope, options = {}) {
    if (this.failNext) {
      const err = new Error('Simulated realtime provider outage');
      err.code = 'REALTIME_UNAVAILABLE';
      throw err;
    }
    const list = Array.isArray(channels) ? channels : [channels];
    if (this.record) {
      this.published.push({ channels: list, event, envelope, options, at: Date.now() });
      if (this.published.length > 500) this.published.splice(0, this.published.length - 500);
    }
    return { ok: true, skipped: !this.record, channels: list.length };
  }

  async publishBatch(items = []) {
    const results = [];
    for (const item of items) {
      results.push(await this.publish(item.channels || [item.channel], item.event, item.envelope, item.options));
    }
    return { ok: true, count: results.length };
  }

  authorizeChannel(socketId, channelName, channelData = undefined) {
    if (!this.allowTestAuth) {
      throw Object.assign(new Error('Serviço de tempo real não configurado neste ambiente.'), { status: 503 });
    }
    const base = channelData ? `${socketId}:${channelName}:${channelData}` : `${socketId}:${channelName}`;
    const sig = createHmac('sha256', 'null-broadcaster-test-only').update(base).digest('hex');
    return { auth: `null:${sig}`, ...(channelData ? { channel_data: channelData } : {}) };
  }

  async health() {
    return { ok: !this.failNext, provider: 'null', configured: this.isConfigured() };
  }
}
