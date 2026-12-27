<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import AppFooter from './components/AppFooter.vue';
import ChatPanel from './components/ChatPanel.vue';
import DeckAndDiscard from './components/DeckAndDiscard.vue';
import DrawnCardOverlay from './components/DrawnCardOverlay.vue';
import LeaveConfirmModal from './components/LeaveConfirmModal.vue';
import LeftRail from './components/LeftRail.vue';
import LegalModal, { type LegalTab } from './components/LegalModal.vue';
import LobbyEntry from './components/LobbyEntry.vue';
import NotFoundPage from './components/NotFoundPage.vue';
import PlayerHand from './components/PlayerHand.vue';
import PlayerStrip from './components/PlayerStrip.vue';
import RoundOverOverlay from './components/RoundOverOverlay.vue';
import RulesModal from './components/RulesModal.vue';
import TableMelds from './components/TableMelds.vue';
import TurnBannerOverlay from './components/TurnBannerOverlay.vue';
import WaitingRoom from './components/WaitingRoom.vue';
import { translateErrorMessage, useI18n } from './i18n';
import { useGameStore } from './stores/gameStore';
import type { Card } from './types/scala40';
import { isKnownAppPath } from './utils/routing';
import {
  isSoundMuted,
  playCardDiscardSound,
  playCardDrawSound,
  playCardFlipSound,
  playErrorBeep,
  playLossSound,
  playMeldSound,
  playSelectTick,
  playTurnChime,
  playWinSound,
  toggleSoundMuted,
} from './utils/sound';

const { locale, t } = useI18n();

const {
  state,
  isMyTurn,
  hasDirectP2p,
  createOnlineRoom,
  joinOnlineRoom,
  updateMatchSettings,
  updateLobbyAvatar,
  startOnlineMatch,
  dispatchAction,
  voteRematch,
  sendChatMessage,
  setChatOpen,
  forfeitAndStay,
  forfeitAndLeave,
  clearError,
  clearInviteCode,
  leaveTable,
} = useGameStore();

const selectedIds = ref<number[]>([]);
const stagedGroups = ref<number[][]>([]);
const rulesOpen = ref(false);
const leaveModalOpen = ref(false);
const legalOpen = ref(false);
const legalTab = ref<LegalTab>('privacy');
const soundMuted = ref(isSoundMuted());

/** Opens the bilingual Privacy Policy / Terms of Service modal on the requested tab. */
function openLegal(tab: LegalTab): void {
  legalTab.value = tab;
  legalOpen.value = true;
}
const isNotFound = ref(
  typeof window !== 'undefined' ? !isKnownAppPath(window.location.pathname) : false,
);

const DEFAULT_TITLE = 'OpenTableTops — Scala 40 online gratis con gli amici';

/** Updates robots meta and document title so SPA 404 routes are never indexed as soft 404s. */
function syncSeoMeta(notFound: boolean): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.title = notFound ? '404 — OpenTableTops' : DEFAULT_TITLE;
  const robotsMeta = document.querySelector('meta[name="robots"]');
  if (robotsMeta) {
    robotsMeta.setAttribute('content', notFound ? 'noindex, nofollow' : 'index, follow');
  }
}

/** Updates the 404 flag when browser history navigation changes `location.pathname`. */
function handlePopState(): void {
  isNotFound.value = !isKnownAppPath(window.location.pathname);
}

watch(isNotFound, (notFound) => syncSeoMeta(notFound), { immediate: true });

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', handlePopState);
}

const alertMessage = ref<string | null>(null);
const turnBannerVisible = ref(false);
const newlyDrawnCardId = ref<number | null>(null);
const animCard = ref<Card | null>(null);
const animStage = ref<'start' | 'flip' | 'glide' | null>(null);

let alertTimer: ReturnType<typeof setTimeout> | null = null;
let turnBannerTimer: ReturnType<typeof setTimeout> | null = null;
const animTimers: Array<ReturnType<typeof setTimeout>> = [];
let prevHandIds = new Set<number>();
let prevRound = 0;
let prevIsMyTurn = false;
let prevPhase: string | null = null;

const inMatch = computed(() => state.mode === 'online-game');

const footerContext = computed(() => {
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';
  return `mode=${state.mode}, role=${state.role}, lang=${locale.value}, viewport=${viewport}`;
});

