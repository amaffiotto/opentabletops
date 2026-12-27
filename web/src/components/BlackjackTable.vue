<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { translateErrorMessage, useI18n } from '../i18n';
import type { BlackjackAction, BlackjackHandView, BlackjackSeatView, BlackjackView } from '../types/blackjack';
import type { Card } from '../types/scala40';
import { resolveAvatarSrc } from '../utils/avatars';
import { evaluateBlackjackCards, type BlackjackCardScore } from '../utils/blackjackScore';
import {
  playCardDrawSound,
  playCardFlipSound,
  playErrorBeep,
  playLossSound,
  playSelectTick,
  playWinSound,
} from '../utils/sound';
import BlackjackCard from './BlackjackCard.vue';
import UiIcon from './UiIcon.vue';

const CHIP_VALUES = [1, 5, 25, 100, 500] as const;

const CHIP_STYLES: Record<number, string> = {
  1: 'bg-[#403d38] border-[#a8a298] text-white',
  5: 'bg-[#9e3e31] border-[#e69a8f] text-white',
  25: 'bg-[#335d3f] border-[#8fc49c] text-white',
  100: 'bg-[#2f496b] border-[#8fb0db] text-white',
  500: 'bg-[#7d5822] border-[#e0be7c] text-white',
};

const props = defineProps<{
  view: BlackjackView;
  myPeerId: string;
  isHost: boolean;
  errorMessage: string | null;
}>();

const emit = defineEmits<{
  action: [action: BlackjackAction];
  leave: [];
}>();

const { locale, t } = useI18n();
const betInput = ref(Math.min(25, Math.max(1, props.view.settings.starting_balance)));
const animating = ref(false);
const revealHoleCard = ref(false);
const revealedDealerCount = ref(2);
const scoredDealerCount = ref(0);
const showOutcome = ref(false);
const settledHandCounts = ref<Record<string, number>>({});
const frozenSeatStats = ref<
  Record<string, { balance: number; wins: number; losses: number; pushes: number }>
>({});

const timers: Array<ReturnType<typeof setTimeout>> = [];
const handTimers: Array<ReturnType<typeof setTimeout>> = [];
const pendingHandTargets = new Map<string, number>();

const mySeat = computed(
  () => props.view.seats.find((s) => s.id === props.myPeerId) ?? props.view.seats[0] ?? null,
);

const isBettingUi = computed(
  () =>
    !props.view.match_ended &&
    (props.view.phase === 'betting' || props.view.phase === 'round_over'),
);

const isWaitingOthersBet = computed(
  () =>
    props.view.phase === 'betting' &&
    mySeat.value !== null &&
    mySeat.value.pending_bet !== null,
);

const activeSeat = computed(() => props.view.seats[props.view.active_seat_index] ?? null);

const matchWinnerSeat = computed(() =>
  props.view.match_winner_id
    ? props.view.seats.find((s) => s.id === props.view.match_winner_id) ?? null
    : null,
);

const showMatchOver = computed(
  () => props.view.match_ended && showOutcome.value,
);

const targetProgressPct = computed(() => {
  const target = props.view.settings.winning_target;
  if (!target || !mySeat.value) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((displayedSeatBalance(mySeat.value) / target) * 100)));
});

const displayError = computed(() =>
  props.errorMessage ? translateErrorMessage(props.errorMessage, locale.value) : null,
);

const displayedDealerCards = computed<Array<{ card: Card | null; faceDown: boolean; key: string }>>(() => {
  const current = props.view;
  if (current.dealer_cards.length === 0) {
    return [];
  }
  if (current.dealer_hole_hidden) {
    return [
      { card: current.dealer_cards[0] ?? null, faceDown: false, key: `d-0-${current.round_number}` },
      { card: null, faceDown: true, key: `d-1-${current.round_number}` },
    ];
  }
  const maxShow = Math.max(1, Math.min(current.dealer_cards.length, revealedDealerCount.value));
  const out: Array<{ card: Card | null; faceDown: boolean; key: string }> = [];
  for (let i = 0; i < maxShow; i++) {
    out.push({
      card: current.dealer_cards[i] ?? null,
      faceDown: i === 1 && !revealHoleCard.value,
      key: `d-${i}-${current.round_number}`,
    });
  }
  return out;
});

const displayedDealerScoreCount = computed(() => {
  const current = props.view;
  if (current.dealer_cards.length === 0) {
    return 0;
  }
  if (current.dealer_hole_hidden) {
    return Math.min(1, scoredDealerCount.value);
  }
  return Math.min(current.dealer_cards.length, scoredDealerCount.value);
});

const displayedDealerEval = computed<BlackjackCardScore | null>(() => {
  const current = props.view;
  const visibleCount = displayedDealerScoreCount.value;
  if (visibleCount <= 0 || current.dealer_cards.length === 0) {
    return null;
  }
  const allowNaturalBj = visibleCount === 2 && !current.dealer_hole_hidden && revealHoleCard.value;
  return evaluateBlackjackCards(current.dealer_cards.slice(0, visibleCount), allowNaturalBj);
});

