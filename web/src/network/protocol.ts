/** Strict protocol types shared between signaling WebSocket and WebRTC P2P data channels. */

import type { BlackjackAction, BlackjackSettings, BlackjackView } from '../types/blackjack';
import type { GameAction, MatchSettings, PlayerView } from '../types/scala40';

export type GameType = 'scala40' | 'blackjack';

/** Maximum character count allowed in a single room chat message. */
export const MAX_CHAT_LENGTH = 160;

export type PeerTransport = 'host' | 'p2p' | 'relay' | 'bot';
export type PresenceStatus = 'online' | 'away' | 'offline';
export type RematchVote = 'accepted' | 'declined';

export interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string;
  text: string;
  timestamp: number;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  avatar: string;
  is_host: boolean;
  is_bot?: boolean;
  transport: PeerTransport;
}

export type WireMessage =
  | {
      type: 'lobby_sync';
      room_code: string;
      host_id: string;
      players: LobbyPlayer[];
      settings: MatchSettings;
      game_type?: GameType;
      blackjack_settings?: BlackjackSettings;
    }
  | {
      type: 'profile_update';
      peer_id: string;
      name: string;
      avatar: string;
    }
  | {
      type: 'sync_request';
      peer_id: string;
      name: string;
      avatar: string;
    }
  | {
      type: 'seat_assigned';
      seat_id: string;
    }
  | {
      type: 'presence_ping';
      state: 'online' | 'away';
    }
  | {
      type: 'presence_sync';
      statuses: Record<string, PresenceStatus>;
    }
  | {
      type: 'rematch_vote';
      status: RematchVote | 'cancel';
    }
  | {
      type: 'rematch_sync';
      round_number: number;
      votes: Record<string, RematchVote>;
    }
  | {
      type: 'chat_send';
      text: string;
    }
  | {
      type: 'chat_broadcast';
      message: ChatMessage;
    }
  | {
      type: 'chat_history';
      messages: ChatMessage[];
    }
  | {
      type: 'player_view';
      view: PlayerView;
    }
  | {
      type: 'game_action';
      player_id: string;
      action: GameAction;
    }
  | {
      type: 'blackjack_view';
      view: BlackjackView;
    }
  | {
      type: 'blackjack_action';
      player_id: string;
      action: BlackjackAction;
    }
  | {
      type: 'action_error';
      message: string;
    }
  | {
      type: 'host_closing';
      message: string;
    };

export type SignalPayload =
  | { kind: 'sdp'; description: RTCSessionDescriptionInit }
  | { kind: 'ice'; candidate: RTCIceCandidateInit }
  | { kind: 'wire'; message: WireMessage };

export type ClientSignalRequest =
  | { action: 'create_room'; peer_id: string; room_code?: string }
  | { action: 'join_room'; room_code: string; peer_id: string; name: string; avatar: string }
  | { action: 'close_room'; room_code: string; peer_id: string }
  | { action: 'signal'; target_connection_id: string; payload: SignalPayload }
  | { action: 'ping' };

export type ServerSignalEvent =
  | { type: 'room_created'; room_code: string; connection_id: string }
  | { type: 'room_joined'; room_code: string; host_connection_id: string; connection_id: string }
  | { type: 'host_reconnected'; room_code: string; host_connection_id: string }
  | {
      type: 'peer_joined';
      room_code: string;
      peer_id: string;
      peer_connection_id: string;
      name: string;
      avatar: string;
    }
  | { type: 'peer_disconnected'; peer_id: string; connection_id: string }
  | { type: 'signal'; from_connection_id: string; payload: SignalPayload }
  | { type: 'pong' }
  | { type: 'error'; message: string };
