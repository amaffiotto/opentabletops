import type { PeerTransport, ServerSignalEvent, SignalPayload, WireMessage } from './protocol';
import { SignalingClient } from './signalingClient';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const RECONNECT_DELAYS_MS = [300, 1200, 2500, 4500];

interface PeerLink {
  peerId: string;
  connectionId: string;
  pc: RTCPeerConnection | null;
  channel: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  transport: PeerTransport;
}

type ActiveSession =
  | { role: 'host'; wsUrl: string; peerId: string; roomCode?: string }
  | {
      role: 'guest';
      wsUrl: string;
      roomCode: string;
      peerId: string;
      name: string;
      avatar: string;
    };

export interface RoomCallbacks {
  onRoomCreated: (roomCode: string) => void;
  onRoomJoined: (roomCode: string) => void;
  onPeerJoined: (peerId: string, name: string, avatar: string, transport: PeerTransport) => void;
  onPeerTransportChange: (peerId: string, transport: PeerTransport) => void;
  onPeerChannelOpen?: (peerId: string) => void;
  onPeerDisconnected: (peerId: string) => void;
  onHostConnectionLost?: () => void;
  onWireMessage: (fromPeerId: string, message: WireMessage) => void;
  onError: (message: string) => void;
}

/**
 * Star-topology WebRTC P2P room transport with transparent signaling-relay fallback
 * and automatic signaling reconnection when a mobile browser backgrounds or resumes.
 */
export class P2PRoomClient {
  private readonly signaling = new SignalingClient();
  private readonly peersById = new Map<string, PeerLink>();
  private readonly peerIdByConnId = new Map<string, string>();
  private readonly callbacks: RoomCallbacks;

  private role: 'host' | 'guest' = 'host';
  private hostConnectionId = '';
  private hostPeerId = '__host__';
  private activeSession: ActiveSession | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private reconnecting = false;
  private lifecycleBound = false;