const displayedDealerScore = computed(() => {
  const score = displayedDealerEval.value;
  if (!score) {
    return null;
  }
  if (displayedDealerScoreCount.value === 1) {
    return String(score.total);
  }
  if (score.isBlackjack) {
    return t.value.blackjack.bjBadge;
  }
  if (score.isBust) {
    return `${score.total} • ${t.value.blackjack.bustBadge}`;
  }
  return `${score.isSoft ? t.value.blackjack.softPrefix : ''}${score.total}`;
});

const roundBanner = computed(() => {
  if (props.view.phase !== 'round_over' || !showOutcome.value || !mySeat.value) {
    return null;
  }
  const delta = mySeat.value.last_net_delta;
  const anyBj = mySeat.value.hands.some((h) => h.outcome === 'blackjack');
  if (anyBj && delta > 0) {
    return {
      text: `${t.value.blackjack.outcomeBlackjack} +${delta.toLocaleString()}`,
      tone: 'bg-[#1f3418]/95 border-[#81b64c] text-[#d7f0ba]',
    };
  }
  if (delta > 0) {
    return {
      text: `${t.value.blackjack.outcomeWin} +${delta.toLocaleString()}`,
      tone: 'bg-[#1f3418]/95 border-[#81b64c] text-[#d7f0ba]',
    };
  }
  if (delta === 0) {
    return {
      text: t.value.blackjack.outcomePush,
      tone: 'bg-[#332c19]/95 border-[#e5a93c]/80 text-[#f7dca1]',
    };
  }
  return {
    text: `${t.value.blackjack.outcomeLose} ${delta.toLocaleString()}`,
    tone: 'bg-[#361c1a]/95 border-[#b84a39] text-[#f5b7ae]',
  };
});

const standings = computed(() =>
  [...props.view.seats].sort((a, b) => b.balance - a.balance),
);

watch(
  () => props.view,
  (nextView) => {
    if (nextView.phase !== 'round_over') {
      const snapshot: Record<
        string,
        { balance: number; wins: number; losses: number; pushes: number }
      > = {};
      for (const seat of nextView.seats) {
        snapshot[seat.id] = {
          balance: seat.balance,
          wins: seat.wins,
          losses: seat.losses,
          pushes: seat.pushes,
        };
      }
      frozenSeatStats.value = snapshot;
    }

    if (nextView.phase === 'betting') {
      clearHandTimers();
      settledHandCounts.value = {};
      return;
    }

    for (const seat of nextView.seats) {
      seat.hands.forEach((hand, hIdx) => {
        const key = handKey(seat.id, hIdx);
        const currentSettled = settledHandCounts.value[key] ?? 0;
        const targetCount = hand.cards.length;
        if (targetCount < currentSettled) {
          pendingHandTargets.delete(key);
          settledHandCounts.value = {
            ...settledHandCounts.value,
            [key]: targetCount,
          };
          return;
        }
        if (targetCount > currentSettled && pendingHandTargets.get(key) !== targetCount) {
          pendingHandTargets.set(key, targetCount);
          const delayMs = currentSettled === 0 && targetCount >= 2 ? 620 : 480;
          handTimers.push(
            setTimeout(() => {
              if (pendingHandTargets.get(key) === targetCount) {
                pendingHandTargets.delete(key);
              }
              settledHandCounts.value = {
                ...settledHandCounts.value,
                [key]: Math.max(settledHandCounts.value[key] ?? 0, targetCount),
              };
            }, delayMs),
          );
        }
      });
    }
  },
  { immediate: true },
);

watch(
  () => [props.view.round_number, props.view.phase] as const,
  ([round, phase], prev) => {
    const prevRound = prev?.[0] ?? 0;
    const prevPhase = prev?.[1] ?? 'betting';
    if (phase === 'round_over' && prevPhase !== 'round_over' && props.view.dealer_cards.length > 0) {
      runDealerRevealAnimation(props.view, round !== prevRound);
      return;
    }
    if ((phase === 'player_turn' || phase === 'insurance') && round !== prevRound) {
      clearTimers();
      showOutcome.value = false;
      revealHoleCard.value = false;
      revealedDealerCount.value = 2;
      scoredDealerCount.value = 0;
      playCardDrawSound();
      animating.value = true;
      timers.push(
        setTimeout(() => {
          scoredDealerCount.value = 1;
        }, 480),
      );
      timers.push(
        setTimeout(() => {
          animating.value = false;
        }, 680),
      );
      return;
    }
    if (phase === 'betting') {
      clearTimers();
      animating.value = false;
      showOutcome.value = false;
      revealHoleCard.value = false;
      revealedDealerCount.value = 0;
      scoredDealerCount.value = 0;
    }
  },
  { immediate: true },
);

watch(
  () => props.errorMessage,
  (msg) => {
    if (msg) {
      playErrorBeep();
    }
  },
);

