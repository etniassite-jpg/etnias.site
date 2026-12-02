// Contrato abstrato de broadcaster para manter a regra de negócio desacoplada do Pusher.
export class RealtimeBroadcaster {
  constructor(name = 'base') {
    this.name = name;
  }

  isConfigured() {
    return false;
  }

  publicConfig() {
    return {
      enabled: false,
      provider: this.name,
      authEndpoint: '/api/broadcasting/auth'
    };
  }

  async publish(_channels, _event, _envelope, _options = {}) {
    throw new Error('RealtimeBroadcaster.publish not implemented');
  }

  async publishBatch(_items) {
    throw new Error('RealtimeBroadcaster.publishBatch not implemented');
  }

  authorizeChannel(_socketId, _channelName, _channelData) {
    throw new Error('RealtimeBroadcaster.authorizeChannel not implemented');
  }

  async health() {
    return { ok: true, provider: this.name, configured: this.isConfigured() };
  }
}