  private readonly handleResumeEvent = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    if (!this.activeSession || this.signaling.isOpen() || this.reconnecting) {
      return;
    }
    this.clearReconnectTimer();
    void this.reconnectNow();
  };

  /** Creates a room transport bound to the provided lifecycle callbacks. */
  constructor(callbacks: RoomCallbacks) {
    this.callbacks = callbacks;
  }

  /** Connects as room Host and requests a new (or reclaimed) 4-character room code. */
  async hostRoom(wsUrl: string, peerId: string, existingCode?: string): Promise<void> {
    this.disconnect();
    this.role = 'host';
    this.hostPeerId = peerId;
    this.activeSession = {
      role: 'host',
      wsUrl,
      peerId,
      ...(existingCode ? { roomCode: existingCode } : {}),
    };
    this.bindLifecycleListeners();
    await this.signaling.connect(wsUrl, this.signalingHandlers());
    this.sendSessionHandshake(this.activeSession);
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
    this.activeSession = { role: 'guest', wsUrl, roomCode, peerId, name, avatar };
    this.bindLifecycleListeners();
    await this.signaling.connect(wsUrl, this.signalingHandlers());
    this.sendSessionHandshake(this.activeSession);
  }

  /** Updates stored Guest profile fields for future automatic reconnections. */
  updateGuestProfile(name: string, avatar: string): void {
    if (this.activeSession?.role === 'guest') {
      this.activeSession.name = name;
      this.activeSession.avatar = avatar;
    }
  }

  /** Updates the Guest peer ID after reclaiming a seated match slot on reconnect. */
  updateGuestPeerId(peerId: string): void {
    if (this.activeSession?.role === 'guest') {
      this.activeSession.peerId = peerId;
    }
  }

  /** Returns true when a peer has either a live signaling connection or an open DataChannel. */
  hasActivePeer(peerId: string): boolean {
    const link = this.peersById.get(peerId);
    if (!link) {
      return false;
    }
    if (link.channel?.readyState === 'open') {
      return true;
    }
    return link.connectionId.length > 0;
  }

  /** Returns true when the Guest can reach the Host over P2P or an open signaling socket. */
  isHostConnected(): boolean {
    const link = this.peersById.get(this.hostPeerId);
    if (link?.channel?.readyState === 'open') {
      return true;
    }
    return this.signaling.isOpen() && this.hostConnectionId.length > 0;
  }

  /** Explicitly notifies the signaling server that the Host is closing the room. */
  closeRoom(roomCode: string, peerId: string): void {
    this.signaling.send({
      action: 'close_room',
      room_code: roomCode,
      peer_id: peerId,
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

  /** Tears down all WebRTC peer connections, stops reconnects, and closes signaling. */
  disconnect(): void {
    this.activeSession = null;
    this.reconnectAttempts = 0;
    this.reconnecting = false;
    this.clearReconnectTimer();
    this.unbindLifecycleListeners();
    for (const link of this.peersById.values()) {
      this.closeLink(link);
    }
    this.peersById.clear();
    this.peerIdByConnId.clear();
    this.hostConnectionId = '';
    this.signaling.close();
  }

  /** Sends the initial create_room or join_room request for the current session. */
  private sendSessionHandshake(session: ActiveSession): void {
    if (session.role === 'host') {
      this.signaling.send({
        action: 'create_room',
        peer_id: session.peerId,
        ...(session.roomCode ? { room_code: session.roomCode } : {}),
      });
      return;
    }
    this.signaling.send({
      action: 'join_room',
      room_code: session.roomCode,
      peer_id: session.peerId,
      name: session.name,
      avatar: session.avatar,
    });
  }

  /** Binds browser visibility, pageshow, and online events for fast mobile resume. */
  private bindLifecycleListeners(): void {
    if (this.lifecycleBound) {
      return;
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleResumeEvent);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', this.handleResumeEvent);
      window.addEventListener('online', this.handleResumeEvent);
    }
    this.lifecycleBound = true;
  }

  /** Removes browser lifecycle listeners when the room client disconnects. */
  private unbindLifecycleListeners(): void {
    if (!this.lifecycleBound) {
      return;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleResumeEvent);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pageshow', this.handleResumeEvent);
      window.removeEventListener('online', this.handleResumeEvent);
    }
    this.lifecycleBound = false;
  }

  /** Cancels any pending reconnection backoff timer. */
  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /** Schedules a signaling WebSocket reconnection using capped backoff delays. */
  private scheduleReconnect(): void {
    if (!this.activeSession || this.reconnectTimer || this.reconnecting) {
      return;
    }
    const idx = Math.min(this.reconnectAttempts, RECONNECT_DELAYS_MS.length - 1);
    const delay = RECONNECT_DELAYS_MS[idx] ?? 4500;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.reconnectNow();
    }, delay);
  }

  /** Reopens the signaling WebSocket and replays the room handshake without dropping live P2P. */
  private async reconnectNow(): Promise<void> {
    const session = this.activeSession;
    if (!session || this.reconnecting || this.signaling.isOpen()) {
      return;
    }
    this.reconnecting = true;
    this.reconnectAttempts += 1;

    if (this.reconnectAttempts >= 3) {
      this.callbacks.onError('Riconnessione alla stanza in corso…');
    }

    try {
      await this.signaling.connect(session.wsUrl, this.signalingHandlers());
      if (this.activeSession !== session) {
        return;
      }
      this.sendSessionHandshake(session);
    } catch {
      if (this.activeSession === session) {
        this.reconnecting = false;
        this.scheduleReconnect();
      }
      return;
    }
    this.reconnecting = false;
  }

  /** Returns the signaling WebSocket handler object with mobile-safe auto-reconnect. */
  private signalingHandlers() {
    return {
      onEvent: (event: ServerSignalEvent) => {
        void this.handleServerEvent(event);
      },
      onClose: () => {
        if (!this.activeSession) {
          return;
        }
        if (this.role === 'guest' && !this.hasOpenHostChannel()) {
          this.callbacks.onHostConnectionLost?.();
        }
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          return;
        }
        this.scheduleReconnect();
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
        this.reconnectAttempts = 0;
        if (this.activeSession?.role === 'host') {
          this.activeSession.roomCode = event.room_code;
        }
        this.callbacks.onRoomCreated(event.room_code);
        return;
      case 'room_joined':
        this.reconnectAttempts = 0;
        this.handleRoomJoined(event.room_code, event.host_connection_id);
        return;
      case 'host_reconnected':
        this.handleHostReconnected(event.host_connection_id);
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
    this.updateGuestHostLink(hostConnId);
    this.callbacks.onRoomJoined(roomCode);
  }

  /** Updates the Guest's signaling link when the Host reconnects after backgrounding. */
  private handleHostReconnected(hostConnId: string): void {
    if (this.role !== 'guest') {
      return;
    }
    this.updateGuestHostLink(hostConnId);
  }

  /** Points the Guest's Host link to `hostConnId`, preserving any open P2P DataChannel. */
  private updateGuestHostLink(hostConnId: string): void {
    this.hostConnectionId = hostConnId;
    this.hostPeerId = '__host__';
    const existing = this.peersById.get(this.hostPeerId);
    if (existing && existing.channel?.readyState === 'open') {
      this.peerIdByConnId.delete(existing.connectionId);
      existing.connectionId = hostConnId;
      this.peerIdByConnId.set(hostConnId, this.hostPeerId);
      return;
    }
    if (existing) {
      this.peerIdByConnId.delete(existing.connectionId);
      this.closeLink(existing);
    }
    this.registerLink(this.hostPeerId, hostConnId, false);
  }

  /** Initiates WebRTC offer toward a Guest, preserving an already-open P2P DataChannel. */
  private async handlePeerJoined(
    peerId: string,
    connId: string,
    name: string,
    avatar: string,
  ): Promise<void> {
    const existing = this.peersById.get(peerId);
    if (existing && existing.channel?.readyState === 'open') {
      this.peerIdByConnId.delete(existing.connectionId);
      existing.connectionId = connId;
      this.peerIdByConnId.set(connId, peerId);
      this.callbacks.onPeerJoined(peerId, name, avatar, 'p2p');
      return;
    }
    if (existing) {
      this.peerIdByConnId.delete(existing.connectionId);
      this.closeLink(existing);
    }

    const link = this.registerLink(peerId, connId, true);
    this.callbacks.onPeerJoined(peerId, name, avatar, link.transport);
    await this.createAndSendOffer(link);
  }

  /** Removes a peer's signaling ID, preserving any live open WebRTC DataChannel. */
  private handlePeerDisconnected(peerId: string, connId: string): void {
    const existing = this.peersById.get(peerId);
    if (!existing || existing.connectionId !== connId) {
      return;
    }
    this.peerIdByConnId.delete(connId);
    existing.connectionId = '';
    if (existing.channel?.readyState === 'open') {
      return;
    }
    this.closeLink(existing);
    this.peersById.delete(peerId);
    this.callbacks.onPeerDisconnected(peerId);
  }

  /** Returns true when the Guest currently has an open direct DataChannel to the Host. */
  private hasOpenHostChannel(): boolean {
    return this.peersById.get(this.hostPeerId)?.channel?.readyState === 'open';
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
        if (pc.connectionState === 'failed' && !link.connectionId) {
          this.dropDeadLink(link);
        }
      }
      if (pc.connectionState === 'closed' && !link.connectionId) {
        this.dropDeadLink(link);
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
      this.callbacks.onPeerChannelOpen?.(link.peerId);
    };
    channel.onclose = () => {
      this.setTransport(link, 'relay');
      if (!link.connectionId) {
        this.dropDeadLink(link);
      }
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
    if (!link.connectionId) {
      return;
    }
    this.sendSignal(link.connectionId, { kind: 'wire', message });
  }

  /** Removes a peer link once both signaling and DataChannel are gone, notifying listeners. */
  private dropDeadLink(link: PeerLink): void {
    const current = this.peersById.get(link.peerId);
    if (current !== link) {
      return;
    }
    this.peersById.delete(link.peerId);
    this.closeLink(link);
    if (this.role === 'host') {
      this.callbacks.onPeerDisconnected(link.peerId);
    } else {
      this.callbacks.onHostConnectionLost?.();
    }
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

  /** Closes a peer's data channel and RTCPeerConnection safely without re-entrant callbacks. */
  private closeLink(link: PeerLink): void {
    const channel = link.channel;
    const pc = link.pc;
    link.channel = null;
    link.pc = null;
    if (channel) {
      channel.onopen = null;
      channel.onclose = null;
      channel.onerror = null;
      channel.onmessage = null;
      channel.close();
    }
    if (pc) {
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.ondatachannel = null;
      pc.close();
    }
  }
}