const viewerPlayer = computed(
  () => state.view?.players.find((p) => p.id === state.activeViewerId) ?? null,
);

const opponentPlayers = computed(() => {
  if (!state.view) {
    return [];
  }
  return state.view.players.filter((player) => player.id !== state.activeViewerId);
});

const singleSelectedCard = computed<Card | null>(() => {
  if (selectedIds.value.length !== 1 || !state.view) {
    return null;
  }
  const targetId = selectedIds.value[0];
  return state.view.my_hand.find((card) => card.id === targetId) ?? null;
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
    return {
      tone: 'error' as const,
      title: t.value.game.actionBlocked,
      hint: translateErrorMessage(alertMessage.value, locale.value),
    };
  }
  if (state.hostNotice) {
    return {
      tone: 'error' as const,
      title: translateErrorMessage(state.hostNotice, locale.value),
      hint: t.value.game.hostClosedHint,
    };
  }
  if (state.view.winner_id) {
    const winner = state.view.players.find((p) => p.id === state.view?.winner_id);
    return {
      tone: 'win' as const,
      title: t.value.game.winnerTitle(winner?.name ?? state.view.winner_id),
      hint: t.value.game.winnerHint,
    };
  }

  const active = state.view.players.find((p) => p.id === state.view?.current_turn_player_id);
  const activeName = active?.name ?? t.value.game.playerFallback;

  if (!isMyTurn.value) {
    return {
      tone: 'wait' as const,
      title: t.value.game.turnOf(activeName),
      hint: t.value.game.waitHint,
    };
  }
  if (state.view.phase === 'draw') {
    return {
      tone: 'draw' as const,
      title: t.value.game.yourTurnTitle,
      hint: state.view.my_has_opened ? t.value.game.drawDeckOrDiscard : t.value.game.drawDeckOnly,
    };
  }
  if (state.view.must_use_joker_id !== null) {
    return {
      tone: 'play' as const,
      title: t.value.game.jokerTurnTitle,
      hint: t.value.game.jokerTurnHint,
    };
  }
  return {
    tone: 'play' as const,
    title: t.value.game.playTurnTitle,
    hint: state.view.my_has_opened ? t.value.game.playOpenedHint : t.value.game.playUnopenedHint,
  };
});

watch(
  () => state.view,
  (nextView) => {
    if (!nextView) {
      resetViewTracking();
      return;
    }

    const roundChanged = nextView.round_number !== prevRound;
    if (roundChanged) {
      selectedIds.value = [];
      stagedGroups.value = [];
      newlyDrawnCardId.value = null;
      clearDrawAnimation();
      prevHandIds = new Set(nextView.my_hand.map((c) => c.id));
      prevRound = nextView.round_number;
    } else {
      pruneSelectionsToHand(nextView.my_hand);
      detectDrawnCard(nextView);
      prevHandIds = new Set(nextView.my_hand.map((c) => c.id));
    }

    const nowMyTurn = nextView.current_turn_player_id === state.activeViewerId;
    if (nowMyTurn && (!prevIsMyTurn || roundChanged) && nextView.phase === 'draw') {
      newlyDrawnCardId.value = null;
      showTurnBanner();
      playTurnChime();
    } else if (!nowMyTurn || nextView.phase !== 'draw') {
      hideTurnBanner();
    }

    if (!nowMyTurn && prevIsMyTurn && nextView.phase === 'draw') {
      newlyDrawnCardId.value = null;
    }
    if (nextView.phase === 'game_over' && prevPhase !== 'game_over') {
      if (nextView.winner_id === state.activeViewerId) {
        playWinSound();
      } else {
        playLossSound();
      }
    }

    prevIsMyTurn = nowMyTurn;
    prevPhase = nextView.phase;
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

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', handlePopState);
  }
  clearDrawAnimation();
  hideTurnBanner();
  if (alertTimer) {
    clearTimeout(alertTimer);
  }
});

/** Displays the floating center turn alert briefly when it becomes the player's turn. */
function showTurnBanner(): void {
  hideTurnBanner();
  turnBannerVisible.value = true;
  turnBannerTimer = setTimeout(() => {
    turnBannerVisible.value = false;
    turnBannerTimer = null;
  }, 2100);
}