onBeforeUnmount(() => {
  clearTimers();
  clearHandTimers();
});

/** Cancels any pending dealer reveal or deal timers cleanly. */
function clearTimers(): void {
  while (timers.length > 0) {
    const id = timers.pop();
    if (id) {
      clearTimeout(id);
    }
  }
}

/** Cancels pending per-hand player card landing timers cleanly. */
function clearHandTimers(): void {
  while (handTimers.length > 0) {
    const id = handTimers.pop();
    if (id) {
      clearTimeout(id);
    }
  }
  pendingHandTargets.clear();
}

/** Returns the stable tracking key for one seat hand in the active round. */
function handKey(seatId: string, handIdx: number): string {
  return `${seatId}:${props.view.round_number}:${handIdx}`;
}

/** Runs the 3D hole-card flip and sequential dealer card reveal synced with score updates. */
function runDealerRevealAnimation(next: BlackjackView, isFreshRound: boolean): void {
  clearTimers();
  const flipStart = isFreshRound ? 680 : 500;
  animating.value = true;
  showOutcome.value = false;
  revealHoleCard.value = false;
  revealedDealerCount.value = Math.min(2, next.dealer_cards.length);
  scoredDealerCount.value = isFreshRound ? 0 : 1;

  if (isFreshRound) {
    timers.push(
      setTimeout(() => {
        scoredDealerCount.value = 1;
      }, 480),
    );
  }

  timers.push(
    setTimeout(() => {
      revealHoleCard.value = true;
      playCardFlipSound();
    }, flipStart),
  );

  timers.push(
    setTimeout(() => {
      scoredDealerCount.value = Math.min(2, next.dealer_cards.length);
    }, flipStart + 500),
  );

  const extra = Math.max(0, next.dealer_cards.length - 2);
  for (let i = 0; i < extra; i++) {
    const count = 3 + i;
    const dealAt = flipStart + 640 + i * 620;
    timers.push(
      setTimeout(() => {
        revealedDealerCount.value = count;
        playCardDrawSound();
      }, dealAt),
    );
    timers.push(
      setTimeout(() => {
        scoredDealerCount.value = count;
      }, dealAt + 480),
    );
  }

  const outcomeAt =
    extra === 0 ? flipStart + 620 : flipStart + 640 + (extra - 1) * 620 + 560;

  timers.push(
    setTimeout(() => {
      revealedDealerCount.value = next.dealer_cards.length;
      scoredDealerCount.value = next.dealer_cards.length;
      showOutcome.value = true;
      animating.value = false;
      playOutcomeSound(next);
    }, outcomeAt),
  );
}

/** Plays subtle win or loss audio for the local seat after reveal finishes. */
function playOutcomeSound(next: BlackjackView): void {
  const seat = next.seats.find((s) => s.id === props.myPeerId);
  if (!seat) {
    return;
  }
  if (seat.last_net_delta > 0) {
    playWinSound();
  } else if (seat.last_net_delta < 0) {
    playLossSound();
  }
}

/** Adds a clicked chip denomination onto the pending wager. */
function addChip(value: number): void {
  if (!isBettingUi.value || isWaitingOthersBet.value) {
    return;
  }
  playSelectTick();
  const maxAllowed = Math.max(1, mySeat.value?.balance ?? 1);
  betInput.value = Math.min(maxAllowed, Math.max(1, Math.floor(betInput.value) + value));
}

/** Adjusts the pending wager using ½, 2×, Max, or Clear shortcuts. */
function adjustBet(mode: 'half' | 'double' | 'max' | 'clear'): void {
  if (!isBettingUi.value || isWaitingOthersBet.value) {
    return;
  }
  playSelectTick();
  const maxAllowed = Math.max(1, mySeat.value?.balance ?? 1);
  if (mode === 'clear') {
    betInput.value = 1;
    return;
  }
  if (mode === 'max') {
    betInput.value = maxAllowed;
    return;
  }
  if (mode === 'half') {
    betInput.value = Math.max(1, Math.floor(betInput.value / 2));
    return;
  }
  betInput.value = Math.min(maxAllowed, Math.max(1, Math.floor(betInput.value * 2)));
}

/** Submits the local player's wager to start or join the round. */
function handlePlaceBet(): void {
  const maxAllowed = Math.max(1, mySeat.value?.balance ?? 1);
  const cleanBet = Math.min(maxAllowed, Math.max(1, Math.floor(Number(betInput.value) || 1)));
  betInput.value = cleanBet;
  playSelectTick();
  emit('action', { type: 'place_bet', bet: cleanBet });
}

/** Emits a play action with light audio cue. */
function sendAction(action: BlackjackAction): void {
  if (animating.value) {
    return;
  }
  if (action.type === 'hit' || action.type === 'double_down' || action.type === 'split') {
    playCardDrawSound();
  } else {
    playSelectTick();
  }
  emit('action', action);
}

