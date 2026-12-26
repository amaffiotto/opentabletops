import type { PeerTransport, ServerSignalEvent, SignalPayload, WireMessage } from './protocol';
import { SignalingClient } from './signalingClient';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

interface PeerLink {
  peerId: string;
  connectionId: string;
  pc: RTCPeerConnection | null;
  channel: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  transport: PeerTransport;
}

export interface RoomCallbacks {
  onRoomCreated: (roomCode: string) => void;
  onRoomJoined: (roomCode: string) => void;
  onPeerJoined: (peerId: string, name: string, avatar: string, transport: PeerTransport) => void;
  onPeerTransportChange: (peerId: string, transport: PeerTransport) => void;
  onPeerDisconnected: (peerId: string) => void;
  onWireMessage: (fromPeerId: string, message: WireMessage) => void;
  onError: (message: string) => void;
}

/**
 * Star-topology WebRTC P2P room transport with transparent signaling-relay fallback.
 * Sends messages directly over RTCDataChannel when open, and falls back to the
 * WebSocket signaling channel during negotiation or under restrictive NAT/CGNAT.
 */
export class P2PRoomClient {
  private readonly signaling = new SignalingClient();
  private readonly peersById = new Map<string, PeerLink>();
  private readonly peerIdByConnId = new Map<string, string>();
  private readonly callbacks: RoomCallbacks;

  private role: 'host' | 'guest' = 'host';
  private hostConnectionId = '';
  private hostPeerId = '__host__';

  /** Creates a room transport bound to the provided lifecycle callbacks. */
  constructor(callbacks: RoomCallbacks) {
    this.callbacks = callbacks;
  }

  /** Connects as room Host and requests a new (or reclaimed) 4-character room code. */
  async hostRoom(wsUrl: string, peerId: string, existingCode?: string): Promise<void> {
    this.disconnect();
    this.role = 'host';
    this.hostPeerId = peerId;
    await this.signaling.connect(wsUrl, this.signalingHandlers());
    this.signaling.send({
      action: 'create_room',
      peer_id: peerId,
      ...(existingCode ? { room_code: existingCode } : {}),
    });
  }

  /** Connects as Guest and joins an existing room by code with name and avatar. */
  async joinRoom(
    wsUrl: string,
    roomCode: string,
    peerId: string,
    name: string,
    avatar: string,
  ): Promise<void> {
    this.disconnect();
    this.role = 'guest';
    await this.signaling.connect(wsUrl, this.signalingHandlers());
    this.signaling.send({
      action: 'join_room',
      room_code: roomCode,
      peer_id: peerId,
      name,
      avatar,
    });
  }

  /** Sends a game or lobby message to a specific peer (Host -> Guest). */
  sendToPeer(peerId: string, message: WireMessage): void {
    const link = this.peersById.get(peerId);
    if (!link) {
      return;
    }
    this.sendOverLink(link, message);
  }

  /** Sends a game or lobby message from Guest to Host. */
  sendToHost(message: WireMessage): void {
    const link = this.peersById.get(this.hostPeerId);
    if (link) {
      this.sendOverLink(link, message);
      return;
    }
    if (this.hostConnectionId) {
      this.sendSignal(this.hostConnectionId, { kind: 'wire', message });
    }
  }

  /** Broadcasts a message to every connected Guest peer. */
  broadcastToGuests(message: WireMessage): void {
    for (const link of this.peersById.values()) {
      this.sendOverLink(link, message);
    }
  }

  /** Tears down all WebRTC peer connections and closes the signaling WebSocket. */
  disconnect(): void {
    for (const link of this.peersById.values()) {
      this.closeLink(link);
    }
    this.peersById.clear();
    this.peerIdByConnId.clear();
    this.hostConnectionId = '';
    this.signaling.close();
  }

  /** Returns the signaling WebSocket handler object. */
  private signalingHandlers() {
    return {
      onEvent: (event: ServerSignalEvent) => {
        void this.handleServerEvent(event);
      },
      onClose: () => {
        this.callbacks.onError('Connessione al server interrotta. Ricarica la pagina per rientrare.');
      },
      onError: (message: string) => {
        this.callbacks.onError(message);
      },
    };
  }

