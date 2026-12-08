/**
 * 德州扑克 Texas Hold'em 模块
 * 对外接口：window.HoldemGame = { init(), reset(), destroy() }
 *
 * 玩法：玩家 + 3 名西部风格 AI，单挑桌 4 人，盲注 $10 / $20，无上限注
 * 规则：庄家位轮转、翻牌前 → 翻牌 → 转牌 → 河牌 → 摊牌，7 选 5 最大牌型
 * All-in：采用「有效筹码封顶主池」规则，超额部分在摊牌时退还，避免边池 Bug
 */
(() => {
  "use strict";

  const SB = 10;
  const BB = 20;
  const START_CHIPS = 1000;

  const SUITS = [
    { s: "♠", color: "black" },
    { s: "♥", color: "red" },
    { s: "♦", color: "red" },
    { s: "♣", color: "black" },
  ];
  const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const RANK_ORDER = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13, A: 14 };
  const CAT_BASE = [0.14, 0.36, 0.56, 0.72, 0.84, 0.9, 0.95, 0.98, 0.995, 1];

  const AI_PROFILES = [
    {
      name: "谨慎的牧场主",
      avatar: "🤠",
      tag: "RANCHER",
      tight: 0.66,
      aggr: 0.3,
      bluff: 0.04,
      lines: {
        fold: ["这手牌不值得我押上牛群。", "稳着点，牛仔，我不跟。", "我数过草料，也数过牌，算了。"],
        check: ["先看看你们的脸色。", "我不急，马还拴着呢。", "过牌，让子弹飞一会儿。"],
        call: ["跟一手，就当买草料。", "这个价，我还付得起。", "行吧，陪你走一段。"],
        raise: ["我的牧场不卖，但这池子我要了。", "加注。我从不拿牲口开玩笑。", "别逼我把地契押上。"],
        allin: ["全下。今年收成不错。", "我把整个牧场都推上桌了。"],
        win: ["老天赏饭，收工。", "回去给马添点料。"],
        lose: ["唉，又得卖两头牛了。", "输赢都是命，收摊。"],
      },
    },
    {
      name: "爱偷鸡的赏金猎人",
      avatar: "🎯",
      tag: "BOUNTY",
      tight: 0.34,
      aggr: 0.76,
      bluff: 0.32,
      lines: {
        fold: ["这单不接了，撤。", "哼，赏金不够，我走。", "留得青山在，下次爆你的头。"],
        check: ["慢慢来，枪还没上膛。", "过牌，看看谁先眨眼。", "别急，好戏在后头。"],
        call: ["跟。我闻到了血的味道。", "这点钱，买不了我的命。", "跟一手，顺便看看你的底。"],
        raise: ["加注。你手在抖，伙计。", "我啥都没有，你敢跟吗？", "这池子归我了，别抢。"],
        allin: ["全下。要么你埋我，要么我埋你。", "掏枪吧，牛仔。"],
        win: ["赏金到手，人头归我。", "早说了，别跟我玩牌。"],
        lose: ["算你狠，这单我认栽。", "下次见面，我不打牌了。"],
      },
    },
    {
      name: "头铁的酒鬼",
      avatar: "🥃",
      tag: "DRUNK",
      tight: 0.14,
      aggr: 0.48,
      bluff: 0.18,
      lines: {
        fold: ["嗝……这手真不行。", "不跟了，酒没了。", "算了算了，留着钱买酒。"],
        check: ["过。先干一杯。", "嘿嘿，我不看牌也过。", "让让你们，我喝酒。"],
        call: ["跟！钱是赚出来的！", "这点钱还不够我一瓶威士忌。", "跟跟跟，别磨叽。"],
        raise: ["加注！我头铁我怕谁！", "再来一杯，再加一注！", "谁先怂谁是孙子！"],
        allin: ["全下！反正明天还能挣！", "我全部家当，外加这瓶酒！"],
        win: ["哈哈哈！酒钱有了！", "看到没，喝醉了才看得清牌。"],
        lose: ["嗝……我的酒钱……", "没事，反正我也不记得了。"],
      },
    },
  ];

  const ABORT = { name: "AbortError" };

  let el = {};
  let state = null;
  let gen = 0;
  const timers = new Map();
  let bound = false;
  let sound = null;
  let uid = 0;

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
      if (err !== ABORT) console.error("[Holdem]", err);
    });
  }

  /* ===== 工具 ===== */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const fmt = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
  const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function rankName(v) {
    if (v === 14) return "A";
    if (v === 13) return "K";
    if (v === 12) return "Q";
    if (v === 11) return "J";
    return String(v);
  }

  /* ===== 牌型判定（7 选 5） ===== */
  function evaluate5(cards) {
    const vals = cards.map((c) => RANK_ORDER[c.rank]).sort((a, b) => b - a);
    const suits = cards.map((c) => c.suit);
    const flush = suits.every((s) => s === suits[0]);

    const uniq = [...new Set(vals)];
    let straightHigh = 0;
    if (uniq.length === 5) {
      if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
      else if (uniq[0] === 14 && uniq[1] === 5 && uniq[4] === 2) straightHigh = 5; // A-2-3-4-5 轮子顺
    }

    const counts = {};
    vals.forEach((v) => (counts[v] = (counts[v] || 0) + 1));
    const groups = Object.entries(counts)
      .map(([v, c]) => ({ v: Number(v), c }))
      .sort((a, b) => b.c - a.c || b.v - a.v);

    if (flush && straightHigh === 14) return { cat: 9, score: [9, 14], name: "皇家同花顺" };
    if (flush && straightHigh) return { cat: 8, score: [8, straightHigh], name: "同花顺" };
    if (groups[0].c === 4) return { cat: 7, score: [7, groups[0].v, groups[1].v], name: "四条" };
    if (groups[0].c === 3 && groups[1].c === 2) return { cat: 6, score: [6, groups[0].v, groups[1].v], name: "葫芦" };
    if (flush) return { cat: 5, score: [5, ...vals], name: "同花" };
    if (straightHigh) return { cat: 4, score: [4, straightHigh], name: "顺子" };
    if (groups[0].c === 3) return { cat: 3, score: [3, groups[0].v, groups[1].v, groups[2].v], name: "三条" };
    if (groups[0].c === 2 && groups[1].c === 2)
      return { cat: 2, score: [2, groups[0].v, groups[1].v, groups[2].v], name: "两对" };
    if (groups[0].c === 2) return { cat: 1, score: [1, groups[0].v, groups[1].v, groups[2].v, groups[3].v], name: "一对" };
    return { cat: 0, score: [0, ...vals], name: "高牌" };
  }

  function compareScore(a, b) {
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) {
      const x = a[i] || 0;
      const y = b[i] || 0;
      if (x !== y) return x > y ? 1 : -1;
    }
    return 0;
  }

  function combos5(cards) {
    const out = [];
    const n = cards.length;
    for (let a = 0; a < n - 4; a++)
      for (let b = a + 1; b < n - 3; b++)
        for (let c = b + 1; c < n - 2; c++)
          for (let d = c + 1; d < n - 1; d++)
            for (let e = d + 1; e < n; e++) out.push([cards[a], cards[b], cards[c], cards[d], cards[e]]);
    return out;
  }

  function evaluateBest(cards) {
    if (cards.length < 5) return describeHand(cards);
    let best = null;
    for (const combo of combos5(cards)) {
      const res = evaluate5(combo);
      if (!best || compareScore(res.score, best.score) > 0) best = res;
    }
    return best;
  }

  function describeHand(cards) {
    if (!cards || cards.length === 0) return { cat: -1, score: [-1], name: "—" };
    if (cards.length >= 5) return evaluateBest(cards);

    const vals = cards.map((c) => RANK_ORDER[c.rank]).sort((a, b) => b - a);
    const counts = {};
    vals.forEach((v) => (counts[v] = (counts[v] || 0) + 1));
    const groups = Object.entries(counts)
      .map(([v, c]) => ({ v: Number(v), c }))
      .sort((a, b) => b.c - a.c || b.v - a.v);

    if (groups[0].c >= 3) return { cat: 3, score: [3, groups[0].v], name: `三条 ${rankName(groups[0].v)}` };
    if (groups[0].c === 2 && groups[1] && groups[1].c === 2)
      return { cat: 2, score: [2, groups[0].v, groups[1].v], name: "两对" };
    if (groups[0].c === 2) return { cat: 1, score: [1, groups[0].v], name: `一对 ${rankName(groups[0].v)}` };
    return { cat: 0, score: [0, vals[0]], name: `高牌 ${rankName(vals[0])}` };
  }

  /* ===== 牌堆 ===== */
  function newDeck() {
    const deck = [];
    for (const suit of SUITS) for (const rank of RANKS) deck.push({ rank, suit: suit.s, color: suit.color, uid: 0 });
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function draw() {
    if (state.deck.length === 0) state.deck = newDeck();
    const card = state.deck.pop();
    card.uid = ++uid;
    return card;
  }

  /* ===== 状态 ===== */
  function makePlayer(id, opt) {
    return {
      id,
      name: opt.name,
      avatar: opt.avatar,
      isHuman: !!opt.isHuman,
      profile: opt.profile || null,
      chips: START_CHIPS,
      hole: [],
      bet: 0,
      totalBet: 0,
      folded: false,
      allIn: false,
      needsToAct: false,
      revealed: false,
      lastAction: "",
      best: null,
      isWinner: false,
      speech: "",
      speechTimer: null,
    };
  }

  function createState() {
    const players = [makePlayer(0, { name: "你", avatar: "🤵", isHuman: true })];
    AI_PROFILES.forEach((prof, i) => players.push(makePlayer(i + 1, { name: prof.name, avatar: prof.avatar, profile: prof })));
    return {
      players,
      board: [],
      deck: [],
      pot: 0,
      dealer: -1,
      phase: "idle", // idle | preflop | flop | turn | river | showdown | handover
      currentBet: 0,
      minRaise: BB,
      activeIndex: -1,
      handNo: 0,
      pending: null,
      raiseOpen: false,
      busy: false,
      message: "点击「开始牌局」入座 · 盲注 $10 / $20",
    };
  }

  /* ===== DOM 构建 ===== */
  function cardEl(card, faceDown) {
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
    back.innerHTML = `<div class="card-back-pattern"><div class="card-back-emblem">♦</div></div>`;

    inner.appendChild(front);
    inner.appendChild(back);
    slot.appendChild(inner);
    return slot;
  }

  /** 按 uid 差异更新牌面，避免每次渲染都重建（保留动画） */
  function diffCards(container, cards, faceDown) {
    if (!container) return;
    const wanted = cards.map((c) => `u${c.uid}`);
    [...container.children].forEach((ch) => {
      if (!wanted.includes(ch.dataset.uid)) ch.remove();
    });

    cards.forEach((c, i) => {
      let slot = container.querySelector(`[data-uid="u${c.uid}"]`);
      if (!slot) {
        slot = cardEl(c, faceDown);
        slot.dataset.uid = `u${c.uid}`;
        slot.classList.add("card-enter");
        container.appendChild(slot);
      } else {
        const inner = slot.querySelector(".card-inner");
        const isDown = inner.classList.contains("is-flipped");
        if (isDown !== faceDown) {
          inner.classList.toggle("is-flipped", faceDown);
          if (!faceDown && sound) sound.playCardFlip();
        }
      }
      if (container.children[i] !== slot) container.insertBefore(slot, container.children[i] || null);
    });
  }

  function buildSeat(p) {
    const seat = document.createElement("div");
    seat.className = `seat seat-pos-${p.id}` + (p.isHuman ? " is-player" : "");
    seat.dataset.id = p.id;
    seat.innerHTML = `
      <div class="speech-bubble" data-role="speech"></div>
      <div class="dealer-chip" data-role="dealer">D</div>
      <div class="seat-top">
        <div class="seat-avatar">${p.avatar}</div>
        <div class="seat-info">
          <div class="seat-name">${p.name}</div>
          <div class="seat-chips" data-role="chips">$0</div>
        </div>
      </div>
      <div class="seat-cards" data-role="cards"></div>
      <div class="seat-meta">
        <span class="seat-action" data-role="action"></span>
        <span class="seat-bet" data-role="bet"></span>
      </div>
      <div class="seat-handname" data-role="handname"></div>
    `;
    return seat;
  }

  function updateSeat(seat, p) {
    const s = state;
    seat.classList.toggle("folded", p.folded);
    seat.classList.toggle("active", s.activeIndex === p.id && !p.folded);
    seat.classList.toggle("allin", p.allIn && !p.folded);
    seat.classList.toggle("winner", p.isWinner);

    seat.querySelector('[data-role="chips"]').textContent = fmt(p.chips);
    seat.querySelector('[data-role="action"]').textContent = p.lastAction || "";
    seat.querySelector('[data-role="bet"]').textContent = p.bet > 0 ? fmt(p.bet) : "";
    seat.querySelector('[data-role="dealer"]').classList.toggle("show", s.dealer === p.id);

    const bubble = seat.querySelector('[data-role="speech"]');
    bubble.textContent = p.speech || "";
    bubble.classList.toggle("show", !!p.speech);

    const down = !p.isHuman && !p.revealed;
    diffCards(seat.querySelector('[data-role="cards"]'), p.hole, down);

    const handnameEl = seat.querySelector('[data-role="handname"]');
    let handText = "";
    if (p.isHuman && p.hole.length) {
      const desc = describeHand([...p.hole, ...s.board]);
      handText = `牌型 · ${desc.name}`;
    } else if (p.revealed && !p.folded && p.hole.length) {
      handText = p.best ? p.best.name : "";
    }
    handnameEl.textContent = handText;
    handnameEl.classList.toggle("show", !!handText);
  }

  function renderSeats() {
    state.players.forEach((p) => {
      const host = p.isHuman ? el.playerSeat : el.seatsLayer;
      let seat = host.querySelector(`.seat[data-id="${p.id}"]`);
      if (!seat) {
        seat = buildSeat(p);
        host.appendChild(seat);
      }
      updateSeat(seat, p);
    });
  }

  function renderBoard() {
    diffCards(el.boardCards, state.board, false);
  }

  function renderPot() {
    el.potValue.textContent = fmt(state.pot);
  }

  function renderMessage() {
    el.message.textContent = state.message;
  }

  function updateTopStats() {
    if (!window.CasinoShell) return;
    window.CasinoShell.setStats("你的筹码 CHIPS", fmt(state.players[0].chips), "盲注 BLINDS", "$10 / $20");
  }

  function renderActions() {
    const s = state;
    const human = s.players[0];
    const toCall = Math.max(0, s.currentBet - human.bet);
    const isTurn = !!s.pending;

    el.foldBtn.disabled = !isTurn;
    el.callBtn.disabled = !isTurn;
    el.raiseBtn.disabled = !isTurn || human.bet + human.chips <= s.currentBet;
    el.allinBtn.disabled = !isTurn || human.chips <= 0;
    el.callBtn.textContent = toCall > 0 ? `跟注 CALL ${fmt(Math.min(toCall, human.chips))}` : "过牌 CHECK";

    const showNext = s.phase === "idle" || s.phase === "handover";
    [el.foldBtn, el.callBtn, el.raiseBtn, el.allinBtn].forEach((b) => b.classList.toggle("hidden", showNext));
    el.nextBtn.classList.toggle("hidden", !showNext);
    el.nextBtn.textContent = s.handNo === 0 ? "开始牌局 DEAL" : "下一局 NEXT HAND";
    el.nextBtn.disabled = s.busy;

    if (!isTurn && !showNext) {
      el.turnHint.textContent =
        s.phase === "showdown" ? "摊牌中…" : s.activeIndex >= 0 ? `等待 ${s.players[s.activeIndex].name} 行动…` : "发牌中…";
    } else if (isTurn) {
      el.turnHint.textContent = toCall > 0 ? `你需要跟注 ${fmt(toCall)}` : "无人下注，可以过牌或加注";
    } else {
      el.turnHint.textContent = "盲注 $10 / $20 · 有效筹码封顶";
    }

    el.hudHand.textContent = human.hole.length ? describeHand([...human.hole, ...s.board]).name : "—";
    el.hudPot.textContent = fmt(s.pot);
    el.hudCall.textContent = toCall > 0 ? fmt(toCall) : "—";
  }

  function render() {
    if (!state) return;
    renderSeats();
    renderBoard();
    renderPot();
    renderMessage();
    renderActions();
    updateTopStats();
  }

  /* ===== 座位与流程工具 ===== */
  const alivePlayers = () => state.players.filter((p) => !p.folded);
  const ableToAct = () => state.players.filter((p) => !p.folded && !p.allIn);

  function postBlind(p, amount, label) {
    const amt = Math.min(amount, p.chips);
    p.chips -= amt;
    p.bet += amt;
    p.totalBet += amt;
    state.pot += amt;
    if (p.chips === 0) p.allIn = true;
    p.lastAction = `${label} ${fmt(amt)}`;
  }

  function payChips(p, amount) {
    const amt = Math.max(0, Math.min(amount, p.chips));
    p.chips -= amt;
    p.bet += amt;
    p.totalBet += amt;
    state.pot += amt;
    if (p.chips === 0) p.allIn = true;
    if (amt > 0 && sound) sound.playChip(amt >= 100 ? 80 : 0);
    return amt;
  }

  function firstPostflopIndex() {
    for (let i = 1; i <= 4; i++) {
      const idx = (state.dealer + i) % 4;
      const p = state.players[idx];
      if (!p.folded && !p.allIn) return idx;
    }
    return -1;
  }

  function collectBets() {
    state.players.forEach((p) => {
      p.bet = 0;
    });
    state.currentBet = 0;
    state.minRaise = BB;
  }

  function say(p, key) {
    if (!p.profile) return;
    const pool = p.profile.lines[key];
    if (!pool || !pool.length) return;
    p.speech = rand(pool);
    clearTimeout(p.speechTimer);
    p.speechTimer = setTimeout(() => {
      p.speech = "";
      renderSeats();
    }, 2600);
  }

  /* ===== 开局 ===== */
  function startHand() {
    const s = state;
    if (s.busy) return;
    if (s.phase !== "idle" && s.phase !== "handover") return;

    if (s.players[0].chips <= 0) {
      s.message = "你的筹码已输光，点击右上角「重置」重新上桌";
      render();
      return;
    }

    s.players.forEach((p) => {
      if (!p.isHuman && p.chips < BB) {
        p.chips = START_CHIPS;
        window.CasinoShell && window.CasinoShell.toast(`${p.name} 又换了一袋金币上桌`);
      }
    });

    s.handNo++;
    s.deck = newDeck();
    s.board = [];
    s.pot = 0;
    s.currentBet = 0;
    s.minRaise = BB;
    s.activeIndex = -1;
    s.raiseOpen = false;
    s.pending = null;
    s.players.forEach((p) => {
      p.hole = [];
      p.bet = 0;
      p.totalBet = 0;
      p.folded = false;
      p.allIn = false;
      p.needsToAct = false;
      p.revealed = false;
      p.lastAction = "";
      p.best = null;
      p.isWinner = false;
      p.speech = "";
    });
    s.dealer = (s.dealer + 1) % 4;
    s.phase = "preflop";
    s.busy = true;
    s.message = `第 ${s.handNo} 局 · 庄家位：${s.players[s.dealer].name}`;
    closeRaisePanel();
    render();

    run(playHand);
  }

  async function playHand() {
    const s = state;
    const my = gen;
    const sbIdx = (s.dealer + 1) % 4;
    const bbIdx = (s.dealer + 2) % 4;

    postBlind(s.players[sbIdx], SB, "小盲");
    postBlind(s.players[bbIdx], BB, "大盲");
    s.currentBet = BB;
    s.minRaise = BB;
    if (sound) sound.playChip(60);
    render();
    await sleep(420);

    await dealHoleCards();
    if (my !== gen) return;

    s.message = "翻牌前 PRE-FLOP · 下注轮";
    render();
    await sleep(260);
    await bettingRound((bbIdx + 1) % 4);
    if (my !== gen) return;
    if (alivePlayers().length <= 1) return finishByFold();

    const streets = [
      ["flop", 3, "翻牌 FLOP"],
      ["turn", 1, "转牌 TURN"],
      ["river", 1, "河牌 RIVER"],
    ];

    for (const [phase, count, label] of streets) {
      s.phase = phase;
      collectBets();
      if (sound) sound.playChip(-200);
      s.message = `${label} · 发公共牌`;
      render();
      await sleep(380);
      if (my !== gen) return;

      await dealBoard(count);
      if (my !== gen) return;

      s.message = `${label} · 下注轮`;
      render();
      await sleep(300);

      if (alivePlayers().length <= 1) return finishByFold();
      if (ableToAct().length <= 1) continue; // 全部 all-in，自动跑完牌面

      await bettingRound(firstPostflopIndex());
      if (my !== gen) return;
      if (alivePlayers().length <= 1) return finishByFold();
    }

    collectBets();
    render();
    await showdown();
  }

  async function dealHoleCards() {
    const s = state;
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) {
        const p = s.players[(s.dealer + 1 + i) % 4];
        p.hole.push(draw());
        if (sound) sound.playCardSlide();
        render();
        await sleep(170);
      }
    }
    render();
  }

  async function dealBoard(count) {
    const s = state;
    for (let i = 0; i < count; i++) {
      s.board.push(draw());
      if (sound) sound.playCardSlide();
      render();
      await sleep(240);
    }
  }

  /* ===== 下注轮 ===== */
  async function bettingRound(startIdx) {
    const s = state;
    const my = gen;
    s.players.forEach((p) => {
      p.needsToAct = !p.folded && !p.allIn;
    });

    let idx = startIdx;
    let guard = 0;
    while (guard++ < 200) {
      if (my !== gen) return;
      if (alivePlayers().length <= 1) break;
      if (!s.players.some((p) => !p.folded && !p.allIn && p.needsToAct)) break;

      const p = s.players[idx];
      if (p && !p.folded && !p.allIn && p.needsToAct) {
        s.activeIndex = idx;
        render();
        await takeTurn(p);
        if (my !== gen) return;
        s.activeIndex = -1;
        render();
      }
      idx = (idx + 1) % 4;
    }

    s.players.forEach((p) => {
      p.needsToAct = false;
    });
    s.activeIndex = -1;
  }

  async function takeTurn(p) {
    const toCall = Math.max(0, state.currentBet - p.bet);

    if (p.isHuman) {
      const action = await waitHuman(p, toCall);
      if (!action || action.type === "abort") return;
      applyAction(p, action);
      render();
      return;
    }

    await sleep(700 + Math.random() * 500);
    const action = decideAI(p, toCall);
    say(p, action.type);
    render();
    await sleep(720);
    applyAction(p, action);
    render();
  }

  function waitHuman(p, toCall) {
    return new Promise((resolve) => {
      state.pending = { resolve, toCall, player: p };
      state.raiseOpen = false;
      render();
    });
  }

  function resolveHuman(action) {
    const pend = state.pending;
    if (!pend) return;
    state.pending = null;
    state.raiseOpen = false;
    closeRaisePanel();
    pend.resolve(action);
    render();
  }

  function applyAction(p, action) {
    const s = state;
    const toCall = Math.max(0, s.currentBet - p.bet);

    switch (action.type) {
      case "fold":
        p.folded = true;
        p.lastAction = "弃牌";
        break;

      case "check":
        p.lastAction = "过牌";
        break;

      case "call": {
        const amt = payChips(p, toCall);
        p.lastAction = p.allIn ? `全下 ${fmt(p.bet)}` : `跟注 ${fmt(amt)}`;
        break;
      }

      case "raise": {
        let target = Math.min(action.to, p.bet + p.chips);
        if (target <= s.currentBet) target = Math.min(s.currentBet + s.minRaise, p.bet + p.chips);
        payChips(p, target - p.bet);
        if (p.bet > s.currentBet) {
          s.minRaise = Math.max(BB, p.bet - s.currentBet);
          s.currentBet = p.bet;
          s.players.forEach((o) => {
            if (o !== p && !o.folded && !o.allIn) o.needsToAct = true;
          });
          p.lastAction = p.allIn ? `全下 ${fmt(p.bet)}` : `加注到 ${fmt(p.bet)}`;
        } else {
          p.lastAction = `跟注 ${fmt(p.bet)}`;
        }
        break;
      }

      case "allin": {
        payChips(p, p.chips);
        if (p.bet > s.currentBet) {
          s.minRaise = Math.max(BB, p.bet - s.currentBet);
          s.currentBet = p.bet;
          s.players.forEach((o) => {
            if (o !== p && !o.folded && !o.allIn) o.needsToAct = true;
          });
          p.lastAction = `全下 ${fmt(p.bet)}`;
        } else {
          p.lastAction = `全下跟注 ${fmt(p.bet)}`;
        }
        break;
      }
      default:
        break;
    }

    p.needsToAct = false;
  }

  /* ===== AI 决策 ===== */
  function preflopStrength(hole) {
    const vals = hole.map((c) => RANK_ORDER[c.rank]).sort((a, b) => b - a);
    const [a, b] = vals;
    const suited = hole[0].suit === hole[1].suit;
    let s;
    if (a === b) {
      s = 0.5 + (a / 14) * 0.45;
    } else {
      s = ((a + b) / 28) * 0.52;
      if (suited) s += 0.06;
      if (a - b === 1) s += 0.05;
      if (a >= 11 && b >= 10) s += 0.08;
      if (a >= 13 && b >= 9) s += 0.04;
    }
    return clamp(s, 0.06, 0.95);
  }

  function aiStrength(p) {
    const s = state;
    if (s.board.length === 0) return preflopStrength(p.hole);
    const best = evaluateBest([...p.hole, ...s.board]);
    let v = CAT_BASE[best.cat];
    const kicker = best.score[1] || 2;
    v += (kicker / 14 - 0.5) * 0.05;
    if (s.board.length >= 5) {
      const boardBest = evaluateBest(s.board);
      if (boardBest.cat >= best.cat) v -= 0.14; // 公共牌即可成型，自己的牌没有优势
    }
    return clamp(v, 0, 1);
  }

  function aiRaiseTo(p, frac) {
    const s = state;
    const toCall = Math.max(0, s.currentBet - p.bet);
    const max = p.bet + p.chips;
    let target = s.currentBet + Math.max(s.minRaise, Math.round(((s.pot + toCall) * frac) / 10) * 10);
    target = Math.min(target, max);
    if (target <= s.currentBet) return { type: toCall > 0 ? "call" : "check" };
    return { type: "raise", to: target };
  }

  function decideAI(p, toCall) {
    const prof = p.profile;
    const noise = (Math.random() - 0.5) * 0.16;
    let s = clamp(aiStrength(p) + noise, 0, 1);
    if (Math.random() < prof.bluff) s += 0.12; // 偷鸡时虚张声势
    const canRaise = p.bet + p.chips > state.currentBet;

    if (toCall <= 0) {
      if (canRaise && s > 0.7 && Math.random() < 0.35 + prof.aggr * 0.5) return aiRaiseTo(p, 0.55);
      if (canRaise && s < 0.3 && Math.random() < prof.bluff) return aiRaiseTo(p, 0.6);
      return { type: "check" };
    }

    const potOdds = toCall / (state.pot + toCall);
    if (s < prof.tight * 0.62 + potOdds * 0.45) return { type: "fold" };
    if (canRaise && s > 0.8 && Math.random() < 0.38 + prof.aggr * 0.45) return aiRaiseTo(p, 0.7);
    if (p.chips <= toCall) return { type: "allin" };
    return { type: "call" };
  }

  /* ===== 结算 ===== */
  function finishByFold() {
    const s = state;
    const winner = alivePlayers()[0];
    if (!winner) return;
    const amount = s.pot;
    winner.chips += amount;
    winner.isWinner = true;
    winner.revealed = false;
    s.phase = "handover";
    s.busy = false;
    s.activeIndex = -1;
    s.pending = null;
    s.message = `${winner.name} 收下底池 ${fmt(amount)}（其余玩家全部弃牌）`;
    if (sound) {
      if (winner.isHuman) sound.playWin();
      else sound.playLose();
    }
    render();
  }

  async function showdown() {
    const s = state;
    const my = gen;

    s.phase = "showdown";
    s.pending = null;
    s.activeIndex = -1;
    s.players.forEach((p) => {
      if (!p.folded) p.revealed = true;
    });
    s.message = "摊牌 SHOWDOWN";
    render();
    await sleep(620);
    if (my !== gen) return;

    const contenders = s.players.filter((p) => !p.folded);
    contenders.forEach((p) => {
      p.best = evaluateBest([...p.hole, ...s.board]);
    });
    render();
    await sleep(320);
    if (my !== gen) return;

    // 有效筹码封顶：有 All-in 时，超额部分退还，避免边池计算
    const allIns = contenders.filter((p) => p.allIn);
    if (allIns.length) {
      const cap = Math.min(...allIns.map((p) => p.totalBet));
      contenders.forEach((p) => {
        if (p.totalBet > cap) {
          const extra = p.totalBet - cap;
          p.chips += extra;
          s.pot -= extra;
          p.totalBet = cap;
        }
      });
    }

    let best = contenders[0].best;
    contenders.forEach((p) => {
      if (compareScore(p.best.score, best.score) > 0) best = p.best;
    });
    const winners = contenders.filter((p) => compareScore(p.best.score, best.score) === 0);
    const pot = s.pot;
    const share = Math.floor(pot / winners.length);
    const remainder = pot - share * winners.length;
    winners.forEach((p, i) => {
      p.chips += share + (i === 0 ? remainder : 0);
      p.isWinner = true;
    });

    const humanWon = winners.some((p) => p.isHuman);
    if (sound) {
      if (humanWon) {
        if (best.cat >= 6) sound.playBlackjack();
        else sound.playWin();
      } else {
        sound.playLose();
      }
    }

    s.message = `${winners.map((w) => w.name).join("、")} 以「${best.name}」拿下底池 ${fmt(pot)}`;
    s.phase = "handover";
    s.busy = false;
    render();

    winners.forEach((w) => {
      if (!w.isHuman) say(w, "win");
    });
    s.players.forEach((p) => {
      if (!p.isHuman && !p.folded && !p.isWinner) say(p, "lose");
    });
    renderSeats();

    if (s.players[0].chips <= 0) {
      window.CasinoShell && window.CasinoShell.toast("你的筹码已输光，点击右上角「重置」重新上桌", 4200);
    }
  }

  /* ===== 加注面板 ===== */
  function raiseBounds() {
    const p = state.players[0];
    const max = p.bet + p.chips;
    const min = Math.min(Math.max(state.currentBet + state.minRaise, BB), max);
    return { min, max };
  }

  function suggestRaise(frac) {
    const { min, max } = raiseBounds();
    const toCall = Math.max(0, state.currentBet - state.players[0].bet);
    let target = state.currentBet + Math.round(((state.pot + toCall) * frac) / 10) * 10;
    return clamp(target, min, max);
  }

  function openRaisePanel() {
    if (!state.pending) return;
    const { min, max } = raiseBounds();
    if (max <= state.currentBet) return;
    state.raiseOpen = true;
    el.raisePanel.classList.remove("hidden");
    el.raiseSlider.min = String(min);
    el.raiseSlider.max = String(max);
    el.raiseSlider.step = "10";
    el.raiseSlider.value = String(suggestRaise(0.5));
    updateRaiseLabel();
  }

  function closeRaisePanel() {
    state.raiseOpen = false;
    if (el.raisePanel) el.raisePanel.classList.add("hidden");
  }

  function updateRaiseLabel() {
    el.raiseValue.textContent = fmt(parseInt(el.raiseSlider.value, 10));
  }

  /* ===== 事件绑定 ===== */
  function bindEvents() {
    if (bound) return;
    bound = true;

    el.nextBtn.addEventListener("click", () => {
      if (state.busy) return;
      startHand();
    });

    el.foldBtn.addEventListener("click", () => resolveHuman({ type: "fold" }));
    el.callBtn.addEventListener("click", () => {
      const toCall = Math.max(0, state.currentBet - state.players[0].bet);
      resolveHuman(toCall > 0 ? { type: "call" } : { type: "check" });
    });
    el.allinBtn.addEventListener("click", () => resolveHuman({ type: "allin" }));
    el.raiseBtn.addEventListener("click", () => {
      if (state.raiseOpen) closeRaisePanel();
      else openRaisePanel();
    });

    el.raiseSlider.addEventListener("input", updateRaiseLabel);
    el.raiseConfirm.addEventListener("click", () => {
      const to = parseInt(el.raiseSlider.value, 10);
      resolveHuman({ type: "raise", to });
    });
    el.raiseCancel.addEventListener("click", closeRaisePanel);

    el.raiseQuick.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-frac]");
      if (!btn) return;
      const frac = btn.dataset.frac;
      const { max } = raiseBounds();
      const value = frac === "allin" ? max : suggestRaise(parseFloat(frac));
      el.raiseSlider.value = String(value);
      updateRaiseLabel();
      if (sound) sound.playChip(40);
    });
  }

  function cacheEls() {
    el = {
      seatsLayer: document.getElementById("seats-layer"),
      playerSeat: document.getElementById("player-seat"),
      boardCards: document.getElementById("board-cards"),
      potValue: document.getElementById("pot-value"),
      message: document.getElementById("holdem-message"),
      foldBtn: document.getElementById("hd-fold"),
      callBtn: document.getElementById("hd-call"),
      raiseBtn: document.getElementById("hd-raise"),
      allinBtn: document.getElementById("hd-allin"),
      nextBtn: document.getElementById("hd-next"),
      turnHint: document.getElementById("hd-hint"),
      raisePanel: document.getElementById("raise-panel"),
      raiseSlider: document.getElementById("raise-slider"),
      raiseValue: document.getElementById("raise-value"),
      raiseQuick: document.getElementById("raise-quick"),
      raiseConfirm: document.getElementById("raise-confirm"),
      raiseCancel: document.getElementById("raise-cancel"),
      hudHand: document.getElementById("hud-hand"),
      hudPot: document.getElementById("hud-pot"),
      hudCall: document.getElementById("hud-call"),
    };
  }

  /* ===== 对外接口 ===== */
  function init() {
    gen++;
    sound = window.CasinoSound;
    cacheEls();
    bindEvents();

    if (el.seatsLayer) el.seatsLayer.innerHTML = "";
    if (el.playerSeat) el.playerSeat.innerHTML = "";
    if (el.boardCards) el.boardCards.innerHTML = "";

    state = createState();
    closeRaisePanel();
    render();
  }

  function destroy() {
    gen++;
    abortPending();

    if (state) {
      if (state.pending) {
        const pend = state.pending;
        state.pending = null;
        pend.resolve({ type: "abort" });
      }
      state.players.forEach((p) => clearTimeout(p.speechTimer));
    }

    if (el.seatsLayer) el.seatsLayer.innerHTML = "";
    if (el.playerSeat) el.playerSeat.innerHTML = "";
    if (el.boardCards) el.boardCards.innerHTML = "";
    if (el.potValue) el.potValue.textContent = "$0";
    if (el.raisePanel) el.raisePanel.classList.add("hidden");
    if (el.message) el.message.textContent = "点击「开始牌局」入座 · 盲注 $10 / $20";

    state = createState();
  }

  function reset() {
    destroy();
    init();
  }

  window.HoldemGame = { init, reset, destroy };
})();