/** Hides the floating turn banner and clears its timer cleanly. */
function hideTurnBanner(): void {
  turnBannerVisible.value = false;
  if (turnBannerTimer) {
    clearTimeout(turnBannerTimer);
    turnBannerTimer = null;
  }
}

/** Clears local tracking refs when leaving a match. */
function resetViewTracking(): void {
  selectedIds.value = [];
  stagedGroups.value = [];
  alertMessage.value = null;
  newlyDrawnCardId.value = null;
  hideTurnBanner();
  clearDrawAnimation();
  prevHandIds = new Set();
  prevRound = 0;
  prevIsMyTurn = false;
  prevPhase = null;
}

/** Keeps only card IDs that still exist in hand so Host rejections never wipe Guest selections. */
function pruneSelectionsToHand(hand: Card[]): void {
  const validIds = new Set(hand.map((c) => c.id));
  selectedIds.value = selectedIds.value.filter((id) => validIds.has(id));
  stagedGroups.value = stagedGroups.value
    .map((group) => group.filter((id) => validIds.has(id)))
    .filter((group) => group.length > 0);
}

/** Detects a newly drawn card entering the active player's hand and launches its flip animation. */
function detectDrawnCard(nextView: NonNullable<typeof state.view>): void {
  const isNowMyPlay =
    nextView.current_turn_player_id === state.activeViewerId &&
    nextView.phase === 'play' &&
    prevPhase === 'draw';
  if (!isNowMyPlay) {
    return;
  }
  const drawn = nextView.my_hand.find((card) => !prevHandIds.has(card.id));
  if (!drawn) {
    return;
  }
  newlyDrawnCardId.value = drawn.id;
  startDrawAnimation(drawn);
}

/** Runs the 3D flip-and-glide sequence for a freshly drawn card. */
function startDrawAnimation(card: Card): void {
  clearDrawAnimation();
  animCard.value = card;
  animStage.value = 'start';
  playCardDrawSound();

  animTimers.push(
    setTimeout(() => {
      animStage.value = 'flip';
      playCardFlipSound();
    }, 60),
  );
  animTimers.push(
    setTimeout(() => {
      animStage.value = 'glide';
    }, 1050),
  );
  animTimers.push(
    setTimeout(() => {
      animCard.value = null;
      animStage.value = null;
    }, 1700),
  );
}

/** Cancels any pending drawn-card animation timers cleanly. */
function clearDrawAnimation(): void {
  for (const timer of animTimers) {
    clearTimeout(timer);
  }
  animTimers.length = 0;
  animCard.value = null;
  animStage.value = null;
}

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

/** Handles clicking the logo or Exit button: asks confirmation with forfeit if a hand is live. */
function handleRequestHome(): void {
  if (state.mode === 'online-game' && state.view && state.view.phase !== 'game_over') {
    leaveModalOpen.value = true;
    return;
  }
  leaveTable();
}

/** Forfeits the current hand while remaining in the room to see the streak and Play Again. */
function handleForfeitStay(): void {
  leaveModalOpen.value = false;
  forfeitAndStay();
}

/** Forfeits the current hand and returns to the home lobby. */
async function handleForfeitLeave(): Promise<void> {
  leaveModalOpen.value = false;
  await forfeitAndLeave();
}

/** Toggles global subtle sound effects mute state. */
function handleToggleMute(): void {
  soundMuted.value = toggleSoundMuted();
  if (!soundMuted.value) {
    playSelectTick();
  }
}

/** Explains why drawing from the deck is currently blocked. */
function handleDeckRejection(): void {
  if (!state.view) {
    return;
  }
  if (state.view.phase === 'game_over') {
    triggerRejection(t.value.game.rejectRoundOver);
    return;
  }
  if (!isMyTurn.value) {
    triggerRejection(t.value.game.rejectNotYourTurn);
    return;
  }
  triggerRejection(t.value.game.rejectAlreadyDrew);
}

/** Explains why drawing from the discard pile is currently blocked. */
function handleDiscardRejection(): void {
  if (!state.view) {
    return;
  }
  if (!isMyTurn.value) {
    triggerRejection(t.value.game.rejectNotYourTurn);
    return;
  }
  if (state.view.phase !== 'draw') {
    triggerRejection(t.value.game.rejectAlreadyDrew);
    return;
  }
  if (!state.view.my_has_opened) {
    triggerRejection(t.value.game.rejectDiscardLocked);
    return;
  }
  triggerRejection(t.value.game.rejectDiscardEmpty);
}