  /** Routes incoming server signaling events to the appropriate handler. */
  private async handleServerEvent(event: ServerSignalEvent): Promise<void> {
    switch (event.type) {
      case 'room_created':
        this.callbacks.onRoomCreated(event.room_code);
        return;
      case 'room_joined':
        this.handleRoomJoined(event.room_code, event.host_connection_id);
        return;
      case 'peer_joined':
        await this.handlePeerJoined(
          event.peer_id,
          event.peer_connection_id,
          event.name,
          event.avatar,
        );
        return;
      case 'peer_disconnected':
        this.handlePeerDisconnected(event.peer_id, event.connection_id);
        return;
      case 'signal':
        await this.handleIncomingSignal(event.from_connection_id, event.payload);
        return;
      case 'error':
        this.callbacks.onError(event.message);
        return;
      case 'pong':
        return;
    }
  }

  /** Registers the Host link locally when the Guest finishes joining a room. */
  private handleRoomJoined(roomCode: string, hostConnId: string): void {
    this.hostConnectionId = hostConnId;
    this.hostPeerId = '__host__';
    this.registerLink(this.hostPeerId, hostConnId, false);
    this.callbacks.onRoomJoined(roomCode);
  }

  /** Initiates WebRTC offer toward a newly joined or reconnecting Guest peer. */
  private async handlePeerJoined(
    peerId: string,
    connId: string,
    name: string,
    avatar: string,
  ): Promise<void> {
    const existing = this.peersById.get(peerId);
    if (existing) {
      this.peerIdByConnId.delete(existing.connectionId);
      this.closeLink(existing);
    }

    const link = this.registerLink(peerId, connId, true);
    this.callbacks.onPeerJoined(peerId, name, avatar, link.transport);
    await this.createAndSendOffer(link);
  }

  /** Removes a peer link if its connection ID matches the disconnected socket. */
  private handlePeerDisconnected(peerId: string, connId: string): void {
    const existing = this.peersById.get(peerId);
    if (!existing || existing.connectionId !== connId) {
      return;
    }
    this.closeLink(existing);
    this.peersById.delete(peerId);
    this.peerIdByConnId.delete(connId);
    this.callbacks.onPeerDisconnected(peerId);
  }

  /** Creates a tracked `PeerLink` and attaches WebRTC callbacks when available. */
  private registerLink(peerId: string, connectionId: string, isInitiator: boolean): PeerLink {
    const link: PeerLink = {
      peerId,
      connectionId,
      pc: null,
      channel: null,
      pendingIce: [],
      transport: 'relay',
    };

    this.peersById.set(peerId, link);
    this.peerIdByConnId.set(connectionId, peerId);

    if (typeof RTCPeerConnection === 'undefined') {
      return link;
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    link.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal(link.connectionId, { kind: 'ice', candidate: ev.candidate.toJSON() });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        this.setTransport(link, 'relay');
      }
    };

    if (isInitiator) {
      const channel = pc.createDataChannel('opentabletop', { ordered: true });
      this.bindDataChannel(link, channel);
    } else {
      pc.ondatachannel = (ev) => {
        this.bindDataChannel(link, ev.channel);
      };
    }

