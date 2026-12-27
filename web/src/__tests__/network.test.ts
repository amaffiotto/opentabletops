import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { P2PRoomClient } from '../network/p2pRoom';
import type { PeerTransport, WireMessage } from '../network/protocol';

type EventListenerFn = (event: { data?: unknown }) => void;

class MockWebSocket {
  static OPEN = 1;
  static instances: MockWebSocket[] = [];

  readyState = MockWebSocket.OPEN;
  sent: string[] = [];
  private listeners = new Map<string, EventListenerFn[]>();

  /** Creates a controllable mock WebSocket and records it for test assertions. */
  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
    queueMicrotask(() => this.emit('open', {}));
  }

  /** Registers an event listener for mock WebSocket lifecycle events. */
  addEventListener(type: string, fn: EventListenerFn): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  /** Removes a previously registered event listener. */
  removeEventListener(type: string, fn: EventListenerFn): void {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      list.filter((entry) => entry !== fn),
    );
  }

  /** Captures outgoing JSON frames. */
  send(data: string): void {
    this.sent.push(data);
  }

  /** Closes the mock socket. */
  close(): void {
    this.readyState = 3;
    this.emit('close', {});
  }

  /** Delivers a server JSON event frame to listeners. */
  receiveJson(payload: unknown): void {
    this.emit('message', { data: JSON.stringify(payload) });
  }

  /** Invokes all listeners registered for `type`. */
  private emit(type: string, event: { data?: unknown }): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }
}

class MockDataChannel {
  readyState = 'connecting';
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;

  /** Captures outgoing data-channel frames. */
  send(data: string): void {
    this.sent.push(data);
  }

  /** Simulates the WebRTC data channel transitioning to open. */
  open(): void {
    this.readyState = 'open';
    this.onopen?.();
  }

  /** Simulates closing the data channel. */
  close(): void {
    this.readyState = 'closed';
    this.onclose?.();
  }
}

class MockRTCPeerConnection {
  static instances: MockRTCPeerConnection[] = [];

  remoteDescription: RTCSessionDescriptionInit | null = null;
  localDescription: { type: string; sdp: string; toJSON: () => RTCSessionDescriptionInit } | null =
    null;
  connectionState = 'new';
  onicecandidate: ((ev: { candidate: null }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  ondatachannel: ((ev: { channel: MockDataChannel }) => void) | null = null;
  createdChannels: MockDataChannel[] = [];
  addedIce: RTCIceCandidateInit[] = [];

  /** Registers this mock peer connection instance. */
  constructor() {
    MockRTCPeerConnection.instances.push(this);
  }

  /** Creates a mock ordered data channel. */
  createDataChannel(): MockDataChannel {
    const channel = new MockDataChannel();
    this.createdChannels.push(channel);
    return channel;
  }

  /** Returns a synthetic SDP offer. */
  async createOffer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'offer', sdp: 'v=0-offer' };
  }

  /** Returns a synthetic SDP answer. */
  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'answer', sdp: 'v=0-answer' };
  }

  /** Stores the local SDP description. */
  async setLocalDescription(desc: RTCSessionDescriptionInit): Promise<void> {
    this.localDescription = {
      type: desc.type ?? 'offer',
      sdp: desc.sdp ?? '',
      toJSON: () => desc,
    };
  }

  /** Stores the remote SDP description. */
  async setRemoteDescription(desc: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = desc;
  }

  /** Records an added ICE candidate. */
  async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    this.addedIce.push(candidate);
  }

  /** Closes the mock peer connection. */
  close(): void {
    this.connectionState = 'closed';
  }
}

class MockSessionDescription {
  /** Copies SDP fields onto the mock instance. */
  constructor(init: RTCSessionDescriptionInit) {
    Object.assign(this, init);
  }
}

class MockIceCandidate {
  /** Copies ICE candidate fields onto the mock instance. */
  constructor(init: RTCIceCandidateInit) {
    Object.assign(this, init);
  }
}