/** Toggles selection state for a card in hand with a soft tick cue. */
function toggleCardSelection(cardId: number): void {
  clearError();
  playSelectTick();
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
  playSelectTick();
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
    playMeldSound();
    if (state.role === 'host') {
      selectedIds.value = [];
      stagedGroups.value = [];
    }
  }
}

/** Plays the currently selected cards as a new meld after opening. */
function handlePlayMeld(): void {
  if (dispatchAction({ type: 'play_meld', card_ids: [...selectedIds.value] })) {
    playMeldSound();
    if (state.role === 'host') {
      selectedIds.value = [];
    }
  }
}

/** Attaches the single selected card onto an existing meld on the table. */
function handleAttachCard(meldId: number): void {
  const cardId = selectedIds.value[0];
  if (cardId === undefined) {
    return;
  }
  if (dispatchAction({ type: 'attach_card', meld_id: meldId, card_id: cardId })) {
    playMeldSound();
    if (state.role === 'host') {
      selectedIds.value = [];
    }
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
    playMeldSound();
    if (state.role === 'host') {
      selectedIds.value = [];
    }
  }
}

/** Discards the single selected card and ends the active turn. */
function handleDiscard(): void {
  const cardId = selectedIds.value[0];
  if (cardId === undefined) {
    return;
  }
  if (dispatchAction({ type: 'discard', card_id: cardId })) {
    playCardDiscardSound();
    newlyDrawnCardId.value = null;
    clearDrawAnimation();
    if (state.role === 'host') {
      selectedIds.value = [];
    }
  }
}

/** Submits a rematch vote (`accepted`, `declined`, or `cancel`) cleanly. */
function handleRematchVote(status: 'accepted' | 'declined' | 'cancel'): void {
  if (status === 'accepted') {
    selectedIds.value = [];
    stagedGroups.value = [];
    alertMessage.value = null;
    newlyDrawnCardId.value = null;
    hideTurnBanner();
    clearDrawAnimation();
  }
  voteRematch(status);
}
</script>