/** Evaluates only the player cards that have finished their deal animation. */
function evaluateSettledHand(
  seatId: string,
  handIdx: number,
  hand: BlackjackHandView,
): BlackjackCardScore | null {
  const settledCount = Math.min(hand.cards.length, settledHandCounts.value[handKey(seatId, handIdx)] ?? 0);
  if (settledCount <= 0) {
    return null;
  }
  const allowNaturalBj = settledCount === hand.cards.length && hand.is_blackjack;
  return evaluateBlackjackCards(hand.cards.slice(0, settledCount), allowNaturalBj);
}

/** Formats a settled hand score pill concisely. */
function formatScorePill(score: BlackjackCardScore | null): string {
  if (!score) {
    return '0';
  }
  if (score.isBlackjack) {
    return t.value.blackjack.bjBadge;
  }
  if (score.isBust) {
    return `${score.total} • ${t.value.blackjack.bustBadge}`;
  }
  return `${score.isSoft ? t.value.blackjack.softPrefix : ''}${score.total}`;
}

/** Returns the seat balance frozen until the dealer reveal completes. */
function displayedSeatBalance(seat: BlackjackSeatView): number {
  const frozen = frozenSeatStats.value[seat.id];
  if (props.view.phase === 'round_over' && !showOutcome.value && frozen) {
    return frozen.balance;
  }
  return seat.balance;
}

/** Returns the seat W/L/P record frozen until the dealer reveal completes. */
function displayedSeatRecord(seat: BlackjackSeatView): string {
  const frozen = frozenSeatStats.value[seat.id];
  if (props.view.phase === 'round_over' && !showOutcome.value && frozen) {
    return t.value.blackjack.sessionRecord(frozen.wins, frozen.losses, frozen.pushes);
  }
  return t.value.blackjack.sessionRecord(seat.wins, seat.losses, seat.pushes);
}

/** Returns outcome pill text and color classes once dealer reveal settles. */
function outcomeBadge(hand: BlackjackHandView): { label: string; cls: string } | null {
  if (!showOutcome.value || !hand.outcome) {
    return null;
  }
  if (hand.outcome === 'blackjack') {
    return { label: t.value.blackjack.outcomeBlackjack, cls: 'bg-[#81b64c] text-[#11200a]' };
  }
  if (hand.outcome === 'win') {
    return { label: t.value.blackjack.outcomeWin, cls: 'bg-[#5d8f34] text-white' };
  }
  if (hand.outcome === 'push') {
    return { label: t.value.blackjack.outcomePush, cls: 'bg-[#e5a93c] text-[#241905]' };
  }
  if (hand.outcome === 'bust') {
    return { label: t.value.blackjack.outcomeBust, cls: 'bg-[#b84a39] text-white' };
  }
  return { label: t.value.blackjack.outcomeLose, cls: 'bg-[#8f382b] text-white' };
}

/** Returns subtle semantic score pill classes for Blackjack and bust totals. */
function scorePillTone(isBj: boolean, isBust: boolean): string {
  if (isBj) {
    return 'bg-[#2c2516] border-[#e5a93c]/60 text-[#f3d492]';
  }
  if (isBust) {
    return 'bg-[#3a1f1c] border-[#b84a39]/70 text-[#f5b7ae]';
  }
  return 'bg-[#1a1917]/90 border-white/15 text-white';
}

/** Returns true when a seat currently holds the active play turn. */
function isSeatActive(seat: BlackjackSeatView, seatIdx: number): boolean {
  return props.view.phase === 'player_turn' && props.view.active_seat_index === seatIdx && !seat.eliminated;
}
</script>