describe('P2PRoomClient signaling, ICE buffering, and transport fallback', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    MockRTCPeerConnection.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
    vi.stubGlobal('RTCPeerConnection', MockRTCPeerConnection);
    vi.stubGlobal('RTCSessionDescription', MockSessionDescription);
    vi.stubGlobal('RTCIceCandidate', MockIceCandidate);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hosts a room and relays wire messages until WebRTC DataChannel opens', async () => {
    const createdCodes: string[] = [];
    const transports: Array<{ peerId: string; transport: PeerTransport }> = [];
    const received: WireMessage[] = [];

    const client = new P2PRoomClient({
      onRoomCreated: (code) => createdCodes.push(code),
      onRoomJoined: () => undefined,
      onPeerJoined: () => undefined,
      onPeerTransportChange: (peerId, transport) => transports.push({ peerId, transport }),
      onPeerDisconnected: () => undefined,
      onWireMessage: (_from, message) => received.push(message),
      onError: () => undefined,
    });

    await client.hostRoom('wss://example.test/prod', 'host-1');
    const ws = MockWebSocket.instances[0] as MockWebSocket;
    expect(JSON.parse(ws.sent[0] ?? '{}')).toEqual({
      action: 'create_room',
      peer_id: 'host-1',
    });

    ws.receiveJson({ type: 'room_created', room_code: 'K7P2', connection_id: 'c-host' });
    expect(createdCodes).toEqual(['K7P2']);

    ws.receiveJson({
      type: 'peer_joined',
      room_code: 'K7P2',
      peer_id: 'guest-1',
      peer_connection_id: 'c-guest',
      name: 'Giulia',
      avatar: 'avatar-2',
    });
    await new Promise((r) => setTimeout(r, 0));

    const pc = MockRTCPeerConnection.instances[0] as MockRTCPeerConnection;
    const channel = pc.createdChannels[0] as MockDataChannel;

    // While DataChannel is still connecting, messages fall back to WebSocket signal relay.
    client.sendToPeer('guest-1', {
      type: 'action_error',
      message: 'test-relay',
    });
    const lastSent = JSON.parse(ws.sent[ws.sent.length - 1] ?? '{}');
    expect(lastSent.action).toBe('signal');
    expect(lastSent.payload.kind).toBe('wire');

    // Once DataChannel opens, messages switch directly to P2P without hitting WebSocket.
    const wsCountBeforeP2p = ws.sent.length;
    channel.open();
    expect(transports).toContainEqual({ peerId: 'guest-1', transport: 'p2p' });

    client.sendToPeer('guest-1', {
      type: 'action_error',
      message: 'test-direct',
    });
    expect(ws.sent.length).toBe(wsCountBeforeP2p);
    expect(JSON.parse(channel.sent[0] ?? '{}')).toEqual({
      type: 'action_error',
      message: 'test-direct',
    });

    // Closing the channel cleanly drops back to relay mode.
    channel.close();
    expect(transports[transports.length - 1]).toEqual({ peerId: 'guest-1', transport: 'relay' });
    expect(received).toHaveLength(0);
    client.disconnect();
  });

  it('buffers Trickle-ICE candidates arriving before remote SDP and flushes them after', async () => {
    const joinedCodes: string[] = [];
    const client = new P2PRoomClient({
      onRoomCreated: () => undefined,
      onRoomJoined: (code) => joinedCodes.push(code),
      onPeerJoined: () => undefined,
      onPeerTransportChange: () => undefined,
      onPeerDisconnected: () => undefined,
      onWireMessage: () => undefined,
      onError: () => undefined,
    });

    await client.joinRoom('wss://example.test/prod', 'K7P2', 'guest-1', 'Giulia', 'avatar-2');
    const ws = MockWebSocket.instances[0] as MockWebSocket;
    expect(JSON.parse(ws.sent[0] ?? '{}')).toEqual({
      action: 'join_room',
      room_code: 'K7P2',
      peer_id: 'guest-1',
      name: 'Giulia',
      avatar: 'avatar-2',
    });

    ws.receiveJson({
      type: 'room_joined',
      room_code: 'K7P2',
      host_connection_id: 'c-host',
      connection_id: 'c-guest',
    });
    expect(joinedCodes).toEqual(['K7P2']);

    const pc = MockRTCPeerConnection.instances[0] as MockRTCPeerConnection;

    // Deliver ICE before remote SDP offer: must be buffered, not applied yet.
    ws.receiveJson({
      type: 'signal',
      from_connection_id: 'c-host',
      payload: {
        kind: 'ice',
        candidate: { candidate: 'candidate:1 1 UDP 2122260223 192.0.2.1 5000 typ host' },
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(pc.addedIce).toHaveLength(0);

    // Deliver remote SDP offer: must flush the buffered candidate immediately and send an answer.
    ws.receiveJson({
      type: 'signal',
      from_connection_id: 'c-host',
      payload: {
        kind: 'sdp',
        description: { type: 'offer', sdp: 'v=0-host-offer' },
      },
    });
    await new Promise((r) => setTimeout(r, 10));

    expect(pc.addedIce).toHaveLength(1);
    const answerFrame = JSON.parse(ws.sent[ws.sent.length - 1] ?? '{}');
    expect(answerFrame.action).toBe('signal');
    expect(answerFrame.target_connection_id).toBe('c-host');
    expect(answerFrame.payload.kind).toBe('sdp');
    expect(answerFrame.payload.description.type).toBe('answer');

    client.disconnect();
  });

  it('auto-reconnects Host signaling and reclaims room_code on mobile background resume', async () => {
    const errors: string[] = [];
    const createdCodes: string[] = [];
    const client = new P2PRoomClient({
      onRoomCreated: (code) => createdCodes.push(code),
      onRoomJoined: () => undefined,
      onPeerJoined: () => undefined,
      onPeerTransportChange: () => undefined,
      onPeerDisconnected: () => undefined,
      onWireMessage: () => undefined,
      onError: (msg) => errors.push(msg),
    });

    await client.hostRoom('wss://example.test/prod', 'host-1');
    const firstWs = MockWebSocket.instances[0] as MockWebSocket;
    firstWs.receiveJson({ type: 'room_created', room_code: 'K7P2', connection_id: 'c-host-1' });
    expect(createdCodes).toEqual(['K7P2']);

    // Simulate mobile OS dropping the WebSocket while the app switches to WhatsApp.
    firstWs.close();
    await new Promise((r) => setTimeout(r, 360));

    expect(MockWebSocket.instances.length).toBe(2);
    const secondWs = MockWebSocket.instances[1] as MockWebSocket;
    expect(JSON.parse(secondWs.sent[0] ?? '{}')).toEqual({
      action: 'create_room',
      peer_id: 'host-1',
      room_code: 'K7P2',
    });
    expect(errors).toHaveLength(0);

    client.disconnect();
  });

  it('updates Guest relay target and answers new SDP offer on host_reconnected', async () => {
    const client = new P2PRoomClient({
      onRoomCreated: () => undefined,
      onRoomJoined: () => undefined,
      onPeerJoined: () => undefined,
      onPeerTransportChange: () => undefined,
      onPeerDisconnected: () => undefined,
      onWireMessage: () => undefined,
      onError: () => undefined,
    });

    await client.joinRoom('wss://example.test/prod', 'K7P2', 'guest-1', 'Giulia', 'avatar-2');
    const ws = MockWebSocket.instances[0] as MockWebSocket;
    ws.receiveJson({
      type: 'room_joined',
      room_code: 'K7P2',
      host_connection_id: 'c-host-1',
      connection_id: 'c-guest-1',
    });

    ws.receiveJson({
      type: 'host_reconnected',
      room_code: 'K7P2',
      host_connection_id: 'c-host-2',
    });

    client.sendToHost({ type: 'action_error', message: 'ping-host' });
    const relayFrame = JSON.parse(ws.sent[ws.sent.length - 1] ?? '{}');
    expect(relayFrame.target_connection_id).toBe('c-host-2');

    ws.receiveJson({
      type: 'signal',
      from_connection_id: 'c-host-2',
      payload: {
        kind: 'sdp',
        description: { type: 'offer', sdp: 'v=0-host-offer-2' },
      },
    });
    await new Promise((r) => setTimeout(r, 10));

    const answerFrame = JSON.parse(ws.sent[ws.sent.length - 1] ?? '{}');
    expect(answerFrame.target_connection_id).toBe('c-host-2');
    expect(answerFrame.payload.description.type).toBe('answer');

    client.disconnect();
  });

  it('preserves open P2P DataChannel on signaling peer_disconnected and notifies on open', async () => {
    const opened: string[] = [];
    const disconnected: string[] = [];
    const client = new P2PRoomClient({
      onRoomCreated: () => undefined,
      onRoomJoined: () => undefined,
      onPeerJoined: () => undefined,
      onPeerTransportChange: () => undefined,
      onPeerChannelOpen: (peerId) => opened.push(peerId),
      onPeerDisconnected: (peerId) => disconnected.push(peerId),
      onWireMessage: () => undefined,
      onError: () => undefined,
    });

    await client.hostRoom('wss://example.test/prod', 'host-1');
    const ws = MockWebSocket.instances[0] as MockWebSocket;
    ws.receiveJson({
      type: 'peer_joined',
      room_code: 'K7P2',
      peer_id: 'guest-1',
      peer_connection_id: 'c-guest-1',
      name: 'Nina',
      avatar: 'avatar-2',
    });
    await new Promise((r) => setTimeout(r, 0));

    const pc = MockRTCPeerConnection.instances[0] as MockRTCPeerConnection;
    const channel = pc.createdChannels[0] as MockDataChannel;
    channel.open();
    expect(opened).toEqual(['guest-1']);

    // WS disconnect while DataChannel is open must keep peer active.
    ws.receiveJson({
      type: 'peer_disconnected',
      peer_id: 'guest-1',
      connection_id: 'c-guest-1',
    });
    expect(disconnected).toEqual([]);
    expect(client.hasActivePeer('guest-1')).toBe(true);

    // Once the DataChannel also closes with no signaling ID, disconnect fires.
    channel.close();
    expect(disconnected).toEqual(['guest-1']);
    expect(client.hasActivePeer('guest-1')).toBe(false);

    client.disconnect();
  });
});
