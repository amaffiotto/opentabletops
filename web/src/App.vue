<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DeckAndDiscard from './components/DeckAndDiscard.vue';
import LeftRail from './components/LeftRail.vue';
import LobbyEntry from './components/LobbyEntry.vue';
import PlayerHand from './components/PlayerHand.vue';
import PlayerStrip from './components/PlayerStrip.vue';
import RightPanel from './components/RightPanel.vue';
import RulesModal from './components/RulesModal.vue';
import TableMelds from './components/TableMelds.vue';
import WaitingRoom from './components/WaitingRoom.vue';
import { useGameStore } from './stores/gameStore';
import { playErrorBeep } from './utils/sound';

const {
  state,
  isMyTurn,
  hasDirectP2p,
  createOnlineRoom,
  joinOnlineRoom,
  updateLobbyAvatar,
  startOnlineMatch,
  startLocalPractice,
  dispatchAction,
  setViewer,
  toggleAutoFollow,
  clearError,
  clearInviteCode,
  leaveTable,
} = useGameStore();

const selectedIds = ref<number[]>([]);
const stagedGroups = ref<number[][]>([]);
const rulesOpen = ref(false);
const alertMessage = ref<string | null>(null);
let alertTimer: ReturnType<typeof setTimeout> | null = null;

const inMatch = computed(() => state.mode === 'local' || state.mode === 'online-game');

const viewerPlayer = computed(() =>
  state.view?.players.find((p) => p.id === state.activeViewerId) ?? null,
);

const opponentPlayers = computed(() => {
  if (!state.view) {
    return [];
  }
  return state.view.players.filter((player) => player.id !== state.activeViewerId);
});

const canDrawDeck = computed(() => isMyTurn.value && state.view?.phase === 'draw');

const canDrawDiscard = computed(
  () =>
    isMyTurn.value &&
    state.view?.phase === 'draw' &&
    Boolean(state.view?.my_has_opened) &&
    state.view?.discard_top !== null,
);

const canPlay = computed(() => isMyTurn.value && state.view?.phase === 'play');

const topPrompt = computed(() => {
  if (!state.view) {
    return { tone: 'neutral' as const, title: '', hint: '' };
  }
  if (alertMessage.value) {
    return { tone: 'error' as const, title: 'Azione non consentita', hint: alertMessage.value };
  }
  if (state.view.winner_id) {
    const winner = state.view.players.find((p) => p.id === state.view?.winner_id);
    return {
      tone: 'win' as const,
      title: `Partita vinta da ${winner?.name ?? state.view.winner_id}`,
      hint:
        state.mode === 'local' || state.role === 'host'
          ? 'Avvia una nuova partita dal pannello a destra.'
          : 'In attesa che l’host avvii una nuova partita.',
    };
  }

  const active = state.view.players.find((p) => p.id === state.view?.current_turn_player_id);
  const activeName = active?.name ?? 'Giocatore';

  if (!isMyTurn.value) {
    return {
      tone: 'wait' as const,
      title: `Turno di ${activeName}`,
      hint: 'Attendi che finisca la sua mossa.',
    };
  }
  if (state.view.phase === 'draw') {
    return {
      tone: 'draw' as const,
      title: `Tocca a ${activeName}: pesca una carta`,
      hint: state.view.my_has_opened
        ? 'Clicca sul mazzo oppure sugli scarti per iniziare il turno.'
        : 'Clicca sul mazzo per iniziare il turno.',
    };
  }
  if (state.view.must_use_joker_id !== null) {
    return {
      tone: 'play' as const,
      title: `Tocca a ${activeName}: gioca il Jolly raccolto`,
      hint: 'Inserisci il Jolly in una combinazione o attaccalo prima di scartare.',
    };
  }
  return {
    tone: 'play' as const,
    title: `Tocca a ${activeName}: cala o scarta`,
    hint: state.view.my_has_opened
      ? 'Seleziona carte per calare o attaccare, oppure scegli 1 carta e premi Scarta.'
      : 'Apri con almeno 40 punti, oppure seleziona 1 carta e premi Scarta.',
  };
});

watch(
  () => state.activeViewerId,
  () => {
    selectedIds.value = [];
    stagedGroups.value = [];
    alertMessage.value = null;
  },
);

watch(
  () => state.errorMessage,
  (message) => {
    if (message && inMatch.value) {
      triggerRejection(message);
    }
  },
);