<template>
  <NotFoundPage v-if="isNotFound" />

  <div
    v-else
    :class="[
      'flex flex-col lg:flex-row bg-[#302e2b] text-[#e8e6e1]',
      inMatch ? 'h-dvh max-h-dvh overflow-hidden' : 'min-h-dvh',
    ]"
  >
    <LeftRail
      :in-room-or-game="state.mode !== 'idle'"
      :room-code="state.roomCode"
      :has-direct-p2p="hasDirectP2p"
      :sound-muted="soundMuted"
      :chat-open="state.chatOpen"
      :unread-chat-count="state.unreadChatCount"
      @request-home="handleRequestHome"
      @open-rules="rulesOpen = true"
      @toggle-mute="handleToggleMute"
      @toggle-chat="setChatOpen(!state.chatOpen)"
    />

    <main
      :class="[
        'flex-1 min-w-0 flex flex-col',
        inMatch
          ? 'min-h-0 justify-center p-2 sm:p-4 lg:p-5 overflow-hidden'
          : 'justify-between home-main',
      ]"
    >
      <div
        v-if="!inMatch"
        class="flex-1 w-full flex flex-col items-center justify-center min-h-0"
      >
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
          @open-rules="rulesOpen = true"
        />

        <WaitingRoom
          v-else-if="state.mode === 'online-lobby' && state.roomCode"
          :room-code="state.roomCode"
          :players="state.lobbyPlayers"
          :my-peer-id="state.myPeerId"
          :my-avatar="state.myAvatar"
          :is-host="state.role === 'host'"
          :match-settings="state.matchSettings"
          :presence-by-player-id="state.presenceByPlayerId"
          :error-message="state.errorMessage"
          @start-match="startOnlineMatch"
          @update-avatar="updateLobbyAvatar"
          @update-settings="updateMatchSettings"
          @leave-room="leaveTable"
        />
      </div>

      <div
        v-else-if="state.view"
        class="w-full max-w-[1040px] mx-auto flex-1 min-h-0 flex flex-col gap-1.5 sm:gap-2"
      >
        <div
          :class="[
            'shrink-0 rounded-lg px-3 py-1.5 sm:px-4 sm:py-2 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 transition-colors',
            topPrompt.tone === 'error'
              ? 'bg-red-950/85 border-red-500 text-red-100 animate-reject'
              : topPrompt.tone === 'draw'
                ? 'bg-[#2a3822] border-[#81b64c]/70 text-white'
                : topPrompt.tone === 'win'
                  ? 'bg-[#2a3822] border-[#81b64c] text-white'
                  : 'bg-[#262421] border-[#3d3a36] text-white',
          ]"
        >
          <span class="text-xs sm:text-sm font-extrabold tracking-tight">
            {{ topPrompt.title }}
          </span>
          <span
            :class="[
              'text-[11px] sm:text-xs',
              topPrompt.tone === 'error' ? 'text-red-200 font-medium' : 'text-white/70',
            ]"
          >
            {{ topPrompt.hint }}
          </span>
        </div>

        <div class="shrink-0 flex flex-wrap items-center justify-between gap-1.5">
          <PlayerStrip
            v-for="player in opponentPlayers"
            :key="player.id"
            :player="player"
            :is-current-turn="state.view.current_turn_player_id === player.id"
            :is-viewing="false"
            :presence="state.presenceByPlayerId[player.id] ?? 'online'"
            :scoring-enabled="state.view.scoring_enabled"
            :point-limit="state.view.point_limit"
            class="flex-1 min-w-[155px]"
          />
        </div>

        <div class="felt-board relative rounded-xl px-3 py-2.5 sm:px-6 sm:py-4 flex-1 min-h-0 flex flex-col justify-between gap-2 overflow-hidden">
          <TurnBannerOverlay
            :visible="turnBannerVisible"
            :title="t.game.yourTurnBanner"
            :subtitle="t.game.drawBannerSub"
          />

          <TableMelds
            :melds="state.view.table_melds"
            :can-interact="canPlay && state.view.my_has_opened"
            :selected-card="singleSelectedCard"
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

          <DrawnCardOverlay :card="animCard" :stage="animStage" />

          <RoundOverOverlay
            v-if="state.view.phase === 'game_over'"
            :players="state.view.players"
            :winner-id="state.view.winner_id"
            :match-winner-id="state.view.match_winner_id"
            :forfeited-player-id="state.view.forfeited_player_id"
            :scoring-enabled="state.view.scoring_enabled"
            :point-limit="state.view.point_limit"
            :rematch-votes="state.rematchVotes"
            :presence-by-player-id="state.presenceByPlayerId"
            :my-peer-id="state.myPeerId"
            @vote-rematch="handleRematchVote"
            @go-home="leaveTable"
          />
        </div>

        <div class="shrink-0 flex flex-col gap-1">
          <PlayerStrip
            v-if="viewerPlayer"
            :player="viewerPlayer"
            :is-current-turn="state.view.current_turn_player_id === viewerPlayer.id"
            :presence="state.presenceByPlayerId[viewerPlayer.id] ?? 'online'"
            :scoring-enabled="state.view.scoring_enabled"
            :point-limit="state.view.point_limit"
            is-viewing
          />

          <PlayerHand
            :hand="state.view.my_hand"
            :round-number="state.view.round_number"
            :selected-ids="selectedIds"
            :staged-groups="stagedGroups"
            :has-opened="state.view.my_has_opened"
            :can-play="canPlay"
            :must-use-joker-id="state.view.must_use_joker_id"
            :newly-drawn-card-id="newlyDrawnCardId"
            :conceal-card-id="animCard?.id ?? null"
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

      <AppFooter v-if="!inMatch" :context="footerContext" @open-legal="openLegal" />
    </main>

    <ChatPanel
      v-if="state.mode !== 'idle'"
      :open="state.chatOpen"
      :messages="state.chatMessages"
      :my-peer-id="state.myPeerId"
      @send="sendChatMessage"
      @close="setChatOpen(false)"
    />

    <LeaveConfirmModal
      :open="leaveModalOpen"
      @cancel="leaveModalOpen = false"
      @forfeit-stay="handleForfeitStay"
      @forfeit-leave="handleForfeitLeave"
    />

    <RulesModal :open="rulesOpen" :bug-context="footerContext" @close="rulesOpen = false" />

    <LegalModal
      :open="legalOpen"
      :active-tab="legalTab"
      @update:active-tab="legalTab = $event"
      @close="legalOpen = false"
    />
  </div>
</template>
