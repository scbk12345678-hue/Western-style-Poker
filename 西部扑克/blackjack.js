/**
 * 21点 Blackjack 模块（由原 game.js 重构）
 * 对外接口：window.BlackjackGame = { init(), reset(), destroy() }
 *
 * 设计要点：
 * - 所有定时器统一登记，destroy() 时全部清理并中断未完成的异步流程
 * - destroy() 会清空桌面卡牌 / 下注筹码 / 状态，保证切走后无残留
 * - 音效实例由外壳（window.CasinoSound）统一提供，与德州扑克共用
 */
(() => {
  "use strict";

  const DECK_COUNT = 6;
  const TOTAL_CARDS = DECK_COUNT * 52; // 312 张
  const RESHUFFLE_THRESHOLD = Math.floor(TOTAL_CARDS * 0.2); // 62 张 (<20% 自动洗牌)
  const INITIAL_BANKROLL = 2000;
  const STORAGE_KEY = "gf_blackjack_v1";

  const SUITS = [
    { symbol: "♠", color: "black" },
    { symbol: "♥", color: "red" },
    { symbol: "♦", color: "red" },
    { symbol: "♣", color: "black" },
  ];
  const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

  const ABORT = { name: "AbortError" };

  let el = {};
  let state = null;
  const timers = new Map();
  let bound = false;
  let sound = null;

  /* ===== 异步与定时器管理 ===== */
  function sleep(ms) {
    return new Promise((resolve, reject) => {
      const id = setTimeout(() => {
        timers.delete(id);
        resolve();
      }, ms);
      timers.set(id, reject);
    });
  }

  function abortPending() {
    timers.forEach((reject, id) => {
      clearTimeout(id);
      reject(ABORT);
    });
    timers.clear();
  }

  function run(task) {
    task().catch((err) => {
      if (err !== ABORT) console.error("[Blackjack]", err);
    });
  }

  /* ===== 工具函数 ===== */
  function formatMoney(amount) {
    const formatted = Number.isInteger(amount) ? amount.toLocaleString("en-US") : amount.toFixed(1);
    return `$${formatted}`;
  }

  function showToast(msg, duration = 3000) {
    if (window.CasinoShell && typeof window.CasinoShell.toast === "function") {
      window.CasinoShell.toast(msg, duration);
    }
  }

  /* ===== 局间稳态存档（localStorage · 全部 try / catch 兜底，兼容无痕模式） ===== */
  function saveProgress() {
    // 只在下注 / 结算后的局间稳态落盘，局中（dealing / player / dealer）绝不落盘
    if (!state || (state.phase !== "betting" && state.phase !== "roundOver")) return;
    // 下注阶段已押出但未点发牌时，把押出的筹码还回余额一起存，重进后回到未押注的完整余额
    const pendingBet = state.phase === "betting" ? getCurrentBetTotal() : 0;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          bankroll: state.bankroll + pendingBet,
          shoe: state.shoe,
          lastBetChips: state.lastBetChips,
        })
      );
    } catch (err) {
      /* 无痕模式 / 存储受限：静默跳过，不影响正常游玩 */
    }
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return null;

      const { bankroll, shoe, lastBetChips } = data;
      if (typeof bankroll !== "number" || !Number.isFinite(bankroll) || bankroll < 0) return null;
      if (!Array.isArray(shoe) || shoe.length === 0) return null;
      const shoeOk = shoe.every(
        (c) => c && typeof c.rank === "string" && typeof c.suit === "string" && typeof c.color === "string"
      );
      if (!shoeOk) return null;

      return {
        bankroll,
        shoe,
        lastBetChips: Array.isArray(lastBetChips)
          ? lastBetChips.filter((v) => typeof v === "number" && Number.isFinite(v) && v > 0)
          : [],
      };
    } catch (err) {
      return null;
    }
  }

  function clearProgress() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      /* 无痕模式 / 存储受限：静默跳过 */
    }
  }

  function getCardPoint(card) {
    if (card.rank === "A") return 11;
    if (["K", "Q", "J", "10"].includes(card.rank)) return 10;
    return parseInt(card.rank, 10);
  }

  function evaluateHand(cards, isSplitHand = false) {
    let total = 0;
    let aces = 0;

    for (const card of cards) {
      if (card.rank === "A") {
        aces += 1;
        total += 11;
      } else {
        total += getCardPoint(card);
      }
    }

    while (total > 21 && aces > 0) {
      total -= 10;
      aces -= 1;
    }

    const isSoft = aces > 0;
    const isBust = total > 21;
    const isBlackjack = !isSplitHand && cards.length === 2 && total === 21;

    return { total, isSoft, isBust, isBlackjack };
  }

  function formatScoreText(evalResult, isFinal = false) {
    if (evalResult.isBlackjack) return "BJ 21";
    if (evalResult.isBust) return `爆牌 ${evalResult.total}`;
    if (!isFinal && evalResult.isSoft && evalResult.total < 21) {
      return `${evalResult.total - 10} / ${evalResult.total}`;
    }
    return `${evalResult.total}`;
  }

  /* ===== 状态 ===== */
  function createState() {
    return {
      shoe: [],
      bankroll: INITIAL_BANKROLL,
      betChips: [],
      lastBetChips: [],
      phase: "betting", // betting | dealing | player | dealer | roundOver
      dealerCards: [],
      dealerHoleHidden: true,
      playerHands: [],
      activeHandIndex: 0,
      isBusy: false,
    };
  }

  /* ===== 6副牌洗牌与发牌靴 ===== */
  function buildAndShuffleShoe(announce = false) {
    const shoe = [];
    for (let d = 0; d < DECK_COUNT; d++) {
      for (const suit of SUITS) {
        for (const rank of RANKS) {
          shoe.push({ rank, suit: suit.symbol, color: suit.color });
        }
      }
    }
    for (let i = shoe.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
    }
    state.shoe = shoe;
    updateShoeUI();

    if (announce) {
      sound && sound.playShuffle();
      showToast("牌库剩余不足 20%，已自动重新洗牌（6副牌 / 312张）", 3400);
    }

    // 局间洗牌后落盘（局中洗牌由 saveProgress 内部的阶段判断自动跳过）
    saveProgress();
  }

  function drawFromShoe() {
    if (state.shoe.length === 0) buildAndShuffleShoe(true);
    const card = state.shoe.pop();
    updateShoeUI();
    return card;
  }

  function checkShoeThresholdBeforeRound() {
    if (state.shoe.length <= RESHUFFLE_THRESHOLD) buildAndShuffleShoe(true);
  }

  function updateShoeUI() {
    const remaining = state.shoe.length;
    const pct = Math.max(0, (remaining / TOTAL_CARDS) * 100);
    if (el.shoeProgressFill) {
      el.shoeProgressFill.style.width = `${pct}%`;
      el.shoeProgressFill.classList.toggle("low", remaining <= RESHUFFLE_THRESHOLD);
    }
    updateTopStats();
  }

  /* ===== 卡牌 DOM 与动画 ===== */
  function createCardElement(card, faceDown = false) {
    const slot = document.createElement("div");
    slot.className = "card-slot";

    const inner = document.createElement("div");
    inner.className = "card-inner" + (faceDown ? " is-flipped" : "");

    const front = document.createElement("div");
    front.className = `card-face card-front ${card.color}`;
    front.innerHTML = `
      <div class="card-corner top">
        <span class="card-rank">${card.rank}</span>
        <span class="card-suit-small">${card.suit}</span>
      </div>
      <div class="card-center-suit">${card.suit}</div>
      <div class="card-corner bottom">
        <span class="card-rank">${card.rank}</span>
        <span class="card-suit-small">${card.suit}</span>
      </div>
    `;

    const back = document.createElement("div");
    back.className = "card-face card-back";
    back.innerHTML = `
      <div class="card-back-pattern">
        <div class="card-back-emblem">♠</div>
      </div>
    `;

    inner.appendChild(front);
    inner.appendChild(back);
    slot.appendChild(inner);
    return slot;
  }

  /** 让已渲染的牌位从牌靴位置飞入（牌靴隐藏时退化为原地入场动画） */
  async function animateSlot(slot) {
    if (!slot) return;
    const cardRect = slot.getBoundingClientRect();
    const shoeRect = el.shoeOrigin ? el.shoeOrigin.getBoundingClientRect() : null;

    if (cardRect.width > 0 && shoeRect && shoeRect.width > 0) {
      const dx = shoeRect.left + shoeRect.width / 2 - (cardRect.left + cardRect.width / 2);
      const dy = shoeRect.top + shoeRect.height / 2 - (cardRect.top + cardRect.height / 2);

      slot.style.setProperty("--deal-x", `${dx}px`);
      slot.style.setProperty("--deal-y", `${dy}px`);
      slot.classList.add("dealing-init");

      void slot.offsetWidth;
      sound && sound.playCardSlide();

      slot.classList.remove("dealing-init");
      slot.classList.add("dealing-animate");

      await sleep(540);
      slot.classList.remove("dealing-animate");
    } else {
      sound && sound.playCardSlide();
      slot.classList.add("card-enter");
      await sleep(380);
      slot.classList.remove("card-enter");
    }
  }

  /* ===== UI 渲染 ===== */
  function getCurrentBetTotal() {
    return state.betChips.reduce((sum, v) => sum + v, 0);
  }

  function renderBankrollAndBet() {
    const totalBet = getCurrentBetTotal();
    el.currentBetDisplay.textContent = formatMoney(totalBet);
    el.betCircle.classList.toggle("has-bet", totalBet > 0);

    el.betChipsStack.innerHTML = "";
    const isBetting = state.phase === "betting" && !state.isBusy;
    state.betChips.forEach((val, idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `placed-chip val-${val}` + (isBetting ? "" : " locked");
      chip.textContent = `$${val}`;
      chip.title = isBetting ? `点击撤回 $${val} 筹码` : `已下注 $${val}`;
      if (isBetting) chip.addEventListener("click", () => removeBetChip(idx));
      el.betChipsStack.appendChild(chip);
    });

    el.chipRack.querySelectorAll(".casino-chip").forEach((btn) => {
      const val = parseInt(btn.dataset.value, 10);
      btn.disabled = !isBetting || state.bankroll < val;
    });

    el.betHint.style.visibility = isBetting ? "visible" : "hidden";
    updateTopStats();
  }

  function updateTopStats() {
    if (!window.CasinoShell) return;
    window.CasinoShell.setStats(
      "余额 BANKROLL",
      formatMoney(state.bankroll),
      "牌靴 SHOE",
      `${state.shoe.length} / ${TOTAL_CARDS}`
    );
  }

  function renderDealer() {
    el.dealerCards.innerHTML = "";
    state.dealerCards.forEach((card, idx) => {
      const isHidden = idx === 1 && state.dealerHoleHidden;
      el.dealerCards.appendChild(createCardElement(card, isHidden));
    });
    updateDealerScoreUI();
  }

  function updateDealerScoreUI() {
    if (state.dealerCards.length === 0) {
      el.dealerScore.textContent = "--";
      el.dealerScore.className = "score-badge";
      return;
    }

    if (state.dealerHoleHidden) {
      const upCard = state.dealerCards[0];
      const upText = upCard.rank === "A" ? "A" : String(getCardPoint(upCard));
      el.dealerScore.textContent = `${upText} + ?`;
      el.dealerScore.className = "score-badge";
      return;
    }

    const evalRes = evaluateHand(state.dealerCards, false);
    el.dealerScore.textContent = formatScoreText(evalRes, true);
    el.dealerScore.className = "score-badge";
    if (evalRes.isBust) el.dealerScore.classList.add("bust");
    if (evalRes.isBlackjack) el.dealerScore.classList.add("blackjack");
  }

  function renderPlayerHands() {
    el.playerHands.innerHTML = "";
    if (state.playerHands.length === 0) return;

    state.playerHands.forEach((hand, idx) => {
      const box = document.createElement("div");
      const isActive = state.phase === "player" && idx === state.activeHandIndex;
      box.className = "hand-box" + (isActive ? " active-hand" : "");

      const evalRes = evaluateHand(hand.cards, hand.isSplit);
      const isFinal = state.phase !== "player" || hand.stood || evalRes.isBust || evalRes.total === 21;

      const meta = document.createElement("div");
      meta.className = "hand-meta";

      const scoreBadge = document.createElement("span");
      scoreBadge.className = "score-badge";
      if (evalRes.isBust) scoreBadge.classList.add("bust");
      if (evalRes.isBlackjack) scoreBadge.classList.add("blackjack");
      scoreBadge.textContent = formatScoreText(evalRes, isFinal);

      const betTag = document.createElement("span");
      betTag.className = "hand-bet-tag";
      betTag.textContent = `下注 ${formatMoney(hand.bet)}${hand.doubled ? " (2x)" : ""}`;

      meta.appendChild(scoreBadge);
      meta.appendChild(betTag);

      if (hand.result) {
        const resBadge = document.createElement("span");
        resBadge.className = `hand-result-badge ${hand.result}`;
        resBadge.textContent = hand.resultLabel;
        meta.appendChild(resBadge);
      }

      const cardsRow = document.createElement("div");
      cardsRow.className = "cards-row";
      cardsRow.id = `player-hand-cards-${idx}`;
      hand.cards.forEach((card) => cardsRow.appendChild(createCardElement(card, false)));

      box.appendChild(meta);
      box.appendChild(cardsRow);
      el.playerHands.appendChild(box);
    });
  }

  function updateActionButtons() {
    el.bettingActions.classList.toggle("hidden", state.phase !== "betting");
    el.playActions.classList.toggle("hidden", state.phase !== "player");
    el.roundOverActions.classList.toggle("hidden", state.phase !== "roundOver");

    if (state.phase === "betting") {
      const hasBet = state.betChips.length > 0;
      const lastTotal = state.lastBetChips.reduce((s, v) => s + v, 0);
      el.clearBetBtn.disabled = state.isBusy || !hasBet;
      el.dealBtn.disabled = state.isBusy || !hasBet;
      el.rebetBtn.disabled = state.isBusy || lastTotal === 0 || state.bankroll < lastTotal;
    }

    if (state.phase === "player") {
      const hand = state.playerHands[state.activeHandIndex];
      const canAct = !state.isBusy && hand && !hand.stood;
      const handEval = hand ? evaluateHand(hand.cards, hand.isSplit) : null;
      const canHit = canAct && (!handEval || handEval.total < 21);
      const canDouble = canAct && hand.cards.length === 2 && !hand.doubled && state.bankroll >= hand.bet;
      const canSplit =
        canAct &&
        hand.cards.length === 2 &&
        state.playerHands.length < 4 &&
        getCardPoint(hand.cards[0]) === getCardPoint(hand.cards[1]) &&
        state.bankroll >= hand.bet;

      el.hitBtn.disabled = !canHit;
      // 已停牌的手牌仍保留「停牌」可用，当作「继续」用，作为推进逻辑的第二道保险
      el.standBtn.disabled = !canAct && !(hand && hand.stood);
      el.doubleBtn.disabled = !canDouble;
      el.splitBtn.disabled = !canSplit;
    }

    if (state.phase === "roundOver") {
      el.newRoundBtn.disabled = state.isBusy;
    }
  }

  function syncUI(rebuildCards = true) {
    renderBankrollAndBet();
    if (rebuildCards) {
      renderDealer();
      renderPlayerHands();
    } else {
      updateDealerScoreUI();
    }
    updateActionButtons();
  }

  /* ===== 下注交互 ===== */
  function addBetChip(value) {
    if (state.phase !== "betting" || state.isBusy) return;
    if (state.bankroll < value) {
      showToast("余额不足，请选择更小面值的筹码或点击「抢劫」");
      return;
    }
    state.bankroll -= value;
    state.betChips.push(value);
    sound && sound.playChip(value * 0.4);
    syncUI(false);
  }

  function removeBetChip(index) {
    if (state.phase !== "betting" || state.isBusy) return;
    const [removed] = state.betChips.splice(index, 1);
    if (removed !== undefined) {
      state.bankroll += removed;
      sound && sound.playChip(-300);
      syncUI(false);
    }
  }

  function clearBet() {
    if (state.phase !== "betting" || state.isBusy || state.betChips.length === 0) return;
    state.bankroll += getCurrentBetTotal();
    state.betChips = [];
    sound && sound.playChip(-400);
    syncUI(false);
  }

  function rebetLastRound() {
    if (state.phase !== "betting" || state.isBusy || state.lastBetChips.length === 0) return;
    const needed = state.lastBetChips.reduce((s, v) => s + v, 0);
    clearBet();
    if (state.bankroll < needed) {
      showToast("余额不足以重复上局下注");
      return;
    }
    state.bankroll -= needed;
    state.betChips = [...state.lastBetChips];
    sound && sound.playChip(120);
    syncUI(false);
  }

  /* ===== 发牌与回合流程 ===== */
  /** 从牌靴抽一张发给指定手牌 → 重绘 → 播放飞牌动画 */
  async function dealToPlayerHand(handIdx) {
    state.playerHands[handIdx].cards.push(drawFromShoe());
    renderPlayerHands();
    await animateSlot(document.querySelector(`#player-hand-cards-${handIdx} .card-slot:last-child`));
  }

  /** 从牌靴抽一张发给庄家 → 重绘 → 播放飞牌动画 */
  async function dealToDealer() {
    state.dealerCards.push(drawFromShoe());
    renderDealer();
    await animateSlot(el.dealerCards.lastElementChild);
  }

  async function startRound() {
    if (state.phase !== "betting" || state.isBusy) return;
    const totalBet = getCurrentBetTotal();
    if (totalBet <= 0) return;

    state.isBusy = true;
    state.lastBetChips = [...state.betChips];
    state.phase = "dealing";
    state.dealerCards = [];
    state.dealerHoleHidden = true;
    state.playerHands = [
      {
        cards: [],
        bet: totalBet,
        isSplit: false,
        doubled: false,
        stood: false,
        result: null,
        resultLabel: "",
      },
    ];
    state.activeHandIndex = 0;

    el.roundMessage.textContent = "正在发牌...";
    syncUI(true);

    checkShoeThresholdBeforeRound();

    // 玩家第1张
    await dealToPlayerHand(0);

    // 庄家第1张（明牌）
    await dealToDealer();

    // 玩家第2张
    await dealToPlayerHand(0);

    // 庄家第2张（暗牌）
    await dealToDealer();

    const playerEval = evaluateHand(state.playerHands[0].cards, false);
    const dealerEval = evaluateHand(state.dealerCards, false);

    if (playerEval.isBlackjack || dealerEval.isBlackjack) {
      await revealDealerHoleCard();
      await settleRound();
      return;
    }

    state.phase = "player";
    state.isBusy = false;
    el.roundMessage.textContent = "轮到你行动：要牌、停牌、双倍或分牌";
    syncUI(true);
  }

  async function revealDealerHoleCard() {
    if (!state.dealerHoleHidden) return;
    state.dealerHoleHidden = false;
    const holeInner = el.dealerCards.querySelectorAll(".card-inner")[1];
    if (holeInner) {
      sound && sound.playCardFlip();
      holeInner.classList.remove("is-flipped");
      await sleep(720);
    }
    updateDealerScoreUI();
  }

  /* ===== 玩家操作 ===== */
  async function playerHit() {
    if (state.phase !== "player" || state.isBusy) return;
    state.isBusy = true;
    updateActionButtons();

    const hand = state.playerHands[state.activeHandIndex];
    await dealToPlayerHand(state.activeHandIndex);

    const evalRes = evaluateHand(hand.cards, hand.isSplit);
    renderPlayerHands();

    if (evalRes.isBust || evalRes.total === 21) {
      if (evalRes.isBust) sound && sound.playLose();
      hand.stood = true;
      await sleep(480);
      await advanceToNextHandOrDealer();
    } else {
      state.isBusy = false;
      updateActionButtons();
    }
  }

  async function playerStand() {
    if (state.phase !== "player" || state.isBusy) return;
    state.isBusy = true;
    state.playerHands[state.activeHandIndex].stood = true;
    updateActionButtons();
    await advanceToNextHandOrDealer();
  }

  async function playerDouble() {
    if (state.phase !== "player" || state.isBusy) return;
    const hand = state.playerHands[state.activeHandIndex];
    if (hand.cards.length !== 2 || state.bankroll < hand.bet) return;

    state.isBusy = true;
    state.bankroll -= hand.bet;
    hand.bet *= 2;
    hand.doubled = true;
    sound && sound.playChip(200);
    renderBankrollAndBet();
    updateActionButtons();

    await dealToPlayerHand(state.activeHandIndex);

    hand.stood = true;
    const evalRes = evaluateHand(hand.cards, hand.isSplit);
    if (evalRes.isBust) sound && sound.playLose();
    renderPlayerHands();

    await sleep(500);
    await advanceToNextHandOrDealer();
  }

  async function playerSplit() {
    if (state.phase !== "player" || state.isBusy) return;
    const hand = state.playerHands[state.activeHandIndex];
    if (
      hand.cards.length !== 2 ||
      state.playerHands.length >= 4 ||
      getCardPoint(hand.cards[0]) !== getCardPoint(hand.cards[1]) ||
      state.bankroll < hand.bet
    ) {
      return;
    }

    state.isBusy = true;
    state.bankroll -= hand.bet;
    sound && sound.playChip(160);

    const [c1, c2] = hand.cards;
    const handA = { cards: [c1], bet: hand.bet, isSplit: true, doubled: false, stood: false, result: null, resultLabel: "" };
    const handB = { cards: [c2], bet: hand.bet, isSplit: true, doubled: false, stood: false, result: null, resultLabel: "" };

    state.playerHands.splice(state.activeHandIndex, 1, handA, handB);
    renderBankrollAndBet();
    renderPlayerHands();
    updateActionButtons();

    await dealToPlayerHand(state.activeHandIndex);
    await dealToPlayerHand(state.activeHandIndex + 1);

    if (evaluateHand(handA.cards, true).total === 21) handA.stood = true;
    if (evaluateHand(handB.cards, true).total === 21) handB.stood = true;

    if (handA.stood) {
      await advanceToNextHandOrDealer();
      return;
    }

    el.roundMessage.textContent = `已分牌！请先操作第 ${state.activeHandIndex + 1} 手牌`;
    state.isBusy = false;
    updateActionButtons();
  }

  async function advanceToNextHandOrDealer() {
    // 跳过已停牌 / 已爆牌的手牌：分牌后会自动停牌，可能出现「轮到一手已经 stood 的牌」，
    // 那种手牌没有可执行的动作（四颗按钮全灰），必须直接跳过，否则回合永远推不到庄家。
    let nextIdx = state.activeHandIndex + 1;
    while (nextIdx < state.playerHands.length) {
      const h = state.playerHands[nextIdx];
      if (!h.stood && !evaluateHand(h.cards, h.isSplit).isBust) break;
      nextIdx += 1;
    }

    if (nextIdx < state.playerHands.length) {
      state.activeHandIndex = nextIdx;
      state.isBusy = false;
      el.roundMessage.textContent = `请操作第 ${nextIdx + 1} 手牌`;
      renderPlayerHands();
      updateActionButtons();
      return;
    }

    const allBusted = state.playerHands.every((h) => evaluateHand(h.cards, h.isSplit).isBust);
    state.phase = "dealer";
    renderPlayerHands();
    updateActionButtons();

    await revealDealerHoleCard();

    if (!allBusted) {
      el.roundMessage.textContent = "庄家回合：小于17点必须拿牌，17点（含软17）停牌";
      await runDealerTurn();
    }

    await settleRound();
  }

  async function runDealerTurn() {
    while (true) {
      const dealerEval = evaluateHand(state.dealerCards, false);
      if (dealerEval.total >= 17) break;
      await sleep(650);
      await dealToDealer();
      updateDealerScoreUI();
    }
    await sleep(450);
  }

  /* ===== 结算 ===== */
  async function settleRound() {
    const dealerEval = evaluateHand(state.dealerCards, false);
    let totalReturn = 0;
    let totalWagered = 0;
    let hasBlackjackWin = false;
    let hasNormalWin = false;

    state.playerHands.forEach((hand) => {
      totalWagered += hand.bet;
      const playerEval = evaluateHand(hand.cards, hand.isSplit);

      if (playerEval.isBust) {
        hand.result = "bust";
        hand.resultLabel = "爆牌 BUST";
      } else if (playerEval.isBlackjack && !dealerEval.isBlackjack) {
        totalReturn += hand.bet * 2.5;
        hand.result = "blackjack";
        hand.resultLabel = `BLACKJACK +${formatMoney(hand.bet * 1.5)}`;
        hasBlackjackWin = true;
      } else if (dealerEval.isBlackjack && !playerEval.isBlackjack) {
        hand.result = "lose";
        hand.resultLabel = "庄家 BJ";
      } else if (dealerEval.isBust) {
        totalReturn += hand.bet * 2;
        hand.result = "win";
        hand.resultLabel = `赢 +${formatMoney(hand.bet)}`;
        hasNormalWin = true;
      } else if (playerEval.total > dealerEval.total) {
        totalReturn += hand.bet * 2;
        hand.result = "win";
        hand.resultLabel = `赢 +${formatMoney(hand.bet)}`;
        hasNormalWin = true;
      } else if (playerEval.total < dealerEval.total) {
        hand.result = "lose";
        hand.resultLabel = "庄家胜";
      } else {
        totalReturn += hand.bet;
        hand.result = "push";
        hand.resultLabel = "平局 PUSH";
      }
    });

    state.bankroll += totalReturn;
    const netProfit = totalReturn - totalWagered;

    if (hasBlackjackWin) sound && sound.playBlackjack();
    else if (hasNormalWin && netProfit > 0) sound && sound.playWin();
    else if (netProfit < 0) sound && sound.playLose();

    if (netProfit > 0) {
      el.roundMessage.textContent = `本局净赢 ${formatMoney(netProfit)}！点击「再来一局」继续`;
    } else if (netProfit === 0) {
      el.roundMessage.textContent = "本局平局，筹码已退回";
    } else {
      el.roundMessage.textContent = `本局损失 ${formatMoney(Math.abs(netProfit))}，再接再厉！`;
    }

    state.phase = "roundOver";
    state.isBusy = false;
    syncUI(true);
    saveProgress();

    if (state.bankroll <= 0) {
      showToast("筹码已用完，可点击右上角「抢劫」重新搞来 $2,000", 4500);
    }
  }

  function resetToBettingPhase() {
    if (state.isBusy) return;
    state.phase = "betting";
    state.betChips = [];
    state.dealerCards = [];
    state.dealerHoleHidden = true;
    state.playerHands = [];
    state.activeHandIndex = 0;

    checkShoeThresholdBeforeRound();

    el.roundMessage.textContent = "请点击下方筹码下注，然后点击「发牌」";
    syncUI(true);
    saveProgress();
  }

  /* ===== 事件绑定（仅绑定一次） ===== */
  function bindEvents() {
    if (bound) return;
    bound = true;

    el.chipRack.addEventListener("click", (e) => {
      const btn = e.target.closest(".casino-chip");
      if (!btn) return;
      addBetChip(parseInt(btn.dataset.value, 10));
    });

    el.clearBetBtn.addEventListener("click", clearBet);
    el.rebetBtn.addEventListener("click", rebetLastRound);
    el.dealBtn.addEventListener("click", () => run(startRound));
    el.hitBtn.addEventListener("click", () => run(playerHit));
    el.standBtn.addEventListener("click", () => run(playerStand));
    el.doubleBtn.addEventListener("click", () => run(playerDouble));
    el.splitBtn.addEventListener("click", () => run(playerSplit));
    el.newRoundBtn.addEventListener("click", resetToBettingPhase);
  }

  function cacheEls() {
    el = {
      shoeProgressFill: document.getElementById("shoe-progress-fill"),
      shoeOrigin: document.getElementById("shoe-origin"),
      dealerCards: document.getElementById("dealer-cards"),
      dealerScore: document.getElementById("dealer-score"),
      playerHands: document.getElementById("player-hands"),
      roundMessage: document.getElementById("round-message"),
      betCircle: document.getElementById("bet-circle"),
      betChipsStack: document.getElementById("bet-chips-stack"),
      currentBetDisplay: document.getElementById("current-bet-display"),
      betHint: document.getElementById("bet-hint"),
      chipRack: document.getElementById("chip-rack"),
      bettingActions: document.getElementById("betting-actions"),
      playActions: document.getElementById("play-actions"),
      roundOverActions: document.getElementById("round-over-actions"),
      clearBetBtn: document.getElementById("clear-bet-btn"),
      rebetBtn: document.getElementById("rebet-btn"),
      dealBtn: document.getElementById("deal-btn"),
      hitBtn: document.getElementById("hit-btn"),
      standBtn: document.getElementById("stand-btn"),
      doubleBtn: document.getElementById("double-btn"),
      splitBtn: document.getElementById("split-btn"),
      newRoundBtn: document.getElementById("new-round-btn"),
    };
  }

  /* ===== 对外接口 ===== */
  function init() {
    sound = window.CasinoSound;
    // DOM 查询与事件绑定一样只需做一次，避免 reset() / 切换模式时重复查询
    if (!bound) cacheEls();
    bindEvents();

    state = createState();
    const saved = loadProgress();
    if (saved) {
      // 恢复局间稳态：余额 / 牌靴 / 上局注码（校验失败时 loadProgress 已返回 null，走全新开局）
      state.bankroll = saved.bankroll;
      state.shoe = saved.shoe;
      state.lastBetChips = saved.lastBetChips;
      updateShoeUI();
    } else {
      buildAndShuffleShoe(false);
    }
    el.roundMessage.textContent = "请点击下方筹码下注，然后点击「发牌」";
    syncUI(true);
    saveProgress();
  }

  function destroy() {
    abortPending();

    // 清空桌面动态内容
    if (el.dealerCards) el.dealerCards.innerHTML = "";
    if (el.playerHands) el.playerHands.innerHTML = "";
    if (el.betChipsStack) el.betChipsStack.innerHTML = "";
    if (el.dealerScore) {
      el.dealerScore.textContent = "--";
      el.dealerScore.className = "score-badge";
    }
    if (el.currentBetDisplay) el.currentBetDisplay.textContent = "$0";
    if (el.betCircle) el.betCircle.classList.remove("has-bet");
    if (el.bettingActions) el.bettingActions.classList.remove("hidden");
    if (el.playActions) el.playActions.classList.add("hidden");
    if (el.roundOverActions) el.roundOverActions.classList.add("hidden");

    state = createState();
  }

  function reset() {
    destroy();
    // 「抢劫」= 清档重来：丢掉旧存档，回到 $2,000 并由 init() 落盘新的稳态
    clearProgress();
    init();
  }

  window.BlackjackGame = { init, reset, destroy };
})();