/** Plays the error beep and flashes a red explanation in the top prompt bar. */
function triggerRejection(reason: string): void {
  playErrorBeep();
  alertMessage.value = reason;
  if (alertTimer) {
    clearTimeout(alertTimer);
  }
  alertTimer = setTimeout(() => {
    alertMessage.value = null;
  }, 2600);
}

/** Explains why drawing from the deck is currently blocked. */
function handleDeckRejection(): void {
  if (!state.view) {
    return;
  }
  if (state.view.phase === 'game_over') {
    triggerRejection('La partita è terminata: inizia una nuova partita.');
    return;
  }
  if (!isMyTurn.value) {
    triggerRejection('Non è il tuo turno: non puoi pescare dal mazzo.');
    return;
  }
  triggerRejection('Hai già pescato in questo turno: ora cala o scarta una carta.');
}

/** Explains why drawing from the discard pile is currently blocked. */
function handleDiscardRejection(): void {
  if (!state.view) {
    return;
  }
  if (!isMyTurn.value) {
    triggerRejection('Non è il tuo turno: non puoi pescare dagli scarti.');
    return;
  }
  if (state.view.phase !== 'draw') {
    triggerRejection('Hai già pescato in questo turno: ora cala o scarta una carta.');
    return;
  }
  if (!state.view.my_has_opened) {
    triggerRejection('Puoi pescare dagli scarti solo dopo aver aperto con almeno 40 punti.');
    return;
  }
  triggerRejection('Non ci sono carte disponibili negli scarti.');
}

/** Toggles selection state for a card in the active viewer's hand. */
function toggleCardSelection(cardId: number): void {
  clearError();
  if (selectedIds.value.includes(cardId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== cardId);
    return;
  }
  selectedIds.value = [...selectedIds.value, cardId];
}

/** Stages the currently selected cards as one group toward a >= 40 opening. */
function stageOpeningGroup(): void {
  if (selectedIds.value.length < 3) {
    return;
  }
  stagedGroups.value = [...stagedGroups.value, [...selectedIds.value]];
  selectedIds.value = [];
}

/** Submits all staged opening groups plus any valid current selection. */
function confirmOpen(): void {
  const groups = [...stagedGroups.value];
  if (selectedIds.value.length >= 3) {
    groups.push([...selectedIds.value]);
  }
  if (dispatchAction({ type: 'open_melds', groups })) {
    selectedIds.value = [];
    stagedGroups.value = [];
  }
}

/** Plays the currently selected cards as a new meld after opening. */
function handlePlayMeld(): void {
  if (dispatchAction({ type: 'play_meld', card_ids: [...selectedIds.value] })) {
    selectedIds.value = [];
  }
}

/** Attaches the single selected card onto an existing meld on the table. */
function handleAttachCard(meldId: number): void {
  const cardId = selectedIds.value[0];
  if (cardId === undefined) {
    return;
  }
  if (dispatchAction({ type: 'attach_card', meld_id: meldId, card_id: cardId })) {
    selectedIds.value = [];
  }
}

/** Swaps a Joker on the table with the single selected card from hand. */
function handleReplaceJoker(meldId: number, jokerId: number): void {
  const replacementId = selectedIds.value[0];
  if (replacementId === undefined) {
    return;
  }
  if (
    dispatchAction({
      type: 'replace_joker',
      meld_id: meldId,
      joker_id: jokerId,
      replacement_id: replacementId,
    })
  ) {
    selectedIds.value = [];
  }
}

/** Discards the single selected card and ends the active turn. */
function handleDiscard(): void {
  const cardId = selectedIds.value[0];
  if (cardId === undefined) {
    return;
  }
  if (dispatchAction({ type: 'discard', card_id: cardId })) {
    selectedIds.value = [];
  }
}

/** Starts a new round after a winner is declared. */
function handleStartNewRound(): void {
  selectedIds.value = [];
  stagedGroups.value = [];
  alertMessage.value = null;
  dispatchAction({ type: 'start_new_round' });
}
</script>