<template>
  <div class="w-full h-full min-h-0 flex flex-col bg-[#23211e] text-[#e8e6e1] sm:rounded-xl sm:border sm:border-[#383530] overflow-hidden shadow-xl">
    <header class="h-11 shrink-0 px-3 sm:px-4 bg-[#1d1b18] border-b border-white/[0.06] flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 sm:gap-3 min-w-0">
        <span class="text-xs sm:text-sm font-extrabold text-white tracking-tight shrink-0">
          {{ t.blackjack.title }}
        </span>
        <span
          class="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#151412] border border-[#81b64c]/40 text-xs font-extrabold text-[#a9da78] tabular-nums shrink-0"
          :title="t.blackjack.virtualNote"
        >
          <UiIcon name="chips" :size="14" class="text-[#92c55d]" />
          <span>{{ mySeat ? displayedSeatBalance(mySeat).toLocaleString() : '0' }}</span>
        </span>
        <div
          v-if="view.settings.winning_target"
          class="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#2a2417] border border-[#e5a93c]/40 text-[10px] font-bold text-[#f3d492] tabular-nums shrink-0"
        >
          <UiIcon name="trophy" :size="13" class="text-[#e5a93c]" />
          <span>{{ t.blackjack.targetBadge(view.settings.winning_target) }}</span>
          <span class="text-white/55">{{ targetProgressPct }}%</span>
        </div>
      </div>

      <div class="flex items-center gap-2 sm:gap-3 shrink-0">
        <span
          v-if="mySeat"
          class="hidden md:inline text-[11px] font-semibold text-white/45 tabular-nums"
        >
          {{ displayedSeatRecord(mySeat) }}
        </span>
        <span class="hidden sm:flex items-center gap-1 text-[11px] font-semibold text-white/45 tabular-nums">
          <UiIcon name="layers" :size="13" class="text-white/45" />
          <span>{{ view.shoe_remaining }}</span>
        </span>
        <button
          type="button"
          class="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold text-white/60 hover:text-white hover:bg-white/5 cursor-pointer"
          @click="emit('leave')"
        >
          <UiIcon name="logout" :size="13" />
          <span class="hidden sm:inline">{{ t.blackjack.leaveTableBtn }}</span>
        </button>
      </div>
    </header>

    <section class="bj-table-felt relative flex-1 min-h-0 flex flex-col justify-between items-center px-3 py-2 sm:px-6 sm:py-3 overflow-hidden">
      <div
        class="pointer-events-none hidden sm:block absolute inset-x-10 lg:inset-x-16 inset-y-4 sm:inset-y-5 rounded-full border border-white/[0.07]"
        aria-hidden="true"
      />

      <div
        class="pointer-events-none hidden sm:flex absolute right-0 top-1/2 -translate-y-1/2 translate-x-2 z-10 items-center"
        :title="t.blackjack.shoeLabel(view.shoe_remaining)"
      >
        <div class="relative w-11 h-16">
          <div class="absolute inset-0 -translate-x-2 rounded-l-md bg-[#182920] border border-white/15" />
          <div class="absolute inset-0 -translate-x-1 rounded-l-md bg-[#1d3126] border border-white/20" />
          <div class="absolute inset-0 rounded-l-md bg-[#21382c] border border-white/30 shadow-lg flex items-center justify-center">
            <img src="/logo-crab-icon.png" alt="" class="w-6 h-auto opacity-75" />
          </div>
        </div>
      </div>

      <div class="flex flex-col items-center gap-1.5 z-10 min-h-[108px] sm:min-h-[146px] justify-center my-auto">
        <div
          v-if="displayedDealerCards.length > 0"
          class="flex items-center justify-center gap-2 sm:gap-3"
        >
          <BlackjackCard
            v-for="(entry, idx) in displayedDealerCards"
            :key="entry.key"
            :card="entry.card"
            :face-down="entry.faceDown"
            :delay-ms="idx < 2 ? idx * 140 : 0"
          />
        </div>
        <div
          v-else
          class="px-3 py-1 rounded-full bg-black/25 border border-white/[0.07] text-[11px] font-semibold text-white/40"
        >
          {{ t.blackjack.dealerLabel }}
        </div>

        <span
          v-if="displayedDealerCards.length > 0"
          :class="[
            'px-3 py-0.5 rounded-md border text-xs font-extrabold tabular-nums shadow transition-opacity duration-150',
            displayedDealerScore ? 'opacity-100' : 'opacity-0',
            scorePillTone(
              Boolean(displayedDealerEval?.isBlackjack),
              Boolean(displayedDealerEval?.isBust),
            ),
          ]"
        >
          {{ displayedDealerScore ?? '0' }}
        </span>
      </div>

      <div class="z-10 my-auto flex flex-col items-center justify-center gap-1 text-center px-2">
        <div
          v-if="roundBanner"
          :class="[
            'px-4 sm:px-5 py-1.5 rounded-full border-2 text-xs sm:text-sm font-extrabold tracking-wide shadow-xl animate-bj-pop tabular-nums',
            roundBanner.tone,
          ]"
        >
          {{ roundBanner.text }}
        </div>
        <div
          v-else
          class="flex flex-col items-center gap-0.5 py-1.5 px-6 sm:px-10 border-y border-white/[0.08]"
        >
          <span class="text-[9px] sm:text-[10px] font-bold tracking-[0.16em] text-white/30 uppercase">
            {{ t.blackjack.ribbonPay }}
          </span>
          <span class="text-[8px] sm:text-[9px] font-semibold tracking-[0.14em] text-white/22 uppercase">
            {{ t.blackjack.ribbonInsurance }}
          </span>
        </div>
      </div>

      <div class="w-full flex items-end justify-center gap-3 sm:gap-6 min-h-[116px] sm:min-h-[158px] my-auto z-10 px-1">
        <div
          v-for="(seat, sIdx) in view.seats"
          :key="seat.id"
          :class="[
            'relative flex flex-col items-center gap-1.5 rounded-2xl px-2 sm:px-3 py-1.5 border transition-colors',
            isSeatActive(seat, sIdx)
              ? 'border-[#81b64c]/80 bg-black/20 shadow-[inset_0_2px_0_0_rgba(129,182,76,0.55),inset_0_-2px_0_0_rgba(129,182,76,0.35)]'
              : seat.eliminated
                ? 'border-transparent opacity-45'
                : 'border-transparent',
          ]"
        >
          <div v-if="view.seats.length > 1" class="flex items-center gap-1.5">
            <img
              :src="resolveAvatarSrc(seat.avatar)"
              :alt="seat.name"
              class="w-5 h-5 rounded-full object-cover ring-1 ring-white/20 bg-[#1d1b18]"
            />
            <span class="text-[11px] font-bold text-white/90 truncate max-w-[82px]">
              {{ seat.name }}
              <span v-if="seat.id === myPeerId" class="text-[9px] text-white/50 font-medium">
                {{ t.strip.you }}
              </span>
            </span>
            <span class="text-[10px] font-extrabold text-[#a9da78] tabular-nums">
              {{ displayedSeatBalance(seat).toLocaleString() }}
            </span>
          </div>

          <div
            v-if="seat.hands.length > 0"
            class="flex items-end justify-center gap-2 sm:gap-4"
          >
            <div
              v-for="(hand, hIdx) in seat.hands"
              :key="`${seat.id}-${view.round_number}-${hIdx}`"
              :class="[
                'relative flex flex-col items-center gap-1.5 rounded-xl px-1',
                isSeatActive(seat, sIdx) && seat.hands.length > 1 && view.active_hand_index === hIdx
                  ? 'ring-2 ring-[#81b64c] py-1'
                  : '',
              ]"
            >
              <span
                :class="[
                  'px-3 py-0.5 rounded-md border text-xs font-extrabold tabular-nums shadow transition-opacity duration-150',
                  evaluateSettledHand(seat.id, hIdx, hand) ? 'opacity-100' : 'invisible',
                  scorePillTone(
                    Boolean(evaluateSettledHand(seat.id, hIdx, hand)?.isBlackjack),
                    Boolean(evaluateSettledHand(seat.id, hIdx, hand)?.isBust),
                  ),
                ]"
              >
                {{ formatScorePill(evaluateSettledHand(seat.id, hIdx, hand)) }}
              </span>

              <div
                :class="[
                  'relative flex items-center justify-center',
                  view.seats.length === 1 && seat.hands.length === 1
                    ? 'gap-2 sm:gap-3'
                    : '-space-x-4 sm:-space-x-5',
                ]"
              >
                <BlackjackCard
                  v-for="(card, cIdx) in hand.cards"
                  :key="`${card.id}-${cIdx}`"
                  :card="card"
                  :compact="view.seats.length > 1 || seat.hands.length > 1"
                  :delay-ms="cIdx < 2 ? cIdx * 140 : 0"
                />

                <div
                  v-if="outcomeBadge(hand)"
                  :class="[
                    'absolute -bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold shadow-lg whitespace-nowrap animate-bj-pop z-20',
                    outcomeBadge(hand)?.cls,
                  ]"
                >
                  {{ outcomeBadge(hand)?.label }}
                </div>
              </div>

              <span class="text-[10px] font-bold text-[#a9da78]/90 tabular-nums mt-0.5">
                {{ hand.bet.toLocaleString() }}
              </span>
            </div>
          </div>

          <div
            v-else
            class="w-24 sm:w-28 h-12 rounded-full border border-dashed border-white/20 bg-black/20 flex items-center justify-center text-[10px] sm:text-[11px] font-semibold text-center px-2"
          >
            <span v-if="seat.eliminated" class="text-red-300">{{ t.blackjack.eliminatedLabel }}</span>
            <span v-else-if="seat.pending_bet !== null" class="text-[#a9da78] tabular-nums">
              {{ seat.pending_bet.toLocaleString() }}
            </span>
            <span v-else class="text-white/40">{{ t.blackjack.bettingStatus }}</span>
          </div>
        </div>
      </div>

      <div
        v-if="showMatchOver"
        class="fixed sm:absolute inset-0 z-40 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      >
        <div class="w-full max-w-sm bg-[#23211e] border border-[#3d3a36] rounded-2xl p-5 shadow-2xl space-y-4 text-center animate-bj-pop">
          <h2 class="font-display text-xl font-bold text-white flex items-center justify-center gap-2">
            <UiIcon v-if="matchWinnerSeat" name="trophy" :size="20" class="text-[#e5a93c]" />
            <span v-if="matchWinnerSeat?.id === myPeerId">{{ t.blackjack.youWonMatch }}</span>
            <span v-else-if="matchWinnerSeat">{{ t.blackjack.matchWinnerTitle(matchWinnerSeat.name) }}</span>
            <span v-else-if="view.seats.length === 1">{{ t.blackjack.outOfChipsTitle }}</span>
            <span v-else>{{ t.blackjack.dealerWonAllBroke }}</span>
          </h2>

          <ul class="space-y-1.5 text-left">
            <li
              v-for="seat in standings"
              :key="seat.id"
              class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#1a1917] border border-white/[0.06]"
            >
              <div class="flex items-center gap-2 min-w-0">
                <img
                  :src="resolveAvatarSrc(seat.avatar)"
                  :alt="seat.name"
                  class="w-7 h-7 rounded-full object-cover"
                />
                <span class="text-sm font-bold text-white truncate">{{ seat.name }}</span>
              </div>
              <span class="text-sm font-extrabold text-[#a9da78] tabular-nums">
                {{ seat.balance.toLocaleString() }}
              </span>
            </li>
          </ul>

          <div class="space-y-2">
            <button
              v-if="isHost"
              type="button"
              class="btn-play w-full py-2.5 rounded-lg text-sm font-extrabold cursor-pointer"
              @click="sendAction({ type: 'start_new_match' })"
            >
              {{ t.blackjack.newMatchBtn }}
            </button>
            <p v-else class="text-xs text-white/60">
              {{ t.blackjack.waitingHostRestart }}
            </p>
            <button
              type="button"
              class="btn-secondary w-full py-2 rounded-lg text-xs font-bold cursor-pointer"
              @click="emit('leave')"
            >
              {{ t.blackjack.leaveTableBtn }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <footer class="shrink-0 bg-[#1e1c1a] border-t border-white/[0.07] px-3 sm:px-5 py-2 sm:py-2.5 space-y-2">
      <div
        v-if="view.phase === 'insurance' && !mySeat?.insurance_decided"
        class="max-w-[680px] mx-auto bg-[#2a2315] border border-[#e5a93c]/60 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 animate-bj-pop"
      >
        <div class="flex items-center gap-2 text-xs leading-tight">
          <UiIcon name="shield" :size="15" class="text-[#e5a93c] shrink-0" />
          <div>
            <span class="font-extrabold text-[#f3d492]">{{ t.blackjack.insuranceTitle }}</span>
            <span class="hidden sm:inline text-white/70 ml-1.5">{{ t.blackjack.insuranceSubtitle }}</span>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            :disabled="animating || !view.can_insure"
            class="px-3 py-1 rounded-md bg-[#e5a93c] hover:bg-[#f0b429] text-[#241905] text-xs font-extrabold cursor-pointer disabled:opacity-40"
            @click="sendAction({ type: 'take_insurance' })"
          >
            {{ t.blackjack.acceptInsurance }}
          </button>
          <button
            type="button"
            :disabled="animating"
            class="btn-secondary px-3 py-1 rounded-md text-xs font-bold cursor-pointer disabled:opacity-40"
            @click="sendAction({ type: 'decline_insurance' })"
          >
            {{ t.blackjack.declineInsurance }}
          </button>
        </div>
      </div>

      <div class="grid grid-cols-4 gap-1.5 sm:gap-2.5 max-w-[680px] mx-auto">
        <button
          type="button"
          :disabled="animating || !view.can_double"
          class="py-2 sm:py-2.5 px-1 sm:px-2 rounded-lg bg-[#2b2926] hover:bg-[#35322e] border border-[#3e3b36] shadow-[0_2px_0_0_#151412] active:translate-y-px text-[11px] sm:text-sm font-bold text-white flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-35 disabled:shadow-none disabled:cursor-not-allowed transition-colors"
          @click="sendAction({ type: 'double_down' })"
        >
          <UiIcon name="double" :size="15" class="text-[#92c55d] shrink-0" />
          <span>{{ t.blackjack.double }}</span>
        </button>

        <button
          type="button"
          :disabled="animating || !view.can_hit"
          class="py-2 sm:py-2.5 px-1 sm:px-2 rounded-lg bg-[#2b2926] hover:bg-[#35322e] border border-[#3e3b36] shadow-[0_2px_0_0_#151412] active:translate-y-px text-[11px] sm:text-sm font-bold text-white flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-35 disabled:shadow-none disabled:cursor-not-allowed transition-colors"
          @click="sendAction({ type: 'hit' })"
        >
          <UiIcon name="hit" :size="15" class="text-[#7fb5d8] shrink-0" />
          <span>{{ t.blackjack.hit }}</span>
        </button>

        <button
          type="button"
          :disabled="animating || !view.can_stand"
          class="py-2 sm:py-2.5 px-1 sm:px-2 rounded-lg bg-[#2b2926] hover:bg-[#35322e] border border-[#3e3b36] shadow-[0_2px_0_0_#151412] active:translate-y-px text-[11px] sm:text-sm font-bold text-white flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-35 disabled:shadow-none disabled:cursor-not-allowed transition-colors"
          @click="sendAction({ type: 'stand' })"
        >
          <UiIcon name="stand" :size="15" class="text-[#d99b66] shrink-0" />
          <span>{{ t.blackjack.stand }}</span>
        </button>

        <button
          type="button"
          :disabled="animating || !view.can_split"
          class="py-2 sm:py-2.5 px-1 sm:px-2 rounded-lg bg-[#2b2926] hover:bg-[#35322e] border border-[#3e3b36] shadow-[0_2px_0_0_#151412] active:translate-y-px text-[11px] sm:text-sm font-bold text-white flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-35 disabled:shadow-none disabled:cursor-not-allowed transition-colors"
          @click="sendAction({ type: 'split' })"
        >
          <UiIcon name="split" :size="15" class="text-[#e5a93c] shrink-0" />
          <span>{{ t.blackjack.split }}</span>
        </button>
      </div>

      <div class="flex flex-wrap sm:flex-nowrap items-center justify-center gap-2 sm:gap-3 max-w-[820px] mx-auto">
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            v-for="chip in CHIP_VALUES"
            :key="chip"
            type="button"
            :disabled="!isBettingUi || isWaitingOthersBet || Boolean(mySeat?.eliminated)"
            :class="[
              'bj-chip w-8 h-8 sm:w-9 sm:h-9 rounded-full text-[10px] sm:text-[11px] font-extrabold flex items-center justify-center transition-transform hover:-translate-y-0.5 active:scale-95 cursor-pointer tabular-nums disabled:opacity-35 disabled:cursor-not-allowed',
              CHIP_STYLES[chip],
            ]"
            @click="addChip(chip)"
          >
            {{ chip }}
          </button>
        </div>

        <div class="flex-1 min-w-[175px] max-w-[290px] flex items-center gap-1.5 bg-[#161513] border border-[#3e3b36] focus-within:border-[#81b64c] rounded-lg px-2 py-1">
          <UiIcon name="chips" :size="15" class="text-[#81b64c] shrink-0" />
          <input
            id="bj-bet-input"
            v-model.number="betInput"
            type="number"
            min="1"
            :max="Math.max(1, mySeat?.balance ?? 1)"
            :disabled="!isBettingUi || isWaitingOthersBet || Boolean(mySeat?.eliminated)"
            class="flex-1 min-w-0 bg-transparent px-1 py-0.5 text-base sm:text-sm font-extrabold text-white tabular-nums focus:outline-none disabled:opacity-45"
          />
          <button
            type="button"
            :disabled="!isBettingUi || isWaitingOthersBet"
            class="px-1.5 py-0.5 rounded bg-[#2a2825] hover:bg-[#383530] text-[10px] sm:text-[11px] font-bold text-white/80 cursor-pointer disabled:opacity-40"
            @click="adjustBet('half')"
          >
            {{ t.blackjack.halfBet }}
          </button>
          <button
            type="button"
            :disabled="!isBettingUi || isWaitingOthersBet"
            class="px-1.5 py-0.5 rounded bg-[#2a2825] hover:bg-[#383530] text-[10px] sm:text-[11px] font-bold text-white/80 cursor-pointer disabled:opacity-40"
            @click="adjustBet('double')"
          >
            {{ t.blackjack.doubleBet }}
          </button>
          <button
            type="button"
            :disabled="!isBettingUi || isWaitingOthersBet"
            class="px-1.5 py-0.5 rounded bg-[#2a2825] hover:bg-[#383530] text-[10px] sm:text-[11px] font-bold text-white/80 cursor-pointer disabled:opacity-40"
            @click="adjustBet('max')"
          >
            {{ t.blackjack.maxBet }}
          </button>
        </div>

        <p
          v-if="mySeat?.eliminated && !view.match_ended"
          class="text-xs font-semibold text-red-200 px-3 py-2 rounded-lg bg-red-950/60 border border-red-500/45 whitespace-nowrap"
        >
          {{ t.blackjack.eliminatedNotice }}
        </p>
        <p
          v-else-if="isWaitingOthersBet"
          class="text-xs font-semibold text-[#a9da78] px-3 py-2 rounded-lg bg-[#1d2d18] border border-[#81b64c]/40 whitespace-nowrap"
        >
          {{ t.blackjack.waitingBets }}
        </p>
        <p
          v-else-if="view.phase === 'player_turn' && !view.is_my_turn && activeSeat"
          class="text-xs font-semibold text-white/70 px-3 py-2 rounded-lg bg-[#161513] border border-white/10 whitespace-nowrap"
        >
          {{ t.blackjack.waitingPlayer(activeSeat.name) }}
        </p>
        <button
          v-else
          type="button"
          :disabled="animating || !view.can_bet || (mySeat?.balance ?? 0) < 1"
          class="btn-play px-5 sm:px-7 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap"
          @click="handlePlaceBet"
        >
          <template v-if="animating">{{ t.blackjack.dealing }}</template>
          <template v-else-if="view.phase === 'round_over'">{{ t.blackjack.newHandBtn }}</template>
          <template v-else>{{ t.blackjack.dealBtn }}</template>
        </button>
      </div>

      <p
        v-if="displayError"
        class="text-xs text-center text-red-200 bg-red-950/60 border border-red-500/40 rounded-lg px-2.5 py-1 max-w-[520px] mx-auto"
      >
        {{ displayError }}
      </p>
    </footer>
  </div>
</template>