    return link;
  }

  /** Binds open/close/message handlers onto a peer's `RTCDataChannel`. */
  private bindDataChannel(link: PeerLink, channel: RTCDataChannel): void {
    link.channel = channel;

    channel.onopen = () => {
      this.setTransport(link, 'p2p');
    };
    channel.onclose = () => {
      this.setTransport(link, 'relay');
    };
    channel.onerror = () => {
      this.setTransport(link, 'relay');
    };
    channel.onmessage = (ev) => {
      if (typeof ev.data !== 'string') {
        return;
      }
      try {
        const message = JSON.parse(ev.data) as WireMessage;
        this.callbacks.onWireMessage(link.peerId, message);
      } catch {
        this.callbacks.onError('Messaggio ricevuto dal tavolo non valido.');
      }
    };
  }

  /** Creates and sends an SDP offer to a Guest peer. */
  private async createAndSendOffer(link: PeerLink): Promise<void> {
    if (!link.pc) {
      return;
    }
    try {
      const offer = await link.pc.createOffer();
      await link.pc.setLocalDescription(offer);
      if (link.pc.localDescription) {
        this.sendSignal(link.connectionId, {
          kind: 'sdp',
          description: link.pc.localDescription.toJSON(),
        });
      }
    } catch {
      this.setTransport(link, 'relay');
    }
  }

  /** Processes incoming SDP descriptions, Trickle-ICE candidates, or relayed wire messages. */
  private async handleIncomingSignal(fromConnId: string, payload: SignalPayload): Promise<void> {
    const peerId = this.peerIdByConnId.get(fromConnId);
    if (!peerId) {
      return;
    }
    const link = this.peersById.get(peerId);
    if (!link) {
      return;
    }

    if (payload.kind === 'wire') {
      this.callbacks.onWireMessage(peerId, payload.message);
      return;
    }

    if (!link.pc) {
      return;
    }

    if (payload.kind === 'sdp') {
      await this.handleRemoteDescription(link, payload.description);
      return;
    }

    await this.handleRemoteIceCandidate(link, payload.candidate);
  }

  /** Sets the remote SDP description, drains buffered ICE candidates, and answers offers. */
  private async handleRemoteDescription(
    link: PeerLink,
    description: RTCSessionDescriptionInit,
  ): Promise<void> {
    const pc = link.pc;
    if (!pc) {
      return;
    }
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(description));
      await this.drainPendingIce(link);

      if (description.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (pc.localDescription) {
          this.sendSignal(link.connectionId, {
            kind: 'sdp',
            description: pc.localDescription.toJSON(),
          });
        }
      }
    } catch {
      this.setTransport(link, 'relay');
    }
  }

  /** Buffers Trickle-ICE candidates until the remote description is applied. */
  private async handleRemoteIceCandidate(
    link: PeerLink,
    candidate: RTCIceCandidateInit,
  ): Promise<void> {
    const pc = link.pc;
    if (!pc) {
      return;
    }
    if (!pc.remoteDescription) {
      link.pendingIce.push(candidate);
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // Non-fatal candidate rejection falls back cleanly to remaining paths or relay.
    }
  }

  /** Applies all queued ICE candidates once `remoteDescription` is set. */
  private async drainPendingIce(link: PeerLink): Promise<void> {
    const pc = link.pc;
    if (!pc || link.pendingIce.length === 0) {
      return;
    }
    const candidates = link.pendingIce.splice(0);
    for (const candidate of candidates) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidates.
      }
    }
  }

  /** Sends a `WireMessage` over direct WebRTC when open, or falls back to WebSocket relay. */
  private sendOverLink(link: PeerLink, message: WireMessage): void {
    if (link.channel && link.channel.readyState === 'open') {
      link.channel.send(JSON.stringify(message));
      return;
    }
    this.sendSignal(link.connectionId, { kind: 'wire', message });
  }

  /** Sends a signaling payload targeted at a specific WebSocket connection ID. */
  private sendSignal(targetConnId: string, payload: SignalPayload): void {
    this.signaling.send({
      action: 'signal',
      target_connection_id: targetConnId,
      payload,
    });
  }

  /** Updates transport indicator state and notifies listeners on change. */
  private setTransport(link: PeerLink, transport: PeerTransport): void {
    if (link.transport === transport) {
      return;
    }
    link.transport = transport;
    if (this.role === 'host') {
      this.callbacks.onPeerTransportChange(link.peerId, transport);
      return;
    }
    this.callbacks.onPeerTransportChange(this.hostPeerId, transport);
  }

  /** Closes a peer's data channel and RTCPeerConnection safely. */
  private closeLink(link: PeerLink): void {
    link.channel?.close();
    link.pc?.close();
    link.channel = null;
    link.pc = null;
  }
}