<template>
  <div class="min-h-screen flex flex-col lg:flex-row bg-[#302e2b] text-[#e8e6e1]">
    <LeftRail
      :in-room-or-game="state.mode !== 'idle'"
      @open-rules="rulesOpen = true"
      @start-local-practice="startLocalPractice"
      @leave-table="leaveTable"
    />

    <main class="flex-1 min-w-0 flex flex-col justify-center p-3 sm:p-5 lg:p-6">
      <LobbyEntry
        v-if="state.mode === 'idle'"
        :invite-room-code="state.inviteRoomCode"
        :initial-name="state.myName"
        :initial-avatar="state.myAvatar"
        :connecting="state.connecting"
        :online-enabled="state.onlineEnabled"
        :error-message="state.errorMessage"
        @create-room="createOnlineRoom"
        @join-room="joinOnlineRoom"
        @clear-invite="clearInviteCode"
      />

      <WaitingRoom
        v-else-if="state.mode === 'online-lobby' && state.roomCode"
        :room-code="state.roomCode"
        :players="state.lobbyPlayers"
        :my-peer-id="state.myPeerId"
        :my-avatar="state.myAvatar"
        :is-host="state.role === 'host'"
        :error-message="state.errorMessage"
        @start-match="startOnlineMatch"
        @update-avatar="updateLobbyAvatar"
        @leave-room="leaveTable"
      />

      <div
        v-else-if="state.view"
        class="w-full max-w-[920px] mx-auto flex-1 flex flex-col justify-between gap-2.5"
      >
        <div
          :class="[
            'rounded-lg px-4 py-2.5 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 transition-colors',
            topPrompt.tone === 'error'
              ? 'bg-red-950/85 border-red-500 text-red-100 animate-reject'
              : topPrompt.tone === 'draw'
                ? 'bg-[#2a3822] border-[#81b64c]/70 text-white'
                : topPrompt.tone === 'win'
                  ? 'bg-[#2a3822] border-[#81b64c] text-white'
                  : 'bg-[#262421] border-[#3d3a36] text-white',
          ]"
        >
          <span class="text-sm sm:text-base font-extrabold tracking-tight">
            {{ topPrompt.title }}
          </span>
          <span
            :class="[
              'text-xs sm:text-sm',
              topPrompt.tone === 'error' ? 'text-red-200 font-medium' : 'text-white/70',
            ]"
          >
            {{ topPrompt.hint }}
          </span>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <PlayerStrip
            v-for="player in opponentPlayers"
            :key="player.id"
            :player="player"
            :is-current-turn="state.view.current_turn_player_id === player.id"
            :is-viewing="state.activeViewerId === player.id"
            :clickable="state.mode === 'local'"
            class="flex-1 min-w-[210px]"
            @select="setViewer"
          />
        </div>

        <div class="felt-board rounded-xl px-4 py-4 sm:px-6 sm:py-5 flex-1 flex flex-col justify-between gap-4 min-h-[270px]">
          <TableMelds
            :melds="state.view.table_melds"
            :can-interact="canPlay && state.view.my_has_opened"
            :has-single-selected-card="selectedIds.length === 1"
            @attach-to-meld="handleAttachCard"
            @replace-joker="handleReplaceJoker"
          />

          <DeckAndDiscard
            :deck-count="state.view.deck_count"
            :discard-top="state.view.discard_top"
            :discard-count="state.view.discard_count"
            :can-draw-deck="canDrawDeck"
            :can-draw-discard="canDrawDiscard"
            @draw-deck="dispatchAction({ type: 'draw_from_deck' })"
            @draw-discard="dispatchAction({ type: 'draw_from_discard' })"
            @reject-deck="handleDeckRejection"
            @reject-discard="handleDiscardRejection"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <PlayerStrip
            v-if="viewerPlayer"
            :player="viewerPlayer"
            :is-current-turn="state.view.current_turn_player_id === viewerPlayer.id"
            is-viewing
          />

          <PlayerHand
            :hand="state.view.my_hand"
            :selected-ids="selectedIds"
            :staged-groups="stagedGroups"
            :has-opened="state.view.my_has_opened"
            :can-play="canPlay"
            :must-use-joker-id="state.view.must_use_joker_id"
            @toggle-card="toggleCardSelection"
            @clear-selection="selectedIds = []"
            @stage-group="stageOpeningGroup"
            @clear-staged-groups="stagedGroups = []"
            @confirm-open="confirmOpen"
            @play-meld="handlePlayMeld"
            @discard-selected="handleDiscard"
          />
        </div>
      </div>
    </main>

    <RightPanel
      v-if="inMatch && state.view"
      :view="state.view"
      :mode="state.mode === 'online-game' ? 'online-game' : 'local'"
      :is-host="state.role === 'host'"
      :room-code="state.roomCode"
      :has-direct-p2p="hasDirectP2p"
      :auto-follow-turn="state.autoFollowTurn"
      :error-message="state.errorMessage"
      @toggle-auto-follow="toggleAutoFollow"
      @start-new-round="handleStartNewRound"
      @clear-error="clearError"
    />

    <RulesModal :open="rulesOpen" @close="rulesOpen = false" />
  </div>
</template>
