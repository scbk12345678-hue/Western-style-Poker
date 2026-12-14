/* =========================================================
   Texas Hold'em (No-Limit, 4-Handed / 6-Handed)
   纯前端德州扑克引擎 · 逐张飞牌动画 + 完整 7 选 5 牌型评估 + 边池分配 + 风格化 AI + 淘汰换人
   ========================================================= */
(function () {
  "use strict";

  const SUITS = [
    { symbol: "♠", color: "black" },
    { symbol: "♥", color: "red" },
    { symbol: "♦", color: "red" },
    { symbol: "♣", color: "black" },
  ];

  const RANKS = [
    { label: "2", value: 2 },
    { label: "3", value: 3 },
    { label: "4", value: 4 },
    { label: "5", value: 5 },
    { label: "6", value: 6 },
    { label: "7", value: 7 },
    { label: "8", value: 8 },
    { label: "9", value: 9 },
    { label: "10", value: 10 },
    { label: "J", value: 11 },
    { label: "Q", value: 12 },
    { label: "K", value: 13 },
    { label: "A", value: 14 },
  ];

  const HAND_CATEGORIES = [
    "高牌",
    "一对",
    "两对",
    "三条",
    "顺子",
    "同花",
    "葫芦",
    "四条",
    "同花顺",
    "皇家同花顺",
  ];

  const START_CHIPS = 2000;
  const STORAGE_KEY = "gf_holdem_v1";
  const SB = 10;
  const BB = 20;
  const ABORT = { name: "AbortError" };

  /* 8 名西部风格角色 + 3 名异世界来客（支持 4人桌抽3名 / 6人桌抽5名 / 淘汰轮换） */
  const AI_PROFILES = [
    {
      name: "独眼杰克",
      avatar: "🤠",
      tag: "LOOSE",
      tight: 0.36,
      aggr: 0.72,
      bluff: 0.28,
      lines: {
        fold: ["这手牌连马厩里的老鼠都嫌臭，我撤。", "算你走运，这把老子不陪你疯。", "牌太烂，留着子弹下一局再打。"],
        check: ["先看看荷官怎么发，不急。", "过牌，子弹先上膛。", "让你先表演，我盯着呢。"],
        call: ["这点筹码也想吓住独眼龙？跟了！", "有意思，我倒要看看你底牌是什么。", "跟注！别以为就你有胆子。"],
        raise: ["加注！胆小鬼现在就该滚下牌桌！", "把筹码推出来，这才叫西部扑克！", "味道对了，再往上加一码！"],
        allin: ["全下！要么带走金子，要么留下靴子！", "老子全压了，敢不敢接这一枪？"],
        win: ["哈哈哈！金子归我，威士忌记我账上！", "独眼龙看人从来没走眼过！"],
      },
    },
    {
      name: "神枪手艾琳",
      avatar: "🎯",
      tag: "TIGHT",
      tight: 0.66,
      aggr: 0.56,
      bluff: 0.12,
      lines: {
        fold: ["赔率不对，没必要浪费子弹。", "不值得冒险，这局我退出。", "等真正的好牌出现再扣扳机。"],
        check: ["过牌，观察一下局势。", "先按兵不动。", "过牌，看看下一张公共牌。"],
        call: ["在我的射程之内，跟注。", "数字合理，我跟进。", "有胜算，跟注。"],
        raise: ["瞄准好了——加注。", "这手牌值得我扣动扳机，加注。", "提高价码，筛选一下对手。"],
        allin: ["一击毙命，全下。", "所有筹码推上，接招吧。"],
        win: ["精准命中，谢谢款待。", "耐心永远是牌桌上最好的武器。"],
      },
    },
    {
      name: "醉汉比利",
      avatar: "🥃",
      tag: "CALLING",
      tight: 0.28,
      aggr: 0.32,
      bluff: 0.16,
      lines: {
        fold: ["嗝……这牌看得我头晕，算了不玩了。", "酒杯见底了，这手牌也到头了……"],
        check: ["嗝，过牌过牌，再来一口波本。", "我看看……嗯，过牌！"],
        call: ["嘿嘿，我就喜欢看翻牌，跟了！", "说不定下一张就是我的幸运星，跟！", "反正也不贵，陪你们玩玩，跟注！"],
        raise: ["嗝！今天手气发热，加一点！", "给酒保再来一轮，我也加个注！"],
        allin: ["管他呢！全部推进去，喝完再说！", "醉拳出击，老子全下了！"],
        win: ["嗝哈哈！喝醉了反而看得更清！", "这把赢的钱全买威士忌！"],
      },
    },
    {
      name: "魔术师老K",
      avatar: "🎭",
      tag: "TRICKY",
      tight: 0.52,
      aggr: 0.78,
      bluff: 0.34,
      lines: {
        fold: ["戏法还没准备好，这幕先跳过。", "聪明的魔术师懂得何时谢幕。"],
        check: ["猜猜我手里藏着哪张牌？过牌。", "迷雾重重，先过牌。"],
        call: ["你的表情出卖了你，我跟注。", "让我看看你的底牌藏着什么把戏。"],
        raise: ["注意看我的手指——加注！", "真真假假，你敢猜我是不是在偷鸡吗？", "加注，舞台现在归我掌控。"],
        allin: ["压轴大戏——全下！敢不敢揭开底牌？", "所有筹码押上，见证奇迹吧！"],
        win: ["谢谢掌声，魔术从不失手。", "你以为看穿了？其实正中圈套。"],
      },
    },
    {
      name: "淘金客汉克",
      avatar: "⛏️",
      tag: "ROCK",
      tight: 0.72,
      aggr: 0.42,
      bluff: 0.08,
      lines: {
        fold: ["全是沙子，淘不到金子，丢了。", "老汉克不干亏本买卖，弃牌。"],
        check: ["先蹲在矿坑边看看风向，过牌。", "不急，慢慢挖。"],
        call: ["有点金砂的影子，跟注看看。", "还算扎实，我跟。"],
        raise: ["挖到硬货了！加注！", "这可是纯金成色，加码！"],
        allin: ["狗头金到手！老汉克全压了！", "把整座矿山的家当都推上去！"],
        win: ["嘿嘿，装进麻袋带回家！", "稳扎稳打才能笑到最后。"],
      },
    },
    {
      name: "警长怀亚特",
      avatar: "⭐",
      tag: "BALANCED",
      tight: 0.56,
      aggr: 0.62,
      bluff: 0.2,
      lines: {
        fold: ["警徽告诉我这局该收手了。", "明智的撤退也是秩序的一部分。"],
        check: ["保持警惕，过牌。", "先听听各位怎么说。"],
        call: ["我奉陪到底，跟注。", "想从警长眼皮底下溜走？跟了。"],
        raise: ["这里我说了算，加注！", "规矩由我来定，提高赌注。"],
        allin: ["以法律之名——全下！", "决斗时刻到了，所有筹码推上！"],
        win: ["正义与筹码都站在我这边。", "镇上的秩序又恢复了。"],
      },
    },
    {
      name: "神父摩西",
      avatar: "⛪",
      tag: "PREACHER",
      tight: 0.64,
      aggr: 0.36,
      bluff: 0.09,
      lines: {
        fold: ["主说贪婪是罪，这手牌我放下。", "阿门，尘归尘，烂牌归弃牌堆。", "命运另有安排，这局我不争。"],
        check: ["静候天意，过牌。", "愿圣光指引下一张牌，过牌。", "保持谦卑，先看诸位施主出招。"],
        call: ["宽恕你的试探，我跟注。", "经书上说要有耐心，跟了。", "这点代价尚可承受，跟注。"],
        raise: ["天意站在我这边——加注！", "迷途的羔羊，该为你的鲁莽忏悔了，加注。", "钟声敲响，提高注码。"],
        allin: ["将一切交托于天命——全下！", "这是最后的审判，所有筹码奉上！"],
        win: ["感谢主的恩典，这些金币将用于修缮教堂。", "善恶终有报，阿门。"],
      },
    },
    {
      name: "红皇后凯特",
      avatar: "💃",
      tag: "MADAM",
      tight: 0.44,
      aggr: 0.74,
      bluff: 0.26,
      lines: {
        fold: ["哎呀，这牌可配不上我的红丝绒裙，丢了。", "本姑娘今天没兴致陪你磨蹭，弃牌。", "算便宜你们了，这局我歇会儿。"],
        check: ["女士优先，不过我先看看戏，过牌。", "别急嘛，好戏还在后头，过牌。", "让我摇摇扇子，看你们怎么演。"],
        call: ["想从我沙龙里赢钱？没那么容易，跟了！", "这点小钱姐姐还付得起，跟注。", "有胆识，陪你玩玩又何妨？"],
        raise: ["加注！不够阔气的男人可坐不住这张桌。", "把金币再堆高一点，这才够刺激嘛！", "猜猜姐姐手里是玫瑰还是毒刺？加注！"],
        allin: ["全下！要么赢走姐姐的心，要么把钱留下！", "玩就玩个大的，老娘全压了！"],
        win: ["多谢各位绅士慷慨解囊~", "在这间酒馆里，赢家永远是我。"],
      },
    },
    {
      name: "利维亚的杰洛特",
      avatar: "🐺",
      tag: "MONTE_CARLO",
      mcStyle: "WITCHER",
      spawnWeight: 0.33,
      tight: 0.55,
      aggr: 0.65,
      bluff: 0.15,
      lines: {
        fold: ["风在嚎……这手牌不值得拔剑，我撤。", "两害相权取其轻，这局我不跟。", "猎魔人守则第一条：别在必输的局里浪费克朗。"],
        check: ["先观察一下局势，过牌。", "冥想片刻，看看下一张牌。", "徽章在震动……先按兵不动。"],
        call: ["赔率勉强过得去，跟注。", "哼，让我看看你底牌里藏着什么怪物。", "这点筹码还吓不退白狼，跟了。"],
        raise: ["算清楚胜率了——加注。", "银剑斩怪物，筹码斩蠢货，加注。", "这可比昆特牌刺激多了，提高价码。"],
        allin: ["剑已出鞘，全下！", "命运的硬币已经抛起，接招吧！"],
        win: ["不错的牌局。顺便问一句，想来一局昆特牌吗？", "怪物已清理，酬金我收下了。"],
      },
    },
    {
      name: "新维加斯的邮差",
      avatar: "🎰",
      tag: "MONTE_CARLO",
      mcStyle: "COURIER",
      spawnWeight: 0.33,
      tight: 0.45,
      aggr: 0.78,
      bluff: 0.28,
      lines: {
        fold: ["辐射值超标了，这把先撤回避难所。", "连哔哔小子都提示胜率太低，弃牌。", "子弹得留给死亡爪，这局不跟。"],
        check: ["喝口核子可乐压压惊，过牌。", "我在等幸运10点属性生效，先过牌。", "莫哈韦的风沙太大，先看看再说。"],
        call: ["我在大篷车牌局里可没怕过谁，跟注！", "只要不是爆头一枪，这点筹码我接得起。", "赌一把废土的运气，跟了！"],
        raise: ["白金筹码的归属由我决定——加注！", "V.A.T.S. 瞄准弱点，95% 命中率，加注！", "把瓶盖全推出来，这才叫新维加斯！"],
        allin: ["真理终究掌握在扣动扳机的人手里——全下！", "要么统治胡佛大坝，要么躺回清泉镇，全压！"],
        win: ["幸运10点从不让人失望，瓶盖归我了！", "真相是……这局从一开始就是我赢。"],
      },
    },
    {
      name: "桐生一马",
      avatar: "🐉",
      tag: "MONTE_CARLO",
      mcStyle: "DRAGON",
      spawnWeight: 0.33,
      tight: 0.58,
      aggr: 0.72,
      bluff: 0.04,
      lines: {
        fold: ["没胜算的架，没必要硬撑，我退一步。", "真正的男人懂得何时收手，弃牌。", "这手牌不是我的风格，下一局再奉陪。"],
        check: ["先看清对手的出招，过牌。", "不动如山，静观其变。", "放马过来吧，我先过牌。"],
        call: ["想用这点阵仗吓退堂岛之龙？跟注！", "既然坐上了这张牌桌，就没有退缩的道理，跟了！", "接招吧，我奉陪到底。"],
        raise: ["堂堂正正一决胜负——加注！", "觉悟吧，我要认真出手了，加注！", "这可比神室町的地下赌场有意思多了，加码！"],
        allin: ["赌上背上的刺青——全下！", "全力以赴，接下这一击吧！"],
        win: ["承让了，是场痛快的对决。", "不管在神室町还是西部，规矩都是一样的。"],
      },
    },
  ];

  const el = {
    table: document.getElementById("holdem-table"),
    deck: document.getElementById("holdem-deck"),
    seatsLayer: document.getElementById("seats-layer"),
    boardCards: document.getElementById("board-cards"),
    potValue: document.getElementById("pot-value"),
    message: document.getElementById("holdem-message"),
    playerSeat: document.getElementById("player-seat"),
    hudHand: document.getElementById("hud-hand"),
    hudPot: document.getElementById("hud-pot"),
    hudCall: document.getElementById("hud-call"),
    hudHint: document.getElementById("hd-hint"),
    foldBtn: document.getElementById("hd-fold"),
    callBtn: document.getElementById("hd-call"),
    raiseBtn: document.getElementById("hd-raise"),
    allinBtn: document.getElementById("hd-allin"),
    seatsBtn: document.getElementById("hd-seats"),
    nextBtn: document.getElementById("hd-next"),
    raisePanel: document.getElementById("raise-panel"),
    raiseValue: document.getElementById("raise-value"),
    raiseSlider: document.getElementById("raise-slider"),
    raiseQuick: document.getElementById("raise-quick"),
    raiseCancel: document.getElementById("raise-cancel"),
    raiseConfirm: document.getElementById("raise-confirm"),
  };

  function sound() {
    return window.CasinoSound;
  }

  function formatMoney(n) {
    return "$" + Math.max(0, Math.round(n)).toLocaleString("en-US");
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function weightedPickProfile(pool) {
    if (!pool || pool.length === 0) return null;
    const totalWeight = pool.reduce((sum, p) => sum + Math.max(0, p.spawnWeight ?? 1.0), 0);
    if (totalWeight <= 0) return null;
    let roll = Math.random() * totalWeight;
    for (const p of pool) {
      roll -= Math.max(0, p.spawnWeight ?? 1.0);
      if (roll < 0) return p;
    }
    return pool[pool.length - 1];
  }

  function createDeck() {
    const deck = [];
    for (const s of SUITS) {
      for (const r of RANKS) {
        deck.push({ suit: s.symbol, color: s.color, label: r.label, value: r.value });
      }
    }
    return shuffle(deck);
  }

  function buildPlayers(seatCount = 4) {
    const aiCount = Math.max(1, seatCount - 1);
    const remaining = [...AI_PROFILES];
    const chosen = [];
    while (chosen.length < aiCount && remaining.length > 0) {
      const picked = weightedPickProfile(remaining);
      if (!picked) break;
      chosen.push(picked);
      remaining.splice(remaining.indexOf(picked), 1);
    }
    const players = [
      {
        id: 0,
        name: "亚瑟 · 摩根 (你)",
        avatar: "🤠",
        isHuman: true,
        chips: START_CHIPS,
        cards: [],
        bet: 0,
        totalBet: 0,
        folded: false,
        allIn: false,
        acted: false,
        actionText: "",
        handName: "",
        winner: false,
        bubble: "",
        bubbleTimer: null,
      },
    ];
    chosen.forEach((p, idx) => {
      players.push({
        id: idx + 1,
        name: p.name,
        avatar: p.avatar,
        isHuman: false,
        profile: p,
        chips: START_CHIPS,
        cards: [],
        bet: 0,
        totalBet: 0,
        folded: false,
        allIn: false,
        acted: false,
        actionText: "",
        handName: "",
        winner: false,
        bubble: "",
        bubbleTimer: null,
      });
    });
    return players;
  }

  function isMobilePortrait() {
    return window.innerWidth <= 768 && window.innerHeight > window.innerWidth;
  }

  /* =========================================================
     完整 5 张 & 7 选 5 德州扑克牌型评估器
     ========================================================= */
  function evaluate5(cards) {
    const values = [0, 0, 0, 0, 0];
    const counts = new Uint8Array(15);
    let isFlush = true;
    const suit = cards[0].suit;

    for (let i = 0; i < 5; i++) {
      const card = cards[i];
      values[i] = card.value;
      counts[card.value]++;
      if (card.suit !== suit) isFlush = false;
    }

    for (let i = 1; i < 5; i++) {
      const value = values[i];
      let j = i - 1;
      while (j >= 0 && values[j] < value) {
        values[j + 1] = values[j];
        j--;
      }
      values[j + 1] = value;
    }

    const groups = [];
    for (let value = 14; value >= 2; value--) {
      if (counts[value] > 0) groups.push([value, counts[value]]);
    }
    groups.sort((a, b) => b[1] - a[1] || b[0] - a[0]);

    let isStraight = false;
    let straightHigh = 0;
    if (groups.length === 5) {
      if (values[0] - values[4] === 4) {
        isStraight = true;
        straightHigh = values[0];
      } else if (
        values[0] === 14 &&
        values[1] === 5 &&
        values[2] === 4 &&
        values[3] === 3 &&
        values[4] === 2
      ) {
        isStraight = true;
        straightHigh = 5;
      }
    }

    let category = 0;
    let score = 0;
    if (isStraight && isFlush) {
      category = straightHigh === 14 ? 9 : 8;
      score = category * 1e10 + straightHigh * 50625;
    } else if (groups[0][1] === 4) {
      category = 7;
      score = category * 1e10 + groups[0][0] * 50625 + groups[1][0] * 3375;
    } else if (groups[0][1] === 3 && groups[1][1] === 2) {
      category = 6;
      score = category * 1e10 + groups[0][0] * 50625 + groups[1][0] * 3375;
    } else if (isFlush) {
      category = 5;
      score = category * 1e10 + values[0] * 50625 + values[1] * 3375 +
        values[2] * 225 + values[3] * 15 + values[4];
    } else if (isStraight) {
      category = 4;
      score = category * 1e10 + straightHigh * 50625;
    } else if (groups[0][1] === 3) {
      category = 3;
      score = category * 1e10 + groups[0][0] * 50625 + groups[1][0] * 3375 +
        groups[2][0] * 225;
    } else if (groups[0][1] === 2 && groups[1][1] === 2) {
      category = 2;
      score = category * 1e10 + groups[0][0] * 50625 + groups[1][0] * 3375 +
        groups[2][0] * 225;
    } else if (groups[0][1] === 2) {
      category = 1;
      score = category * 1e10 + groups[0][0] * 50625 + groups[1][0] * 3375 +
        groups[2][0] * 225 + groups[3][0] * 15;
    } else {
      category = 0;
      score = values[0] * 50625 + values[1] * 3375 +
        values[2] * 225 + values[3] * 15 + values[4];
    }

    return {
      category,
      name: HAND_CATEGORIES[category],
      score,
    };
  }

  function evaluateBest(cards) {
    if (cards.length < 5) return null;
    if (cards.length === 5) return evaluate5(cards);
    let best = null;
    const combo = [0, 0, 0, 0, 0];
    const n = cards.length;
    for (let a = 0; a < n - 4; a++) {
      for (let b = a + 1; b < n - 3; b++) {
        for (let c = b + 1; c < n - 2; c++) {
          for (let d = c + 1; d < n - 1; d++) {
            for (let e = d + 1; e < n; e++) {
              combo[0] = cards[a];
              combo[1] = cards[b];
              combo[2] = cards[c];
              combo[3] = cards[d];
              combo[4] = cards[e];
              const ev = evaluate5(combo);
              if (!best || ev.score > best.score) best = ev;
            }
          }
        }
      }
    }
    return best;
  }

  /* 轻量级蒙特卡洛摊牌胜率：已知底牌与公共牌不参与随机发牌 */
  function monteCarloEquity(cards, board, oppCount, iterations = 650) {
    const deck = [];
    for (const s of SUITS) {
      for (const r of RANKS) {
        deck.push({ suit: s.symbol, color: s.color, label: r.label, value: r.value });
      }
    }

    const used = new Set();
    for (const c of [...cards, ...board]) used.add(`${c.suit}${c.label}`);
    const remaining = deck.filter((c) => !used.has(`${c.suit}${c.label}`));
    const boardNeeded = Math.max(0, 5 - board.length);
    const opponents = Math.max(1, Math.floor(oppCount) || 1);
    const runs = Math.max(1, Math.floor(iterations) || 650);
    let score = 0;

    const fixedHero = boardNeeded === 0 ? evaluateBest([...cards, ...board]) : null;

    for (let i = 0; i < runs; i++) {
      const runout = shuffle(remaining.slice());
      const fullBoard = boardNeeded > 0 ? [...board, ...runout.slice(0, boardNeeded)] : board;
      const hero = fixedHero || evaluateBest([...cards, ...fullBoard]);
      let lost = false;
      let tied = false;
      let cursor = boardNeeded;

      for (let opp = 0; opp < opponents; opp++) {
        const oppCards = runout.slice(cursor, cursor + 2);
        cursor += 2;
        const oppBest = evaluateBest([...oppCards, ...fullBoard]);
        if (oppBest.score > hero.score) {
          lost = true;
          break;
        }
        if (oppBest.score === hero.score) tied = true;
      }

      if (!lost) score += tied ? 0.5 : 1;
    }
    return score / runs;
  }

  /* =========================================================
     进阶牌力引擎（纯逻辑 · 不触碰 DOM / 动画 / 音效）
       analyzeBoard     公共牌湿润度分析
       evaluateDraws    听牌潜力评估（同花听牌 / 两头顺 / 卡顺）
       madeHandScore    翻牌后成牌强度（顶对 / 中对 / 两对 / 三条 精确分级）
       postflopStrength 成牌 + 听牌隐含牌力
       preflopClass     起手牌分级（premium = QQ+ / AK）
     ========================================================= */

  const STRAIGHT_HIGHS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const FALLBACK_PROFILE = { name: "临时牌手", tight: 0.5, aggr: 0.55, bluff: 0.18, lines: {} };

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function clampNum(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function rankSetOf(cards) {
    const set = new Set();
    for (const c of cards) {
      set.add(c.value);
      if (c.value === 14) set.add(1); // A 可作 1 组成轮子顺
    }
    return set;
  }

  function completesStraight(set) {
    for (const hi of STRAIGHT_HIGHS) {
      let ok = true;
      for (let v = hi - 4; v <= hi; v++) {
        if (!set.has(v)) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  /* ---------- 1. 公共牌湿润度分析 ---------- */
  function analyzeBoard(board) {
    const res = {
      wetness: 0.32,
      suitMax: 0,
      monotone: false,
      flushPossible: false,
      paired: false,
      straightDensity: 0,
    };
    if (!board || board.length < 3) return res;

    // 花色集中度：2 张同花 = 半湿润，3 张同花 = 极湿润
    const suitCount = {};
    for (const c of board) suitCount[c.suit] = (suitCount[c.suit] || 0) + 1;
    const suitMax = Math.max(...Object.values(suitCount));
    res.suitMax = suitMax;
    res.monotone = suitMax >= 3;
    res.flushPossible = suitMax >= 3;

    let suitScore = 0;
    if (suitMax >= 4) suitScore = 0.72;
    else if (suitMax === 3) suitScore = 0.55;
    else if (suitMax === 2) suitScore = 0.3;

    // 顺子连接度：任意两张点数跨度 ≤ 2 视为相连
    const vals = [...new Set(board.map((c) => c.value))].sort((a, b) => a - b);
    res.paired = vals.length < board.length;

    let closePairs = 0;
    let totalPairs = 0;
    for (let i = 0; i < vals.length; i++) {
      for (let j = i + 1; j < vals.length; j++) {
        totalPairs++;
        if (Math.abs(vals[i] - vals[j]) <= 2) closePairs++;
      }
    }
    const density = totalPairs > 0 ? closePairs / totalPairs : 0;
    res.straightDensity = density;

    // 窗口法：统计落在 4 点跨度内的最大牌数
    let windowMax = 0;
    for (const v of vals) {
      const inWindow = vals.filter((x) => x >= v && x <= v + 4).length;
      if (inWindow > windowMax) windowMax = inWindow;
    }

    let straightScore = 0.04;
    if (windowMax >= 4) straightScore = 0.45;
    else if (windowMax === 3) straightScore = 0.3;
    else if (windowMax === 2) straightScore = 0.13;

    const densityScore = density >= 0.85 ? 0.45 : density >= 0.6 ? 0.32 : density >= 0.34 ? 0.16 : 0.04;
    straightScore = Math.max(straightScore, densityScore);

    let wetness = suitScore + straightScore;
    if (res.paired) wetness *= 0.86; // 对子面削弱听牌价值
    res.wetness = clamp01(wetness);
    return res;
  }

  function analyzeBoardDanger(board, texture = analyzeBoard(board)) {
    if (!board || board.length < 3) {
      return { texture, fourToStraight: false, scaryBoard: false, deadlyBoard: false };
    }
    const boardVals = [...rankSetOf(board)].sort((a, b) => a - b);
    let fourToStraight = false;
    for (let i = 0; i + 3 < boardVals.length; i++) {
      if (boardVals[i + 3] - boardVals[i] <= 4) {
        fourToStraight = true;
        break;
      }
    }
    const scaryBoard = texture.monotone || fourToStraight;
    const deadlyBoard = texture.suitMax >= 4 || fourToStraight;
    return { texture, fourToStraight, scaryBoard, deadlyBoard };
  }

  function boardFlushSuits(board) {
    if (!board || board.length < 3) return [];
    const counts = {};
    for (const c of board) counts[c.suit] = (counts[c.suit] || 0) + 1;
    return Object.keys(counts).filter((suit) => counts[suit] >= 3);
  }

  /* 坚果同花阻断牌：牌面至少三张同花，手持该花色 A/K，且尚未组成同花 */
  function hasNutBlocker(cards, board, texture) {
    if (!cards || cards.length < 2 || !board || board.length < 3) return false;
    if (!(texture ? texture.flushPossible : analyzeBoard(board).flushPossible)) return false;

    // 单次遍历同时统计「仅牌面」与「牌面 + 底牌」的花色分布，避免重复扫 board
    const boardCounts = {};
    const allCounts = {};
    for (const c of board) {
      boardCounts[c.suit] = (boardCounts[c.suit] || 0) + 1;
      allCounts[c.suit] = (allCounts[c.suit] || 0) + 1;
    }
    const flushSuits = Object.keys(boardCounts).filter((suit) => boardCounts[suit] >= 3);
    if (!flushSuits.length) return false;
    for (const c of cards) allCounts[c.suit] = (allCounts[c.suit] || 0) + 1;
    if (Object.values(allCounts).some((count) => count >= 5)) return false;
    return cards.some((c) => flushSuits.includes(c.suit) && (c.value === 14 || c.value === 13));
  }

  /* ---------- 2. 听牌潜力评估（仅翻牌圈 / 转牌圈） ---------- */
  function evaluateDraws(cards, board, preEvaluated) {
    const out = {
      flushDraw: false,
      backdoorFlush: false,
      oesd: false,
      gutshot: false,
      straightOuts: 0,
      bonus: 0,
    };
    if (!board || board.length < 3 || board.length >= 5 || !cards || cards.length < 2) return out;

    const all = [...cards, ...board];
    const made = preEvaluated !== undefined ? preEvaluated : evaluateBest(all);
    const madeStraight = !!made && (made.category === 4 || made.category === 8 || made.category === 9);
    const madeFlush = !!made && (made.category >= 5);

    // --- 同花听牌 ---
    const suitCount = {};
    for (const c of all) suitCount[c.suit] = (suitCount[c.suit] || 0) + 1;
    let bestSuit = null;
    let bestCount = 0;
    for (const s of Object.keys(suitCount)) {
      if (suitCount[s] > bestCount) {
        bestCount = suitCount[s];
        bestSuit = s;
      }
    }
    const holeHasBestSuit = bestSuit !== null && cards.some((c) => c.suit === bestSuit);
    if (!madeFlush && bestCount === 4 && holeHasBestSuit) out.flushDraw = true;
    else if (!madeFlush && bestCount === 3 && holeHasBestSuit && board.length === 3) out.backdoorFlush = true;

    // --- 顺子听牌（统计有效补牌：缺失点数 × 4 张） ---
    if (!madeStraight) {
      const present = rankSetOf(all);
      let rankOuts = 0;
      for (let r = 2; r <= 14; r++) {
        if (present.has(r)) continue;
        const test = new Set(present);
        test.add(r);
        if (r === 14) test.add(1);
        if (completesStraight(test)) rankOuts++;
      }
      out.straightOuts = rankOuts * 4;
      if (rankOuts >= 2) out.oesd = true; // 两头顺 / 双卡顺 ≈ 8 张补牌
      else if (rankOuts === 1) out.gutshot = true; // 卡顺 ≈ 4 张补牌
    }

    let bonus = 0;
    if (out.flushDraw) bonus = 0.22; // 四张同花听牌 +0.22 隐含牌力
    if (out.oesd) bonus = 1 - (1 - bonus) * (1 - 0.18); // 两头顺 +0.18
    else if (out.gutshot) bonus = 1 - (1 - bonus) * (1 - 0.08);
    if (out.backdoorFlush) bonus = Math.max(bonus, 0.045);
    if (board.length === 4) bonus *= 0.82; // 转牌圈只剩一张，打折

    out.bonus = bonus;
    return out;
  }

  /* ---------- 3. 翻牌后成牌强度（替代 0.22 + cat * 0.12） ---------- */
  function madeHandScore(cards, board, preEvaluated) {
    if (!board || board.length < 3 || !cards || cards.length < 2) return 0.4;

    const all = [...cards, ...board];
    const ev = preEvaluated !== undefined ? preEvaluated : evaluateBest(all);
    const cat = ev ? ev.category : 0;

    const boardRanks = [...new Set(board.map((c) => c.value))].sort((a, b) => b - a);
    const boardTop = boardRanks[0] || 0;
    const boardSecond = boardRanks[1] || 0;
    const boardThird = boardRanks[2] || 0;

    const holeRanks = cards.map((c) => c.value).sort((a, b) => b - a);
    const pocket = holeRanks[0] === holeRanks[1];
    const kickerNorm = (v) => clamp01((v - 2) / 12);
    const holeUses = (v) => cards.some((c) => c.value === v);

    const freq = new Map();
    for (const c of all) freq.set(c.value, (freq.get(c.value) || 0) + 1);
    const groups = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const pairRank = groups[0] && groups[0][1] >= 2 ? groups[0][0] : 0;

    if (cat >= 9) return 0.99;
    if (cat === 8) return 0.985;
    if (cat === 7) return 0.97;

    if (cat === 6) {
      // 葫芦：底牌参与的葫芦更硬
      const setRank = groups[0][0];
      return holeUses(setRank) || pocket ? 0.955 : 0.935;
    }

    if (cat === 5) {
      const suitCount = {};
      for (const c of all) suitCount[c.suit] = (suitCount[c.suit] || 0) + 1;
      let flushSuit = null;
      for (const s of Object.keys(suitCount)) {
        if (suitCount[s] >= 5) flushSuit = s;
      }
      const holeFlushCards = cards.filter((c) => c.suit === flushSuit).length;
      const boardFlushCards = board.filter((c) => c.suit === flushSuit).length;
      if (holeFlushCards >= 2) return 0.955;
      if (holeFlushCards === 1 && boardFlushCards === 4) return 0.915;
      if (holeFlushCards >= 1) return 0.935;
      return 0.9;
    }

    if (cat === 4) {
      // 顺子：越靠近坚果顺越强
      const set = rankSetOf(all);
      let hi = 5;
      for (const h of STRAIGHT_HIGHS) {
        let ok = true;
        for (let v = h - 4; v <= h; v++) {
          if (!set.has(v)) {
            ok = false;
            break;
          }
        }
        if (ok) hi = h;
      }
      return Math.min(0.935, 0.885 + (hi - 5) * 0.005);
    }

    if (cat === 3) {
      const tripRank = groups[0][0];
      if (pocket && holeRanks[0] === tripRank) return 0.925; // 暗三条
      if (holeUses(tripRank)) return 0.895; // 明三条
      return 0.87; // 公共牌三条
    }

    if (cat === 2) {
      const r1 = groups[0][0];
      const r2 = groups[1][0];
      const uses1 = holeUses(r1);
      const uses2 = holeUses(r2);
      if (!uses1 && !uses2) {
        return clampNum(0.32 + kickerNorm(holeRanks[0]) * 0.1, 0.32, 0.42);
      }
      let s = 0.76;
      if (uses1 && uses2) s = 0.795;
      else if (uses1 || uses2) s = 0.775;
      if (r1 === boardTop && r2 === boardSecond) s += 0.04; // 顶两对
      else if (r1 === boardTop) s += 0.02;
      if (board.filter((c) => c.value === r2).length >= 2) s -= 0.015; // 牌面已成对
      return clampNum(s, 0.76, 0.845);
    }

    if (cat === 1) {
      if (pocket) {
        if (pairRank > boardTop) return clampNum(0.7 + (pairRank - boardTop) * 0.012, 0.7, 0.86); // 超对
        return 0.44 + kickerNorm(pairRank) * 0.06; // 低对（被牌面盖帽）
      }
      if (!holeUses(pairRank)) {
        const overcards = holeRanks.filter((v) => v > boardTop).length;
        let s = 0.14 + overcards * 0.08 + kickerNorm(holeRanks[0]) * 0.06;
        if (holeRanks[0] === 14 && holeRanks[1] === 13) s += 0.03;
        return clampNum(s, 0.12, 0.35);
      }
      const other = cards.find((c) => c.value !== pairRank);
      const kick = kickerNorm(other ? other.value : holeRanks[0]);
      if (pairRank === boardTop) return 0.6 + kick * 0.12; // 顶对 0.60 ~ 0.72
      if (pairRank === boardSecond) return 0.455 + kick * 0.055; // 中对 0.455 ~ 0.51
      if (pairRank === boardThird) return 0.385 + kick * 0.05; // 底对
      return 0.36 + kick * 0.04;
    }

    // 高牌
    const overcards = holeRanks.filter((v) => v > boardTop).length;
    let s = 0.1 + overcards * 0.085;
    if (holeRanks[0] === 14 && holeRanks[1] === 13) s += 0.03; // AK 空气
    return clamp01(s);
  }

  /* ---------- 成牌 + 听牌隐含牌力（可传入已算好的 made / draws / texture 复用） ---------- */
  function postflopStrength(cards, board, pre = {}) {
    const made = pre.made !== undefined ? pre.made : madeHandScore(cards, board);
    const draws = pre.draws !== undefined ? pre.draws : evaluateDraws(cards, board);
    const texture = pre.texture !== undefined ? pre.texture : analyzeBoard(board);
    let s = made;
    if (draws.bonus > 0) s = made + draws.bonus * (1 - made * 0.55);
    if (made >= 0.42 && made < 0.78 && texture.wetness > 0.6) s -= 0.035; // 湿润面中等牌脆弱
    if (texture.paired && made >= 0.36 && made < 0.62) s -= 0.02;
    return clamp01(Math.max(0.05, s));
  }

  /* ---------- 4. 起手牌分级 ---------- */
  function preflopClass(cards) {
    if (!cards || cards.length < 2) return { tier: "weak", strength: 0.3, label: "边缘" };
    const [c1, c2] = cards;
    const hi = Math.max(c1.value, c2.value);
    const lo = Math.min(c1.value, c2.value);
    const pair = hi === lo;
    const suited = c1.suit === c2.suit;
    const gap = hi - lo;

    // 起手牌强度 (0 ~ 1)：与下面的分级共用同一份解构结果
    let strength;
    if (pair) {
      strength = Math.min(0.99, 0.52 + (hi - 2) * 0.038);
    } else {
      let s = (hi + lo) / 28;
      if (hi === 14) s += 0.14;
      else if (hi === 13) s += 0.08;
      else if (hi === 12) s += 0.05;
      if (suited) s += 0.06;
      if (gap === 1) s += 0.05;
      else if (gap === 2) s += 0.025;
      else if (gap >= 5) s -= 0.06;
      strength = Math.max(0.08, Math.min(0.92, s));
    }

    let tier = "weak";
    if (pair) {
      if (hi >= 12) tier = "premium"; // QQ+
      else if (hi >= 10) tier = "strong"; // JJ / TT
      else if (hi >= 7) tier = "medium"; // 99 - 77
    } else if (hi === 14 && lo === 13) {
      tier = "premium"; // AK
    } else if ((hi === 14 && lo >= 11) || (hi === 13 && lo === 12)) {
      tier = "strong"; // AQ / AJ / KQ
    } else if (
      (suited && hi >= 13 && lo >= 10) ||
      (hi === 14 && lo >= 10) ||
      (hi === 13 && lo >= 11)
    ) {
      tier = "medium";
    } else if (suited && gap <= 2 && hi >= 8) {
      tier = "medium";
    }
    const labels = { premium: "顶级", strong: "强牌", medium: "中等", weak: "边缘" };
    return { tier, strength, label: labels[tier] };
  }

  /* =========================================================
     对手行为记忆（跨局统计，按座位 + 身份保存）
     ========================================================= */
  function emptyRead() {
    return {
      hands: 0,
      lastHandNo: -1,
      preflopActions: 0,
      preflopRaises: 0,
      postflopActions: 0,
      postflopBets: 0,
      bigBets: 0,
      facedBet: 0,
      foldedToBet: 0,
      showdowns: 0,
      showdownSum: 0,
    };
  }

  function resetSeatReads(seatId) {
    if (!state) return;
    if (state.reads) delete state.reads[seatId];
    if (state.readOwners) delete state.readOwners[seatId];
  }

  function readFor(seatId) {
    if (!state) return emptyRead();
    if (!state.reads) state.reads = {};
    if (!state.readOwners) state.readOwners = {};
    const p = state.players ? state.players.find((pl) => pl.id === seatId) : null;
    const owner = p ? p.name : "";
    // 换人补位 / 换桌重建 → 该座位统计自动重置
    if (!state.reads[seatId] || state.readOwners[seatId] !== owner) {
      state.reads[seatId] = emptyRead();
      state.readOwners[seatId] = owner;
    }
    return state.reads[seatId];
  }

  function opponentRead(seatId) {
    if (seatId === null || seatId === undefined || seatId < 0) {
      return { caution: 0.35, foldRate: 0.4, bigBetRate: 0.3, showdown: 0.55, hands: 0, aggressionFreq: 0.25, bluffCatcherBoost: 0 };
    }
    const r = readFor(seatId);
    const hands = r.hands || 0;
    const bigBetRate = r.postflopActions > 0 ? r.bigBets / r.postflopActions : 0.3;
    const foldRate = r.facedBet > 0 ? r.foldedToBet / r.facedBet : 0.4;
    const showdown = r.showdowns > 0 ? r.showdownSum / r.showdowns : 0.55;
    // 翻牌后开火率：主动下注/加注占其翻牌后全部动作的比例
    const aggressionFreq = r.postflopActions > 0 ? r.postflopBets / r.postflopActions : 0.25;

    let caution = 0.35;
    let bluffCatcherBoost = 0;
    if (hands >= 8) {
      if (r.postflopActions >= 5 && bigBetRate < 0.18) caution += 0.22; // 极少下大注
      if (r.showdowns >= 2 && showdown >= 0.62) caution += 0.2; // 摊牌几乎全是强牌
      if (r.postflopActions >= 5 && r.showdowns >= 2 && bigBetRate > 0.45 && showdown < 0.5) caution -= 0.22; // 爱诈唬的疯子，放宽
      if (r.postflopActions >= 5 && aggressionFreq > 0.38) {
        // 高频开火 → 大概率在偷鸡，大幅下调谨慎度并给出抓鸡加成
        caution -= 0.28;
        bluffCatcherBoost = clamp01((aggressionFreq - 0.35) * 0.7);
      }
    }
    return { caution: clamp01(caution), foldRate, bigBetRate, showdown, hands, aggressionFreq, bluffCatcherBoost };
  }

  /* 当前街下注动作跟踪（加注次数、跟注人数、谁在最后加注） */
  function syncStreetState() {
    if (!state) return;
    const tag = `${state.handNo}|${state.phase}|${state.board ? state.board.length : 0}`;
    if (state.streetTag !== tag) {
      state.streetTag = tag;
      state.raiseCountThisStreet = 0;
      state.callCountThisStreet = 0;
      state.lastAggressorId = -1;
      for (const p of state.players) {
        p.checkedThisStreet = false;
        p.trapChecked = false;
      }
    }
  }

  function recordAction(player, action, before) {
    if (!state || !player || !before) return;
    const r = readFor(player.id);
    if (r.lastHandNo !== state.handNo) {
      r.hands += 1;
      r.lastHandNo = state.handNo;
    }
    const added = Math.max(0, player.bet - before.bet);
    const raised = player.bet > before.currentBet;

    if (raised) {
      state.raiseCountThisStreet = (state.raiseCountThisStreet || 0) + 1;
      state.lastAggressorId = player.id;
    }

    if (before.phase === "preflop") {
      r.preflopActions += 1;
      if (raised) {
        r.preflopRaises += 1;
        state.preflopAggressorId = player.id;
      }
      if (action === "call") state.callCountThisStreet = (state.callCountThisStreet || 0) + 1; // 跛入者计数
      return;
    }

    if (action === "check") {
      player.checkedThisStreet = true;
    }
    if (before.toCall > 0) {
      r.facedBet += 1;
      if (action === "fold") r.foldedToBet += 1;
    }
    r.postflopActions += 1;
    if (raised) r.postflopBets += 1; // 翻牌后主动下注 / 加注计数（用于识别高频开火）
    if (raised && before.pot > 0 && added >= before.pot * 0.5) r.bigBets += 1; // 大注频率
  }

  function recordShowdown(ids) {
    if (!state || !state.board) return;
    for (const id of ids) {
      const p = state.players.find((pl) => pl.id === id);
      if (!p || !p.cards || p.cards.length < 2) continue;
      const ev = evaluateBest([...p.cards, ...state.board]);
      if (!ev) continue;
      const r = readFor(id);
      r.showdowns += 1;
      r.showdownSum += madeHandScore(p.cards, state.board);
    }
  }

  /* =========================================================
     AI 决策：位置、尺度、极化、对手画像
     ========================================================= */
  function positionOrder() {
    const order = [];
    if (!state) return order;
    const n = state.players.length;
    const start = nextSeat(state.dealerIndex, (p) => canAct(p));
    if (start < 0) return order;
    for (let k = 0; k < n; k++) {
      const idx = (start + k) % n;
      if (canAct(state.players[idx])) order.push(idx);
    }
    return order;
  }

  /* 翻牌前行动顺序：大盲后一位（UTG）在最前，与 positionOrder 的翻后顺序不同 */
  function preflopOrder() {
    const order = [];
    if (!state) return order;
    const n = state.players.length;
    const sb = nextSeat(state.dealerIndex, () => true);
    const bb = nextSeat(sb, () => true);
    const first = nextSeat(bb, (p) => canAct(p));
    if (first < 0) return order;
    for (let k = 0; k < n; k++) {
      const idx = (first + k) % n;
      if (canAct(state.players[idx])) order.push(idx);
    }
    return order;
  }

  function isInPosition(ai) {
    const order = positionOrder();
    if (!order.length) return false;
    const idx = state.players.findIndex((p) => p.id === ai.id);
    return idx >= 0 && order[order.length - 1] === idx;
  }

  function raiseCap(ai) {
    const minTotal = state.currentBet + state.minRaise;
    const maxTotal = ai.bet + ai.chips;
    if (maxTotal <= minTotal) return { minTotal, maxTotal, ok: false };
    return { minTotal, maxTotal, ok: true };
  }

  function clampRaiseTarget(ai, target) {
    const { minTotal, maxTotal } = raiseCap(ai);
    let t = Math.round(target / 10) * 10;
    if (t < minTotal) t = minTotal;
    if (t > maxTotal) t = maxTotal;
    return t;
  }

  /* 下注尺度只由牌面湿润度决定，与手牌强弱完全脱钩 */
  function boardBetFraction(wetness) {
    return wetness >= 0.4 ? 0.75 : 0.33;
  }

  function betAction(ai, amount, made, canCheck) {
    const maxTotal = ai.bet + ai.chips;
    let target = ai.bet + Math.max(BB, Math.round(amount / 10) * 10);
    // 不把小牌推成全下：满推只留给顶级成牌
    if (target >= maxTotal * 0.92) {
      if (made >= 0.855) return { action: "allin" };
      target = Math.round((maxTotal * 0.55) / 10) * 10;
    }
    const minTotal = state.currentBet + state.minRaise;
    if (target < minTotal) target = minTotal;
    if (target >= maxTotal) {
      if (made >= 0.855) return { action: "allin" };
      return { action: canCheck ? "check" : "call" };
    }
    return { action: "raise", raiseTo: Math.round(target / 10) * 10 };
  }

  function raiseFacingBet(ai, wetness, toCall, made) {
    const frac = wetness >= 0.5 ? 0.75 : 0.6;
    const potRaise = Math.round(((state.pot + toCall) * frac) / 10) * 10;
    const { maxTotal } = raiseCap(ai);
    const target = clampRaiseTarget(ai, state.currentBet + Math.max(state.minRaise, potRaise));
    if (target >= maxTotal * 0.9) {
      return made >= 0.9 ? maxTotal : 0; // 只有接近坚果才推满
    }
    return target;
  }

  /* =========================================================
     翻牌后共用判定（decideMonteCarlo 与 decidePostflop 共享）
     同一次决策内只算一次牌型 / 听牌 / 牌面特征
     ========================================================= */

  /** 一次算清成牌、听牌、牌面与位置相关布尔量，供各分支复用 */
  function postflopFeatures(ai, ctx, texture) {
    const board = state.board;
    const madeEval = evaluateBest([...ai.cards, ...board]);
    const made = madeHandScore(ai.cards, board, madeEval);
    const draws = evaluateDraws(ai.cards, board, madeEval);
    const wet = texture.wetness;
    return {
      madeCat: (madeEval || { category: 0 }).category,
      made,
      draws,
      wet,
      frac: boardBetFraction(wet),
      nutted: made >= 0.855,
      strongMade: made >= 0.6 && made < 0.855,
      marginal: made >= 0.42 && made < 0.6,
      strongDraw: draws.bonus >= 0.16,
      air: made < 0.32 && draws.bonus < 0.1,
      multiway: ctx.activeCount >= 3,
      deepSinglePair: ctx.spr >= 7 && made >= 0.36 && made < 0.75 && draws.bonus < 0.16,
      dryFlopCBet: state.phase === "flop" && ctx.activeCount === 2 && state.preflopAggressorId === ai.id && wet < 0.4,
      secondBarrel:
        state.phase === "turn" && ctx.activeCount === 2 && state.preflopAggressorId === ai.id &&
        state.prevStreetAggressorId === ai.id && board.length === 4 && board[3].value >= 13,
      nutBlocker: hasNutBlocker(ai.cards, board, texture),
      flushSuits: boardFlushSuits(board),
      trapEligible: made >= 0.86 || (draws.flushDraw && (draws.oesd || draws.gutshot)),
    };
  }

  /** 后位对手全部过牌 → 偷鸡加成 */
  function checkThroughBluffBoost(ai, ctx) {
    if (!ctx.inPosition) return 0;
    const checkedOpps = state.players.filter((p) => p.id !== ai.id && !p.folded && p.checkedThisStreet);
    if (!checkedOpps.length) return 0;
    const rates = checkedOpps.map((p) => opponentRead(p.id).foldRate);
    return clamp01((rates.reduce((a, b) => a + b, 0) / rates.length - 0.42) * 0.55);
  }

  /** 不利位置用顶级成牌 / 强组合听牌设伏过牌（致命牌面不设伏），命中返回 true */
  function maybeTrapCheck(ai, ctx, trapEligible, deadlyBoard, prob) {
    if (deadlyBoard || ctx.inPosition || !trapEligible || Math.random() >= prob) return false;
    ai.trapChecked = true;
    return true;
  }

  /** 致命牌面（4 张同花 / 4 张顺子窗口）守卫：对子 / 两对 / 三条不反加。
   *  传入 effectiveEq 时按蒙特卡洛分支（全下仅在极便宜时接），否则全下留给后续赔率块决定。
   *  clearOnHighCard：高牌(0)是否也清掉 trapChecked —— 后街分支清、蒙特卡洛分支不清，与原逻辑一致。 */
  function deadlyBoardGuard(ai, ctx, { deadlyBoard, madeCat, strongDraw, isBigBet, effectiveEq, clearOnHighCard }) {
    const minCat = clearOnHighCard ? 0 : 1;
    if (!deadlyBoard || madeCat > 3 || madeCat < minCat) return null;
    ai.trapChecked = false;
    if (madeCat < 1) return null;
    if (effectiveEq !== undefined && ctx.toCall >= ai.chips) {
      const cheapAllIn = ctx.potOdds <= 0.18 && effectiveEq >= ctx.potOdds + 0.02;
      return cheapAllIn ? null : { action: "fold" };
    }
    if (ctx.toCall < ai.chips && isBigBet && !strongDraw && ctx.potOdds > 0.22) return { action: "fold" };
    return null;
  }

  /** 本街曾设伏过牌，后位下注后 Check-Raise（仅首次反加且未锁加注） */
  function trapCheckRaise(ai, ctx, madeCat) {
    if (!ai.trapChecked) return null;
    ai.trapChecked = false;
    if (!(ctx.raises <= 1 && !ai.raiseLocked) && madeCat < 4) return null;
    if (ctx.toCall >= ai.chips) return { action: "allin" };
    const trapRaiseTo = clampRaiseTarget(
      ai,
      state.currentBet + Math.max(state.minRaise, Math.round(((state.pot + ctx.toCall) * 0.7) / 10) * 10)
    );
    if (trapRaiseTo >= ai.bet + ai.chips) return { action: "allin" };
    if (trapRaiseTo > state.currentBet) return { action: "raise", raiseTo: trapRaiseTo };
    return { action: "allin" };
  }

  /** 深筹码单对面对全下 / 连续大额加注，避免被两对、暗三条清空 */
  function deepSinglePairFold(ai, ctx, deepSinglePair, isBigBet) {
    if (!deepSinglePair) return null;
    if (ctx.toCall < ai.chips && !(ctx.raises >= 2 && isBigBet)) return null;
    ai.trapChecked = false;
    return { action: "fold" };
  }

  /** 河牌同花面且手上没有任何该花色 → 纯空气不再盲目送钱 */
  function riverFlushBlockerCheck(ai, texture, flushSuits, requireAir, air) {
    if (state.phase !== "river" || !texture.flushPossible) return false;
    if (requireAir && !air) return false;
    return !ai.cards.some((c) => flushSuits.includes(c.suit));
  }

  /* ---------------- 翻牌前决策 ---------------- */
  const MAX_PREFLOP_RAISES = 3; // 大盲 → open raise → 3-bet → 4-bet，到此封顶

  const MONTE_CARLO_STYLES = {
    WITCHER: { callMargin: 0.04, airBluff: 0.15, valueMargin: 0.22 },
    COURIER: { callMargin: 0.01, airBluff: 0.28, valueMargin: 0.17 },
    DRAGON: { callMargin: 0.03, airBluff: 0.04, valueMargin: 0.22 },
  };

  function decideMonteCarlo(ai, ctx) {
    const prof = ctx.prof;
    const style = MONTE_CARLO_STYLES[prof.mcStyle] || MONTE_CARLO_STYLES.WITCHER;
    const airBluffProb = prof.bluff ?? style.airBluff;
    const board = state.board;
    const oppCount = Math.max(1, ctx.activeCount - 1);
    const mcRuns = Math.max(240, 420 - oppCount * 30);
    const eq = monteCarloEquity(ai.cards, board, oppCount, mcRuns);
    const canCheck = ctx.toCall === 0;
    const { texture, scaryBoard, deadlyBoard } = analyzeBoardDanger(board);
    const wet = texture.wetness;
    const frac = boardBetFraction(wet);
    const size = Math.min(ai.chips, Math.max(BB, Math.round((state.pot * frac) / 10) * 10));
    const fairShare = 1 / Math.max(2, ctx.activeCount);
    const tightAdj = (prof.tight - 0.5) * 0.22; // 性格紧度修正
    const priorPot = Math.max(0, ctx.pot - ctx.toCall);
    const sizeFactor = canCheck ? 0 : clamp01((ctx.toCall / Math.max(BB, priorPot) - 0.33) / 0.67);
    const read =
      ctx.lastAggressor >= 0
        ? opponentRead(ctx.lastAggressor)
        : { caution: 0.35, foldRate: 0.4, bluffCatcherBoost: 0 };

    // 蒙特卡洛默认对手全随机；面对加注/下注与危险牌面时，对手范围明显收窄，需做动态范围折减
    const discountCap = deadlyBoard ? 0.25 : scaryBoard ? 0.2 : 0.14;
    const boardDangerBoost = deadlyBoard ? 0.08 : scaryBoard ? 0.04 : 0;
    const rawDiscount = canCheck
      ? 0
      : 0.05 + 0.07 * sizeFactor + 0.04 * Math.min(2, ctx.raises) + boardDangerBoost + (read.caution - 0.35) * 0.14 - (read.bluffCatcherBoost || 0) * 0.12;
    const rangeDiscount = Math.min(discountCap, Math.max(0, rawDiscount));
    const effectiveEq = clamp01(eq - rangeDiscount);
    const callNeed = ctx.potOdds + style.callMargin;
    const pass = () => ({ action: canCheck ? "check" : "fold" });
    const call = () => {
      if (canCheck) return { action: "check" };
      return ctx.toCall >= ai.chips ? { action: "allin" } : { action: "call" };
    };

    if (state.phase === "preflop") {
      const cls = preflopClass(ai.cards);
      const behind = Math.max(0, ctx.activeCount - 1 - ctx.limpers - ctx.raises);
      const behindRatio = behind / Math.max(1, ctx.activeCount - 1);
      const bigBet = ctx.toCall > 3.5 * BB;
      // 进池门槛按多路公平份额自适应（兼容 4 人桌与 6 人桌）
      const openNeed = fairShare * 1.02 + (behindRatio - 0.5) * 0.03 + tightAdj;
      let raiseNeed = Math.max(fairShare * 1.25, openNeed + 0.02 + 0.05 * ctx.raises);
      let preflopCallNeed = openNeed;
      if (bigBet) {
        preflopCallNeed = Math.max(openNeed, ctx.potOdds + style.callMargin);
        raiseNeed = Math.max(raiseNeed, preflopCallNeed + 0.05);
      }
      const highEquity = eq >= raiseNeed || cls.tier === "premium" || (ctx.raises === 0 && cls.tier === "strong");
      const veryHighEquity = cls.tier === "premium" || eq >= Math.max(0.36, fairShare * 2.1);
      const canRaise = ctx.raises < MAX_PREFLOP_RAISES && !ai.raiseLocked;

      if (canRaise && highEquity) {
        if (ctx.stackBB <= 10 && veryHighEquity) return { action: "allin" };
        if (prof.mcStyle === "DRAGON" && veryHighEquity && ctx.stackBB <= 18) {
          return { action: "allin" };
        }
        const raiseProb =
          prof.mcStyle === "DRAGON" && veryHighEquity ? 0.95 : clamp01(0.5 + prof.aggr * 0.45);
        if (Math.random() < raiseProb) {
          const openTo = 2.5 * BB + ctx.limpers * BB;
          const target = clampRaiseTarget(ai, ctx.raises === 0 ? openTo : state.currentBet * 3);
          if (target > ai.bet && target > state.currentBet) {
            if (target >= ai.bet + ai.chips) return veryHighEquity ? { action: "allin" } : call();
            return { action: "raise", raiseTo: target };
          }
        }
        return eq >= preflopCallNeed ? call() : pass();
      }
      return eq >= preflopCallNeed ? call() : pass();
    }

    const feat = postflopFeatures(ai, ctx, texture);
    const { made, draws, strongDraw, air, multiway, deepSinglePair, madeCat } = feat;
    const isBigBet = ctx.toCall > Math.max(BB, priorPot * 0.5);
    const headsUpInPosition = ctx.activeCount === 2 && ctx.inPosition;
    const { dryFlopCBet, secondBarrel, nutBlocker, flushSuits, trapEligible } = feat;
    const canRaise = ctx.raises <= 1 && !ai.raiseLocked;
    // 仅单挑无人下注时适度下调价值门槛，多人底池维持原门槛
    const postflopValueNeed = canCheck
      ? fairShare + style.valueMargin * (ctx.activeCount === 2 ? 0.28 : 0.65)
      : ctx.potOdds + style.valueMargin;
    const postflopRaise = () => {
      const potRaise = Math.round(((state.pot + ctx.toCall) * frac) / 10) * 10;
      const target = clampRaiseTarget(
        ai,
        state.currentBet + Math.max(state.minRaise, potRaise)
      );
      if (target <= ai.bet || target <= state.currentBet) return null;
      if (target >= ai.bet + ai.chips) return made >= 0.855 ? { action: "allin" } : null;
      return { action: "raise", raiseTo: target };
    };

    if (canCheck) {
      // 不利位置拿顶级成牌或强组合听牌时，按概率设伏过牌准备 Check-Raise（致命牌面不设伏）
      if (maybeTrapCheck(ai, ctx, trapEligible, deadlyBoard, 0.22 + (1 - prof.aggr) * 0.15)) {
        return { action: "check" };
      }

      const bluffBoost = checkThroughBluffBoost(ai, ctx);
      const multiwayControl = multiway && made < 0.76 ? 0.35 : 1;

      if (prof.mcStyle === "DRAGON" && eq >= Math.max(0.65, postflopValueNeed)) {
        if (!deadlyBoard && ((ctx.spr <= 2.5 && eq >= 0.72) || (made >= 0.88 && ctx.spr <= 4))) {
          if (Math.random() < 0.88) return { action: "allin" };
        }
        const dragonBetProb = multiway && made < 0.76 ? 0.45 : 0.85;
        return Math.random() < dragonBetProb ? betAction(ai, size, made, true) : { action: "check" };
      }
      if (eq >= postflopValueNeed) {
        const valueProb = clamp01((0.45 + prof.aggr * 0.5) * multiwayControl);
        if (Math.random() < valueProb) return betAction(ai, size, made, true);
        return { action: "check" };
      }
      if (strongDraw && made < 0.65) {
        const semiBluffProb =
          prof.mcStyle === "COURIER"
            ? clamp01(0.55 + prof.aggr * 0.25 + bluffBoost * 0.4)
            : prof.mcStyle === "DRAGON"
              ? (draws.bonus >= 0.26 ? 0.55 : 0.38)
              : clamp01(0.38 + prof.aggr * 0.25 + bluffBoost * 0.3);
        if (Math.random() < semiBluffProb) {
          return betAction(ai, size, made, true);
        }
        return { action: "check" };
      }
      // 单挑干燥翻牌保留进攻方 C-Bet
      if (dryFlopCBet && air) {
        const cbetSize = Math.min(ai.chips, Math.max(BB, Math.round((state.pot * 0.33) / 10) * 10));
        if (Math.random() < 0.52 + prof.aggr * 0.25) return betAction(ai, cbetSize, made, true);
        return { action: "check" };
      }
      // 河牌同花面且没有任何该花色底牌，纯空气不再盲目送钱
      if (riverFlushBlockerCheck(ai, texture, flushSuits, true, air)) {
        return { action: "check" };
      }
      if (air) {
        let p = headsUpInPosition ? airBluffProb * (0.65 + bluffBoost * 1.4) : 0;
        if (secondBarrel && airBluffProb > 0.08) p += 0.14 + prof.aggr * 0.1;
        if (state.phase === "river" && nutBlocker && airBluffProb > 0.08) p += 0.2 * prof.aggr;
        if (multiway) p *= 0.25;
        const bluffSize =
          state.phase === "river" && nutBlocker
            ? Math.max(size, Math.min(ai.chips, Math.round((state.pot * 0.75) / 10) * 10))
            : size;
        if (Math.random() < clamp01(p)) return betAction(ai, bluffSize, made, true);
      }
      return { action: "check" };
    }

    // 致命牌面（4 张同花 / 4 张顺子窗口）守卫：对子 / 两对 / 三条先于设伏分支生效
    const guarded = deadlyBoardGuard(ai, ctx, { deadlyBoard, madeCat, strongDraw, isBigBet, effectiveEq, clearOnHighCard: false });
    if (guarded) return guarded;

    // 深筹码单对面对连续大额加注，避免被两对/暗三条清空
    const pairFold = deepSinglePairFold(ai, ctx, deepSinglePair, isBigBet);
    if (pairFold) return pairFold;

    // 本街曾设伏过牌，后位下注后立即 Check-Raise（仅限首次反加且未锁加注，不盲目 3-bet 全下）
    const trapRaise = trapCheckRaise(ai, ctx, madeCat);
    if (trapRaise) return trapRaise;

    // 河牌圈纯空气面对非微小下注直接弃牌，避免盲目抓鸡
    if (state.phase === "river" && made < 0.35 && ctx.toCall > BB && (read.bluffCatcherBoost || 0) < 0.12) {
      return { action: "fold" };
    }

    const canValueRaise = !(deadlyBoard && madeCat <= 3);
    if (canRaise) {
      if (canValueRaise && prof.mcStyle === "DRAGON" && effectiveEq >= Math.max(0.62, postflopValueNeed)) {
        if (Math.random() < 0.82) {
          if ((ctx.toCall >= ai.chips * 0.7 && made >= 0.76) || (ctx.spr <= 2.2 && effectiveEq >= 0.72)) {
            return { action: "allin" };
          }
          const dragonRaise = postflopRaise();
          if (dragonRaise) return dragonRaise;
        }
      } else if (canValueRaise && effectiveEq >= postflopValueNeed) {
        const raiseProb = clamp01(0.25 + prof.aggr * 0.55);
        if (Math.random() < raiseProb) {
          const valueRaise = postflopRaise();
          if (valueRaise) return valueRaise;
        }
      } else if (strongDraw && made < 0.65) {
        const drawRaiseProb =
          prof.mcStyle === "COURIER"
            ? clamp01(0.36 + prof.aggr * 0.25)
            : prof.mcStyle === "DRAGON"
              ? (draws.bonus >= 0.26 ? 0.32 : 0.16)
              : clamp01(0.24 + prof.aggr * 0.2);
        if (Math.random() < drawRaiseProb) {
          const drawRaise = postflopRaise();
          if (drawRaise) return drawRaise;
        }
      } else if (headsUpInPosition && air && Math.random() < airBluffProb * 0.35) {
        const bluffRaise = postflopRaise();
        if (bluffRaise) return bluffRaise;
      }
    }

    return effectiveEq >= callNeed ? call() : pass();
  }

  function decidePreflop(ai, ctx) {
    const prof = ctx.prof;
    const cls = preflopClass(ai.cards);
    const s = cls.strength;
    const stackBB = ctx.stackBB;
    const canCheck = ctx.toCall === 0;

    if (ctx.raises === 0) {
      // 首次主动加注：固定 2.5BB，每个前位跟注者 +1BB
      const openTo = 2.5 * BB + ctx.limpers * BB;
      let openProb;
      if (cls.tier === "premium") openProb = 0.92;
      else if (cls.tier === "strong") openProb = 0.7 + prof.aggr * 0.25;
      else if (cls.tier === "medium") openProb = 0.4 + prof.aggr * 0.4;
      else openProb = (ctx.inPosition ? 0.14 : 0.05) + prof.bluff * 0.15; // 边缘牌偶尔偷盲
      openProb = clamp01(openProb * (1 - (prof.tight - 0.5) * 0.45));

      if (stackBB <= 10 && cls.tier !== "weak" && Math.random() < 0.55 + prof.aggr * 0.3) {
        return { action: "allin" }; // 短码推全下
      }
      if (Math.random() < openProb) {
        const target = clampRaiseTarget(ai, openTo);
        if (target >= ai.bet + ai.chips) {
          return cls.tier === "premium" || cls.tier === "strong"
            ? { action: "allin" }
            : { action: canCheck ? "check" : "call" };
        }
        if (target <= ai.bet) return { action: canCheck ? "check" : "call" };
        return { action: "raise", raiseTo: target };
      }
      // 不加注：中强牌跛入，边缘牌只在该价位足够便宜、且身后人少时补齐
      if (cls.tier === "medium" || cls.tier === "strong" || cls.tier === "premium") {
        return { action: canCheck ? "check" : "call" };
      }
      if (ctx.toCall <= BB) {
        const order = preflopOrder(); // 翻前顺序：UTG 在最前，小盲/大盲在最后
        const myIdx = order.indexOf(state.players.findIndex((p) => p.id === ai.id));
        const behind = myIdx < 0 ? 1 : Math.max(0, order.length - 1 - myIdx);
        const limpProb = clamp01(0.55 - behind * 0.1 + ctx.limpers * 0.08 + (0.5 - prof.tight) * 0.3);
        if (Math.random() < limpProb) return { action: "call" };
      }
      return { action: canCheck ? "check" : "fold" };
    }

    // 面对加注
    if (ctx.raises >= MAX_PREFLOP_RAISES) {
      // 本街加注已封顶：绝不再互推，AA/KK 永不弃牌，QQ/AK 在合理赔率或短码时跟注
      if (cls.tier === "premium") {
        if (s >= 0.93 || ctx.potOdds <= 0.42 || stackBB <= 12) {
          return ctx.toCall >= ai.chips ? { action: "allin" } : { action: "call" };
        }
        return { action: "fold" };
      }
      if (cls.tier === "strong" && s >= 0.66 && ctx.potOdds <= 0.22) return { action: "call" };
      return { action: "fold" };
    }

    if (stackBB <= 8) {
      if (cls.tier === "premium" || cls.tier === "strong") return { action: "allin" };
      if (cls.tier === "medium") {
        if (ctx.raises <= 1 && Math.random() < 0.55 + (ctx.inPosition ? 0.15 : 0)) {
          return { action: "allin" };
        }
        return ctx.potOdds <= 0.3 ? { action: "call" } : { action: "fold" };
      }
      return ctx.potOdds <= 0.22 ? { action: "call" } : { action: "fold" };
    }

    if (ctx.raises >= 2) {
      // 面对 3-bet 及以上：只有 QQ+ / AK 继续反加
      if (cls.tier === "premium") {
        if (ctx.raises === 2 && prof.aggr > 0.5 && Math.random() < 0.4 + prof.aggr * 0.3) {
          const target = clampRaiseTarget(ai, state.currentBet * 2.3);
          if (target >= ai.bet + ai.chips * 0.92) return { action: "allin" };
          return { action: "raise", raiseTo: target };
        }
        if (ctx.toCall >= ai.chips) {
          return cls.strength >= 0.86 ? { action: "allin" } : { action: "fold" };
        }
        return { action: "call" };
      }
      if (ctx.toCall >= ai.chips) {
        // 短码跟全下：跟注额相对底池极便宜时按赔率跟，不做无脑弃牌
        if (ctx.potOdds <= 0.14 && s >= ctx.potOdds + 0.02) return { action: "allin" };
        return { action: "fold" };
      }
      if (cls.tier === "strong" && ctx.potOdds <= 0.26 && Math.random() < 0.5) return { action: "call" };
      if (cls.tier === "medium" && ctx.potOdds <= 0.14 && Math.random() < 0.22) return { action: "call" };
      return { action: "fold" };
    }

    // 面对首个 open raise
    if (cls.tier === "premium") {
      if (prof.aggr > 0.45 && Math.random() < 0.45 + prof.aggr * 0.3) {
        const target = clampRaiseTarget(ai, state.currentBet * 3);
        if (target >= ai.bet + ai.chips * 0.9) return { action: "allin" };
        return { action: "raise", raiseTo: target };
      }
      return { action: "call" };
    }
    if (cls.tier === "strong") {
      if (Math.random() < prof.aggr * 0.3) {
        const target = clampRaiseTarget(ai, state.currentBet * 3);
        if (target < ai.bet + ai.chips * 0.9) return { action: "raise", raiseTo: target };
      }
      return ctx.toCall <= ai.chips * 0.16 ? { action: "call" } : { action: "fold" };
    }
    if (cls.tier === "medium") {
      if (prof.aggr > 0.62 && Math.random() < prof.bluff * 0.16) {
        const target = clampRaiseTarget(ai, state.currentBet * 2.8);
        if (target < ai.bet + ai.chips * 0.9) return { action: "raise", raiseTo: target };
      }
      // 位置越好、性格越松，越愿意用小成本看翻牌
      const defend = 0.66 + (ctx.inPosition ? 0.16 : 0) + (0.5 - prof.tight) * 0.3;
      if (ctx.toCall <= ai.chips * 0.16 && Math.random() < defend) return { action: "call" };
      return { action: "fold" };
    }
    // 边缘牌：大盲 / 小盲便宜防守，按性格紧度控制跟注频率
    const weakDefend = clamp01(0.45 + (ctx.inPosition ? 0.1 : 0) + (0.5 - prof.tight) * 0.75);
    if (ctx.toCall <= BB * 1.5 && Math.random() < weakDefend) return { action: "call" };
    if (prof.aggr > 0.7 && Math.random() < prof.bluff * 0.1) {
      const target = clampRaiseTarget(ai, state.currentBet * 2.8);
      if (target < ai.bet + ai.chips * 0.9) return { action: "raise", raiseTo: target };
    }
    return { action: "fold" };
  }

  /* ---------------- 翻牌后决策 ---------------- */
  function decidePostflop(ai, ctx) {
    const prof = ctx.prof;
    const board = state.board;
    // 危险/致命公共牌面共用判定（3+ 同花或 4 成顺；4+ 同花或 4 成顺对子/两对/三条不接全下）
    const { texture, scaryBoard, deadlyBoard } = analyzeBoardDanger(board);
    // 同一次决策内只算一次牌型 / 听牌 / 牌面特征，全部分支复用
    const feat = postflopFeatures(ai, ctx, texture);
    const madeCat = feat.madeCat;
    const { made, draws, wet, frac, nutted, strongMade, marginal, strongDraw, air, multiway, deepSinglePair } = feat;
    const dryFlopCBet = feat.dryFlopCBet;
    const secondBarrel = feat.secondBarrel;
    const nutBlocker = feat.nutBlocker;
    const flushSuits = feat.flushSuits;
    const trapEligible = feat.trapEligible;
    const strength = postflopStrength(ai.cards, board, { made, draws, texture });
    const late = state.phase === "turn" || state.phase === "river";

    const committed =
      (ctx.spr <= 3 && made >= 0.76) ||
      (ctx.spr <= 1.8 && made >= 0.66 && !texture.monotone);

    if (ctx.toCall === 0) {
      // 浅筹码套池交给下面的正常下注逻辑（原来直接超池全下，只会被更强的牌跟）

      // 不利位置用顶级成牌或同花 + 顺子双抽设伏，等待后位下注后反加（致命牌面不设伏）
      if (maybeTrapCheck(ai, ctx, trapEligible, deadlyBoard, 0.25 + (1 - prof.aggr) * 0.15)) {
        return { action: "check" };
      }

      // 对手过牌后弃牌率极高 → 后位偷鸡加成
      const bluffBoost = checkThroughBluffBoost(ai, ctx);
      const size = Math.min(ai.chips, Math.max(BB, Math.round((state.pot * frac) / 10) * 10));

      if (nutted) {
        return Math.random() < 0.9 ? betAction(ai, size, made, true) : { action: "check" };
      }
      if (strongMade) {
        // 多人底池普通顶对优先控池；两对及以上继续保持价值下注
        const multiwayControl = multiway && made < 0.76 ? 0.28 : 1;
        if (Math.random() < (0.42 + prof.aggr * 0.5) * multiwayControl) {
          return betAction(ai, size, made, true);
        }
        return { action: "check" };
      }
      if (strongDraw) {
        // 强听牌半诈唬（与价值下注同一尺度，隐藏牌力）
        const p =
          0.18 +
          prof.aggr * 0.3 +
          prof.bluff * 0.35 +
          bluffBoost * 0.8 +
          (secondBarrel ? 0.1 : 0);
        if (Math.random() < p) return betAction(ai, size, made, true);
        return { action: "check" };
      }
      if (marginal) {
        // 边缘成牌：转牌 / 河牌优先过牌控池
        if (late && Math.random() < 0.78) return { action: "check" };
        if (Math.random() < 0.22 + prof.aggr * 0.2) {
          return betAction(ai, Math.round((size * 0.6) / 10) * 10, made, true);
        }
        return { action: "check" };
      }
      // 纯空气牌：多人底池大幅收敛；单挑干燥翻牌保留进攻方 C-Bet 叙事
      if (dryFlopCBet) {
        const cbetSize = Math.min(ai.chips, Math.max(BB, Math.round((state.pot * 0.33) / 10) * 10));
        if (Math.random() < 0.55 + prof.aggr * 0.25) return betAction(ai, cbetSize, made, true);
        return { action: "check" };
      }

      // 河牌同花面且没有任何该花色底牌，纯空气不再盲目送钱
      if (riverFlushBlockerCheck(ai, texture, flushSuits, false, false)) {
        return { action: "check" };
      }

      let p = prof.bluff * (0.45 + bluffBoost * 1.6);
      if (multiway) p *= 0.25;
      if (secondBarrel) p += 0.16 + prof.aggr * 0.12;
      if (state.phase === "river" && nutBlocker) p += 0.22 * prof.aggr;
      const bluffSize =
        state.phase === "river" && nutBlocker
          ? Math.max(size, Math.min(ai.chips, Math.round((state.pot * 0.75) / 10) * 10))
          : size;
      if (Math.random() < clamp01(p)) return betAction(ai, bluffSize, made, true);
      return { action: "check" };
    }

    /* --- 面对下注 --- */
    const priorPot = Math.max(0, ctx.pot - ctx.toCall);
    // 套池后面对重注/全下不轻易弃牌；面对极小试探注先走正常加注而非超池硬推
    if (committed && !scaryBoard && !ai.trapChecked) {
      if (ctx.toCall >= ai.chips * 0.35 || ctx.toCall >= priorPot * 0.4) {
        return { action: "allin" };
      }
    }

    // 致命牌面先于设伏分支校验：对子 / 两对 / 三条不反加，非极便宜大注 / 全下直接弃牌
    const isBigBet = ctx.toCall > Math.max(BB, priorPot * 0.5);
    const guarded = deadlyBoardGuard(ai, ctx, { deadlyBoard, madeCat, strongDraw, isBigBet, clearOnHighCard: true });
    if (guarded) return guarded;

    // 本街曾设伏过牌，后位下注后立即 Check-Raise；清标记避免重复反加循环
    const trapRaise = trapCheckRaise(ai, ctx, madeCat);
    if (trapRaise) return trapRaise;

    const read = ctx.lastAggressor >= 0 ? opponentRead(ctx.lastAggressor) : { caution: 0.35, foldRate: 0.4, bluffCatcherBoost: 0 };
    // 翻牌圈 / 转牌圈降低弃牌门槛（顶对几乎必跟一枪），河牌圈维持高谨慎度
    const foldBase = state.phase === "river" ? 0.33 : 0.23;
    let foldNeed = foldBase + prof.tight * 0.15 + ctx.potOdds * 0.45;
    // 下注尺度因子：≤1/3 池为 0，≥1 池为 1；用连续权重代替"过半个池就 +0.28"的断崖
    const sizeFactor = clamp01((ctx.toCall / Math.max(BB, priorPot) - 0.33) / 0.67);
    foldNeed += (0.05 + read.caution * 0.14) * sizeFactor;
    if (deepSinglePair) foldNeed += (0.12 + prof.tight * 0.08) * sizeFactor;
    // 抓鸡加成：对手翻牌后高频开火（疑似偷鸡）→ 大幅下调弃牌门槛
    foldNeed -= (read.bluffCatcherBoost || 0) * 0.22;
    foldNeed = Math.min(deepSinglePair ? 0.94 : 0.86, foldNeed);

    // 深筹码单对面对全下或连续大额加注，优先避免被两对 / 暗三条清空
    if (ctx.toCall >= ai.chips) {
      // 短码跟全下：赔率极佳、非危险牌面合理赔率下的顶对、或裸同花/组合听牌按赔率接
      const cheapAllIn = ctx.potOdds <= 0.18 && strength >= ctx.potOdds + 0.02;
      const topPairCall = !scaryBoard && ctx.potOdds <= 0.45 && strength >= 0.67;
      const drawCall = draws.bonus >= 0.2 && ctx.potOdds <= 0.4;
      // 致命牌面上对子 / 两对 / 三条一律不接全下：这类牌通常已被同花、顺子反超，
      // 只剩听葫芦的补牌，按赔率接是送筹码（除非价格极便宜）
      if (deadlyBoard && !cheapAllIn && madeCat >= 1 && madeCat <= 3) return { action: "fold" };
      if (strength >= 0.82 || nutted || cheapAllIn || topPairCall || drawCall) return { action: "allin" };
      return { action: "fold" };
    }
    if (deepSinglePair && ctx.raises >= 2 && isBigBet) return { action: "fold" };

    // 本街已被加注过（raises >= 2）→ 不再反加；面对第一枪下注（raises === 1）允许两对以上加注（致命牌面禁止三条及以下价值反加）
    const canValueRaise = !(deadlyBoard && madeCat <= 3);
    if (canValueRaise && ((nutted && ctx.raises <= 1) || (ctx.raises <= 1 && made >= 0.76 && Math.random() < 0.32 + prof.aggr * 0.52))) {
      const raiseTo = raiseFacingBet(ai, wet, ctx.toCall, made);
      if (raiseTo > 0) return { action: "raise", raiseTo };
    }

    // 强听牌后位半诈唬加注（面对第一枪下注）
    if (ctx.raises <= 1 && strongDraw && ctx.inPosition) {
      if (Math.random() < 0.16 + prof.aggr * 0.22 + read.foldRate * 0.3) {
        const raiseTo = raiseFacingBet(ai, wet, ctx.toCall, made);
        if (raiseTo > 0) return { action: "raise", raiseTo };
      }
    }

    if (strength >= foldNeed) return { action: "call" };
    if (draws.bonus >= 0.16 && ctx.potOdds <= 0.36 && strength >= foldNeed - 0.14) return { action: "call" };
    if (marginal && !isBigBet && ctx.potOdds <= 0.32) return { action: "call" };
    return { action: "fold" };
  }

  function computeAIAction(ai) {
    if (!state) return { action: "check" };
    syncStreetState();
    const prof = ai.profile || FALLBACK_PROFILE;
    const toCall = Math.max(0, state.currentBet - ai.bet);
    const ctx = {
      prof,
      toCall,
      pot: state.pot,
      potOdds: toCall > 0 ? toCall / (state.pot + toCall) : 0,
      stack: ai.chips,
      stackBB: ai.chips / BB,
      raises: state.raiseCountThisStreet || 0,
      limpers: state.callCountThisStreet || 0,
      street: state.phase,
      inPosition: isInPosition(ai),
      activeCount: activePlayers().length,
      spr: state.pot - toCall > 0 ? ai.chips / (state.pot - toCall) : 99,
      lastAggressor: typeof state.lastAggressorId === "number" ? state.lastAggressorId : -1,
    };

    let decision =
      prof.tag === "MONTE_CARLO"
        ? decideMonteCarlo(ai, ctx)
        : state.phase === "preflop"
          ? decidePreflop(ai, ctx)
          : decidePostflop(ai, ctx);
    if (!decision || typeof decision.action !== "string") decision = { action: "check" };
    // 规则兜底：面对不满最小加注的短码全下时，已行动过的玩家只能跟注或弃牌
    if (ai.raiseLocked && (decision.action === "raise" || decision.action === "allin")) {
      decision = ctx.toCall > 0 ? { action: "call" } : { action: "check" };
    }
    // 安全兜底：无注可跟时不弃牌、不空跟
    if (ctx.toCall === 0) {
      if (decision.action === "call" || decision.action === "fold") decision = { action: "check" };
    }
    return decision;
  }

  function decideAI(ai) {
    const decision = computeAIAction(ai);
    if (decision.action === "raise") applyAction(ai, "raise", decision.raiseTo || 0);
    else applyAction(ai, decision.action);
  }

  /* =========================================================
     异步定时器与飞牌动画控制（支持重置/切换模式安全中断）
     ========================================================= */
  let state = null;
  const pendingTimers = new Map();
  let initialized = false;

  function sleep(ms) {
    return new Promise((resolve, reject) => {
      const id = setTimeout(() => {
        pendingTimers.delete(id);
        resolve();
      }, ms);
      pendingTimers.set(id, reject);
    });
  }

  function addTimer(fn, ms) {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      fn();
    }, ms);
    pendingTimers.set(id, null);
    return id;
  }

  function clearTimers() {
    pendingTimers.forEach((reject, id) => {
      clearTimeout(id);
      if (typeof reject === "function") reject(ABORT);
    });
    pendingTimers.clear();
  }

  function runAsync(task) {
    task().catch((err) => {
      if (err !== ABORT) console.error("[Holdem]", err);
    });
  }

  /** 让单张牌从中央牌堆 #holdem-deck 飞入目标位置并播放音效 */
  async function animateDealSlot(slot, stepDelay = 450) {
    sound() && sound().playCardSlide();
    if (!slot || !el.deck) {
      await sleep(stepDelay);
      return;
    }

    const cardRect = slot.getBoundingClientRect();
    const deckRect = el.deck.getBoundingClientRect();
    if (cardRect.width > 0 && deckRect.width > 0) {
      const dx = deckRect.left + deckRect.width / 2 - (cardRect.left + cardRect.width / 2);
      const dy = deckRect.top + deckRect.height / 2 - (cardRect.top + cardRect.height / 2);

      slot.style.setProperty("--deal-x", `${dx}px`);
      slot.style.setProperty("--deal-y", `${dy}px`);
      slot.classList.remove("card-enter");
      slot.classList.add("dealing-init");

      void slot.offsetWidth;

      slot.classList.remove("dealing-init");
      slot.classList.add("dealing-animate");
    }

    await sleep(stepDelay);
    if (slot) slot.classList.remove("dealing-animate");
  }

  function getSeatLastCardSlot(seatId) {
    const container = seatId === 0 ? el.playerSeat : el.seatsLayer;
    const seatEl = container.querySelector(`[data-seat="${seatId}"]`);
    return seatEl ? seatEl.querySelector(".seat-cards .card-slot:last-child") : null;
  }

  /* =========================================================
     游戏核心状态与流程
     ========================================================= */
  /* ===== 局间稳态存档（localStorage · 全部 try / catch 兜底，兼容无痕模式） ===== */
  function saveProgress() {
    // 只在局间稳态（idle / ended）落盘：发牌与各街下注途中绝不写存档，保证局中退出重进回到发牌前
    if (!state || (state.phase !== "idle" && state.phase !== "ended")) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          seatCount: state.seatCount,
          locked: state.locked,
          handNo: state.handNo,
          dealerIndex: state.dealerIndex,
          // 只存轻量字段：profile 里的台词大对象不进存储
          players: state.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, chips: p.chips })),
          reads: state.reads,
          readOwners: state.readOwners,
        })
      );
    } catch (err) {
      /* 无痕模式 / 存储受限：静默跳过，不影响正常游玩 */
    }
  }

  function clearProgress() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      /* 无痕模式 / 存储受限：静默跳过 */
    }
  }

  function profileByName(name) {
    return AI_PROFILES.find((prof) => prof.name === name) || FALLBACK_PROFILE;
  }

  /* 从存档回填一名玩家：只信任轻量数据，其余牌面 / 下注字段一律复位成干净局间态 */
  function restorePlayer(light, index) {
    return {
      id: index,
      name: light.name,
      avatar: light.avatar,
      isHuman: index === 0,
      profile: index === 0 ? null : profileByName(light.name),
      chips: light.chips,
      cards: [],
      bet: 0,
      totalBet: 0,
      folded: false,
      allIn: false,
      acted: false,
      actionText: "",
      handName: "",
      winner: false,
      bubble: "",
      bubbleTimer: null,
    };
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return null;
      if (data.seatCount !== 4 && data.seatCount !== 6) return null;
      if (!Array.isArray(data.players) || data.players.length !== data.seatCount) return null;

      const playersOk = data.players.every(
        (p) =>
          p &&
          typeof p.name === "string" &&
          typeof p.avatar === "string" &&
          typeof p.chips === "number" &&
          Number.isFinite(p.chips) &&
          p.chips >= 0
      );
      if (!playersOk) return null;

      return {
        seatCount: data.seatCount,
        locked: !!data.locked,
        handNo: Number.isInteger(data.handNo) && data.handNo >= 0 ? data.handNo : 0,
        dealerIndex:
          Number.isInteger(data.dealerIndex) && data.dealerIndex >= 0 && data.dealerIndex < data.seatCount
            ? data.dealerIndex
            : 0,
        players: data.players,
        reads: data.reads && typeof data.reads === "object" ? data.reads : {},
        readOwners: data.readOwners && typeof data.readOwners === "object" ? data.readOwners : {},
      };
    } catch (err) {
      return null;
    }
  }

  /* 用存档还原成干净局间态：handNo > 0 显示「下一局」，handNo === 0 显示「开始牌局」 */
  function restoreState(saved) {
    state.seatCount = saved.seatCount;
    state.locked = saved.locked;
    state.handNo = saved.handNo;
    state.dealerIndex = saved.dealerIndex;
    state.players = saved.players.map((light, i) => restorePlayer(light, i));
    state.reads = saved.reads;
    state.readOwners = saved.readOwners;
    state.phase = saved.handNo > 0 ? "ended" : "idle";
    state.deck = [];
    state.board = [];
    state.pot = 0;
    state.currentBet = 0;
    state.minRaise = BB;
    state.turnIndex = -1;
    state.busy = false;
    state.revealAll = false;
    state.message =
      saved.handNo > 0
        ? `已回到牌桌 · 点击「下一局」继续（${state.seatCount}人局） · 盲注 $${SB} / $${BB}`
        : `点击「开始牌局」入座（${state.seatCount}人局） · 盲注 $${SB} / $${BB}`;
  }

  function freshState() {
    return {
      seatCount: 4,
      locked: false,
      players: buildPlayers(4),
      deck: [],
      board: [],
      pot: 0,
      currentBet: 0,
      minRaise: BB,
      dealerIndex: 0,
      turnIndex: -1,
      phase: "idle", // idle | dealing | preflop | flop | turn | river | showdown | ended
      handNo: 0,
      raiseCountThisStreet: 0,
      callCountThisStreet: 0,
      lastAggressorId: -1,
      preflopAggressorId: -1,
      prevStreetAggressorId: -1,
      streetTag: "",
      reads: {},
      readOwners: {},
      revealAll: false,
      busy: false,
      message: "点击「开始牌局」入座（4人局） · 盲注 $10 / $20",
    };
  }

  function activePlayers() {
    return state.players.filter((p) => !p.folded);
  }

  function canAct(p) {
    return !p.folded && !p.allIn && p.chips > 0;
  }

  function nextSeat(from, pred) {
    const n = state.players.length;
    for (let step = 1; step <= n; step++) {
      const idx = (from + step) % n;
      if (pred(state.players[idx])) return idx;
    }
    return -1;
  }

  const SPEECH_CHANCE = {
    fold: 0.18,
    check: 0.18,
    call: 0.22,
    raise: 0.35,
    allin: 0.7,
    win: 0.8,
  };

  function say(player, type) {
    if (!player || player.isHuman || !player.profile || !player.profile.lines || !state) return;
    const pool = player.profile.lines[type];
    if (!pool || !pool.length) return;

    const now = Date.now();
    const isHighlight = type === "win" || type === "allin";
    // 冷却控制：同一角色 10 秒内不重复发言，全桌 2.2 秒内不连续刷屏（胜利/全下除外）
    if (!isHighlight) {
      if (now - (player.lastSayAt || 0) < 10000) return;
      if (now - (state.lastSayAt || 0) < 2200) return;
    }

    const chance = SPEECH_CHANCE[type] ?? 0.22;
    if (Math.random() > chance) return;

    player.lastSayAt = now;
    state.lastSayAt = now;
    player.bubble = pick(pool);
    clearTimeout(player.bubbleTimer);
    player.bubbleTimer = setTimeout(() => {
      if (!state) return;
      player.bubble = "";
      renderSeats();
    }, 3400);
  }

  function commitChips(player, amount) {
    const actual = Math.min(player.chips, Math.max(0, Math.round(amount)));
    player.chips -= actual;
    player.bet += actual;
    player.totalBet += actual;
    state.pot += actual;
    if (player.chips === 0) {
      player.allIn = true;
    }
    return actual;
  }

  /* 淘汰 AI 轮换：输光 (< BB) 时从角色池中抽人补位（可能换新人，也可能同一人换袋金币回来） */
  function replaceBustedAIs() {
    const events = [];
    for (let i = 1; i < state.players.length; i++) {
      const p = state.players[i];
      if (p.chips >= BB) continue;

      const oldName = p.name;
      const otherActiveNames = new Set();
      for (let j = 1; j < state.players.length; j++) {
        if (j !== i && state.players[j].profile) {
          otherActiveNames.add(state.players[j].profile.name);
        }
      }

      const candidates = AI_PROFILES.filter((prof) => !otherActiveNames.has(prof.name));
      const picked = candidates.length > 0 ? weightedPickProfile(candidates) : p.profile;

      p.chips = START_CHIPS;
      clearTimeout(p.bubbleTimer);
      p.bubble = "";
      p.lastSayAt = 0;

      if (picked && picked.name !== oldName) {
        p.name = picked.name;
        resetSeatReads(p.id); // 新换人补位 → 重置该座位的对手画像
        p.avatar = picked.avatar;
        p.profile = picked;
        const oldCard = el.seatsLayer.querySelector(`[data-seat="${p.id}"]`);
        if (oldCard) oldCard.remove();
        events.push(`「${oldName}」输光离场，「${picked.name}」加入了牌桌`);
      } else {
        events.push(`${oldName} 又换了一袋金币上桌`);
      }
    }

    if (events.length > 0 && window.CasinoShell) {
      window.CasinoShell.toast(events.join("；"), 3600);
    }
  }

  /* 玩家筹码 < 大盲（只能靠右上角「抢劫」重新上桌，不再自动补币） */
  function warnPlayerBroke() {
    if (!state || !state.players[0] || state.players[0].chips >= BB) return;
    window.CasinoShell && window.CasinoShell.toast("筹码不足，请点击右上角「抢劫」重新搞来 $2,000", 4000);
  }

  async function startHand() {
    if (!state || state.busy) return;

    const me = state.players[0];
    if (me.chips < BB) {
      warnPlayerBroke();
      return;
    }

    clearTimers();
    hideRaisePanel();

    state.locked = true;
    state.busy = true;

    replaceBustedAIs();

    const n = state.players.length;
    state.deck = createDeck();
    state.board = [];
    state.pot = 0;
    state.currentBet = BB;
    state.minRaise = BB;
    state.revealAll = false;
    state.phase = "dealing";
    state.turnIndex = -1;
    state.preflopAggressorId = -1;
    state.prevStreetAggressorId = -1;
    state.lastAggressorId = -1;
    state.dealerIndex = state.handNo === 0 ? 0 : (state.dealerIndex + 1) % n;
    state.handNo += 1;

    for (const p of state.players) {
      p.cards = [];
      p.bet = 0;
      p.totalBet = 0;
      p.folded = false;
      p.allIn = false;
      p.acted = false;
      p.raiseLocked = false;
      p.trapChecked = false;
      p.actionText = "";
      p.handName = "";
      p.winner = false;
    }

    const sbIndex = nextSeat(state.dealerIndex, () => true);
    const bbIndex = nextSeat(sbIndex, () => true);

    commitChips(state.players[sbIndex], SB);
    state.players[sbIndex].actionText = `小盲 $${SB}`;

    commitChips(state.players[bbIndex], BB);
    state.players[bbIndex].actionText = `大盲 $${BB}`;

    sound() && sound().playChip(120);
    state.message = `第 ${state.handNo} 局 · 正在发底牌…`;
    render();
    await sleep(420);

    // 按顺时针分两轮逐张发底牌，每发一张飞入座位并停顿
    for (let r = 0; r < 2; r++) {
      for (let i = 1; i <= n; i++) {
        const idx = (state.dealerIndex + i) % n;
        const p = state.players[idx];
        p.cards.push(state.deck.pop());
        renderSeats();
        if (p.isHuman) renderHud();
        await animateDealSlot(getSeatLastCardSlot(p.id), 450);
      }
    }

    state.phase = "preflop";
    state.busy = false;
    state.turnIndex = nextSeat(bbIndex, canAct);
    state.message = `第 ${state.handNo} 局 · 翻牌前下注`;
    render();
    scheduleTurn();
  }

  function isBettingRoundDone() {
    const alive = activePlayers();
    if (alive.length <= 1) return true;
    const actors = alive.filter(canAct);
    if (actors.length === 0) return true;
    return actors.every((p) => p.acted && p.bet === state.currentBet);
  }

  async function dealBoardCards(count, stepDelay = 520) {
    state.deck.pop(); // 烧牌
    for (let i = 0; i < count; i++) {
      state.board.push(state.deck.pop());
      renderBoard();
      renderHud();
      await animateDealSlot(el.boardCards.lastElementChild, stepDelay);
    }
  }

  async function advanceStreet() {
    if (!state) return;

    // 切街前保存上一街最后进攻方，供 C-Bet / Second Barrel 延续叙事
    state.prevStreetAggressorId =
      typeof state.lastAggressorId === "number" ? state.lastAggressorId : -1;

    for (const p of state.players) {
      p.bet = 0;
      p.acted = false;
      p.raiseLocked = false;
      if (!p.folded && !p.allIn) p.actionText = "";
    }
    state.currentBet = 0;
    state.minRaise = BB;

    const alive = activePlayers();
    if (alive.length <= 1) {
      finishByFold(alive[0]);
      return;
    }

    state.busy = true;
    state.turnIndex = -1;
    renderActions();

    if (state.phase === "preflop") {
      state.phase = "flop";
      state.message = "正在发出翻牌（Flop）…";
      renderBoard();
      await dealBoardCards(3, 520);
    } else if (state.phase === "flop") {
      state.phase = "turn";
      state.message = "正在发出转牌（Turn）…";
      renderBoard();
      await dealBoardCards(1, 600);
    } else if (state.phase === "turn") {
      state.phase = "river";
      state.message = "正在发出河牌（River）…";
      renderBoard();
      await dealBoardCards(1, 600);
    } else if (state.phase === "river") {
      state.busy = false;
      runShowdown();
      return;
    }

    const actors = alive.filter(canAct);
    if (actors.length <= 1) {
      // 全下跑马：自动亮牌并逐街停顿发完剩余公共牌
      state.revealAll = true;
      state.turnIndex = -1;
      state.busy = true;
      state.message = "全下对决 · 亮牌发出剩余公共牌…";
      render();
      await sleep(900);
      await advanceStreet();
      return;
    }

    state.busy = false;
    state.turnIndex = nextSeat(state.dealerIndex, canAct);
    const streetNames = { flop: "翻牌圈 FLOP", turn: "转牌圈 TURN", river: "河牌圈 RIVER" };
    state.message = streetNames[state.phase] || "";
    render();
    scheduleTurn();
  }

  function finishByFold(winner) {
    state.phase = "ended";
    state.turnIndex = -1;
    state.busy = false;
    const won = state.pot;
    winner.chips += won;
    winner.winner = true;
    winner.actionText = `赢得 ${formatMoney(won)}`;
    state.pot = 0;

    if (winner.isHuman) {
      sound() && sound().playWin();
    } else {
      say(winner, "win");
      sound() && sound().playChip(200);
    }

    state.message = `其余玩家均已弃牌，${winner.name} 独揽底池 ${formatMoney(won)}！`;
    render();

    warnPlayerBroke();
    saveProgress();
  }

  function runShowdown() {
    const contenders = state ? state.players.filter((p) => !p.folded).map((p) => p.id) : [];
    runShowdownCore();
    recordShowdown(contenders);
  }

  function runShowdownCore() {
    state.phase = "showdown";
    state.revealAll = true;
    state.turnIndex = -1;
    state.busy = false;

    const alive = activePlayers();
    const evalMap = new Map();
    for (const p of alive) {
      const ev = evaluateBest([...p.cards, ...state.board]);
      evalMap.set(p.id, ev);
      p.handName = ev ? ev.name : "";
    }

    // 边池精确分配（支持多人不同筹码全下）
    const levels = [
      ...new Set(state.players.filter((p) => p.totalBet > 0).map((p) => p.totalBet)),
    ].sort((a, b) => a - b);

    // 第一趟：切层并收集可分配池。
    // 「某一层的贡献者全部弃牌」只可能出现在最高的几层（更高层要求 totalBet 更大，
    // 贡献者是这批人的子集，必然也全弃牌），这类钱是死钱，并入最后一个可分配池，
    // 否则会随着 state.pot 清零而凭空消失。
    let prev = 0;
    const tiers = [];
    let dead = 0;

    for (const lv of levels) {
      const slice = lv - prev;
      prev = lv;
      if (slice <= 0) continue;

      const contributors = state.players.filter((p) => p.totalBet >= lv);
      const amount = slice * contributors.length;
      const eligible = contributors.filter((p) => !p.folded);
      if (!eligible.length) {
        dead += amount;
        continue;
      }
      tiers.push({ amount, eligible });
    }

    if (dead > 0) {
      if (tiers.length) {
        tiers[tiers.length - 1].amount += dead;
      } else {
        tiers.push({ amount: dead, eligible: state.players.filter((p) => !p.folded) });
      }
    }

    // 第二趟：逐池比牌，尾差从前到后各补 1，保证每个池全额派出
    const payouts = new Map();
    for (const tier of tiers) {
      let bestScore = -1;
      for (const p of tier.eligible) {
        const sc = evalMap.get(p.id).score;
        if (sc > bestScore) bestScore = sc;
      }
      const tierWinners = tier.eligible.filter((p) => evalMap.get(p.id).score === bestScore);
      const share = Math.floor(tier.amount / tierWinners.length);
      let rem = tier.amount - share * tierWinners.length;

      for (const w of tierWinners) {
        const bonus = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        payouts.set(w.id, (payouts.get(w.id) || 0) + share + bonus);
      }
    }

    const summary = [];
    for (const [id, amount] of payouts.entries()) {
      const p = state.players.find((pl) => pl.id === id);
      p.chips += amount;
      p.winner = true;
      p.actionText = `赢得 ${formatMoney(amount)}`;
      summary.push(`${p.name}（${p.handName}）+${formatMoney(amount)}`);
    }

    // 资金守恒自检：派出总额必须等于底池，不等于就说明切层/死钱逻辑又被改坏了
    let distributed = 0;
    payouts.forEach((amount) => (distributed += amount));
    if (distributed !== state.pot) {
      console.warn("[Hold'em] 边池分配不守恒", distributed, state.pot);
    }

    state.pot = 0;
    state.phase = "ended";

    const humanWon = payouts.has(0);
    if (humanWon) {
      sound() && sound().playWin();
    } else {
      const firstAiWinner = state.players.find((p) => !p.isHuman && p.winner);
      if (firstAiWinner) say(firstAiWinner, "win");
      sound() && sound().playLose();
    }

    state.message = `摊牌结算：${summary.join(" · ")}`;
    render();

    warnPlayerBroke();
    saveProgress();
  }

  /* 动作入口包装：先同步本街计数，再执行原动作，最后记录对手画像（不改动任何 UI / 音效 / 动画） */
  function applyAction(player, action, raiseTo = 0) {
    if (!state || state.busy || !player) return;
    syncStreetState();
    const before = {
      bet: player.bet,
      pot: state.pot,
      currentBet: state.currentBet,
      toCall: Math.max(0, state.currentBet - player.bet),
      phase: state.phase,
    };
    applyActionCore(player, action, raiseTo);
    recordAction(player, action, before);
  }

  /**
   * 重开下注：根据本次加注是否为「完整加注」更新最小加注额，并重置其他玩家的行动权。
   * player       发起加注者
   * target       加注后该玩家实际已投入总额（用于抬高 state.currentBet）
   * raiseBase    本次加注的目标额（用于计算 raiseDiff，与原逻辑一致）
   * alwaysReopen false 时（全下未抬高注额）不做任何改动
   */
  function reopenBetting(player, target, raiseBase = target, alwaysReopen = true) {
    const raiseDiff = raiseBase - state.currentBet;
    const fullRaise = raiseDiff >= state.minRaise;
    if (!alwaysReopen && target <= state.currentBet) return false;
    if (fullRaise) state.minRaise = raiseDiff;
    state.currentBet = Math.max(state.currentBet, target);
    for (const other of state.players) {
      if (other.id !== player.id && !other.folded && !other.allIn) {
        if (fullRaise) other.raiseLocked = false;
        else if (other.acted) other.raiseLocked = true;
        other.acted = false;
      }
    }
    return fullRaise;
  }

  function applyActionCore(player, action, raiseTo = 0) {
    if (!state || state.busy) return;
    hideRaisePanel();
    const toCall = Math.max(0, state.currentBet - player.bet);

    if (action === "fold") {
      player.folded = true;
      player.acted = true;
      player.actionText = "弃牌";
      say(player, "fold");
      sound() && sound().playClick();
    } else if (action === "check") {
      player.acted = true;
      player.actionText = "过牌";
      say(player, "check");
      sound() && sound().playClick();
    } else if (action === "call") {
      const paid = commitChips(player, toCall);
      player.acted = true;
      player.actionText = player.allIn ? `全下 ${formatMoney(player.bet)}` : `跟注 $${paid}`;
      say(player, player.allIn ? "allin" : "call");
      sound() && sound().playChip(paid);
    } else if (action === "raise") {
      const maxTotal = player.bet + player.chips;
      const target = Math.min(maxTotal, Math.max(state.currentBet + state.minRaise, raiseTo));
      const added = target - player.bet;
      commitChips(player, added);
      // 抬注额以 target 计算（与原逻辑一致），当前注额取实际投入总额
      reopenBetting(player, player.bet, target);

      player.acted = true;
      player.actionText = player.allIn ? `全下 ${formatMoney(player.bet)}` : `加注到 ${formatMoney(player.bet)}`;
      say(player, player.allIn ? "allin" : "raise");
      sound() && sound().playChip(added);
    } else if (action === "allin") {
      const added = player.chips;
      commitChips(player, added);
      reopenBetting(player, player.bet, player.bet, false);
      player.acted = true;
      player.actionText = `全下 ${formatMoney(player.bet)}`;
      say(player, "allin");
      sound() && sound().playChip(added);
    }

    const alive = activePlayers();
    if (alive.length <= 1) {
      finishByFold(alive[0]);
      return;
    }

    if (isBettingRoundDone()) {
      state.turnIndex = -1;
      state.busy = true;
      render();
      addTimer(() => {
        if (!state) return;
        state.busy = false;
        runAsync(advanceStreet);
      }, 850);
      return;
    }

    const curIdx = state.players.indexOf(player);
    state.turnIndex = nextSeat(curIdx >= 0 ? curIdx : player.id, canAct);
    render();
    scheduleTurn();
  }

  function scheduleTurn() {
    if (!state || state.turnIndex < 0) return;
    const current = state.players[state.turnIndex];
    if (!current || current.isHuman) return;

    state.busy = true;
    renderActions();
    addTimer(() => {
      if (!state) return;
      state.busy = false;
      decideAI(current);
    }, 760 + Math.random() * 420);
  }

  /* =========================================================
     UI 渲染（原地更新 DOM，避免重绘闪烁与动画重播）
     ========================================================= */
  function cardKey(card, faceUp) {
    return `${faceUp ? "U" : "D"}-${card.suit}${card.label}`;
  }

  function createCardNode(card, faceUp) {
    const slot = document.createElement("div");
    slot.className = "card-slot card-enter";
    slot.dataset.key = cardKey(card, faceUp);

    const inner = document.createElement("div");
    inner.className = "card-inner" + (faceUp ? "" : " is-flipped");

    const front = document.createElement("div");
    front.className = "card-face card-front " + card.color;
    front.innerHTML = `
      <div class="card-corner">
        <span class="card-rank">${card.label}</span>
        <span class="card-suit-small">${card.suit}</span>
      </div>
      <div class="card-center-suit">${card.suit}</div>
      <div class="card-corner bottom">
        <span class="card-rank">${card.label}</span>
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

  function syncCards(container, cards, faceUp) {
    const wantedKeys = cards.map((c) => cardKey(c, faceUp));
    const currentNodes = [...container.children];
    const same =
      currentNodes.length === wantedKeys.length &&
      currentNodes.every((node, i) => node.dataset.key === wantedKeys[i]);
    if (same) return;

    // 若仅是同一张牌从暗牌翻开为明牌，平滑执行 3D 翻牌而非销毁重建
    if (
      currentNodes.length === cards.length &&
      faceUp &&
      currentNodes.every((node, i) => node.dataset.key === cardKey(cards[i], false))
    ) {
      currentNodes.forEach((node, i) => {
        node.dataset.key = wantedKeys[i];
        const inner = node.querySelector(".card-inner");
        if (inner) inner.classList.remove("is-flipped");
      });
      return;
    }

    // 增量追加：逐张发牌时保留已有牌的 DOM 与动画状态，只创建新发出的牌
    if (
      currentNodes.length < cards.length &&
      currentNodes.every((node, i) => node.dataset.key === wantedKeys[i])
    ) {
      for (let i = currentNodes.length; i < cards.length; i++) {
        container.appendChild(createCardNode(cards[i], faceUp));
      }
      return;
    }

    container.innerHTML = "";
    cards.forEach((c) => container.appendChild(createCardNode(c, faceUp)));
  }

  function ensureSeatDom(container, player, posClass) {
    let card = container.querySelector(`[data-seat="${player.id}"]`);
    if (!card) {
      card = document.createElement("div");
      card.className = `seat ${posClass} ${player.isHuman ? "is-player" : ""}`;
      card.dataset.seat = String(player.id);
      card.innerHTML = `
        <div class="dealer-chip">D</div>
        <div class="speech-bubble"></div>
        <div class="seat-top">
          <div class="seat-avatar">${player.avatar}</div>
          <div class="seat-info">
            <div class="seat-name">${player.name}</div>
            <div class="seat-chips"></div>
          </div>
        </div>
        <div class="seat-cards"></div>
        <div class="seat-meta">
          <span class="seat-action"></span>
          <span class="seat-bet"></span>
        </div>
        <div class="seat-handname"></div>
      `;
      container.appendChild(card);
    } else {
      card.className = `seat ${posClass} ${player.isHuman ? "is-player" : ""}`;
    }

    const isTurn = state.turnIndex === player.id && !state.busy;
    card.classList.toggle("active", isTurn);
    card.classList.toggle("folded", player.folded);
    card.classList.toggle("winner", player.winner);

    card.querySelector(".dealer-chip").classList.toggle(
      "show",
      state.handNo > 0 && state.dealerIndex === player.id
    );

    const bubbleEl = card.querySelector(".speech-bubble");
    if (player.bubble) {
      bubbleEl.textContent = player.bubble;
      bubbleEl.classList.add("show");
    } else {
      bubbleEl.classList.remove("show");
    }

    card.querySelector(".seat-chips").textContent = formatMoney(player.chips);
    card.querySelector(".seat-action").textContent = player.actionText;
    card.querySelector(".seat-bet").textContent = player.bet > 0 ? formatMoney(player.bet) : "";

    const handEl = card.querySelector(".seat-handname");
    if (player.handName) {
      handEl.textContent = player.handName;
      handEl.classList.add("show");
    } else {
      handEl.textContent = "";
      handEl.classList.remove("show");
    }

    const showCards = player.isHuman || (state.revealAll && !player.folded);
    syncCards(card.querySelector(".seat-cards"), player.cards, showCards);
  }

  function renderSeats() {
    el.table.classList.toggle("table-6", state.seatCount === 6);
    for (let i = 1; i < state.players.length; i++) {
      ensureSeatDom(el.seatsLayer, state.players[i], `seat-pos-${i}`);
    }
    ensureSeatDom(el.playerSeat, state.players[0], "seat-pos-0");
  }

  function renderBoard() {
    syncCards(el.boardCards, state.board, true);
    el.potValue.textContent = formatMoney(state.pot);
    el.message.textContent = state.message;
  }

  function renderHud() {
    const me = state.players[0];
    const all = [...me.cards, ...state.board];
    let handLabel = "—";
    if (me.folded) {
      handLabel = "已弃牌";
    } else if (all.length >= 5) {
      const ev = evaluateBest(all);
      handLabel = ev ? ev.name : "—";
    } else if (me.cards.length === 2) {
      handLabel = me.cards[0].value === me.cards[1].value ? "口袋对子" : "起手底牌";
    }

    const inHand = state.phase !== "idle" && state.phase !== "ended" && state.phase !== "dealing";
    const toCall = inHand ? Math.max(0, state.currentBet - me.bet) : 0;

    el.hudHand.textContent = handLabel;
    el.hudPot.textContent = formatMoney(state.pot);
    el.hudCall.textContent = inHand ? (toCall === 0 ? "可过牌" : formatMoney(toCall)) : "—";
    el.hudHint.textContent = `盲注 $${SB} / $${BB} · ${state.seatCount}人无限注`;
  }

  function renderActions() {
    const s = state;
    const me = s.players[0];
    const inHand =
      s.phase !== "idle" &&
      s.phase !== "dealing" &&
      s.phase !== "ended" &&
      s.phase !== "showdown";
    const myTurn = inHand && s.turnIndex === 0 && !s.busy && canAct(me);

    el.foldBtn.disabled = !myTurn;
    el.callBtn.disabled = !myTurn;
    el.raiseBtn.disabled = !myTurn;
    el.allinBtn.disabled = !myTurn || me.chips <= 0 || !!me.raiseLocked;

    // 4人桌 / 6人桌切换按钮：仅在开局前未锁定状态下显示，点击开始牌局后彻底隐藏
    const showSeatsBtn = !s.locked && s.handNo === 0 && s.phase === "idle";
    if (el.seatsBtn) {
      el.seatsBtn.classList.toggle("hidden", !showSeatsBtn);
      el.seatsBtn.textContent = s.seatCount === 4 ? "切6人桌" : "切4人桌";
    }

    const showNext = s.phase === "idle" || s.phase === "ended";
    el.nextBtn.classList.toggle("hidden", !showNext);
    el.nextBtn.disabled = s.busy;
    el.nextBtn.textContent = s.handNo === 0 ? "开始牌局" : "下一局";

    if (!myTurn) {
      el.callBtn.textContent = "跟注";
      hideRaisePanel();
      return;
    }

    const toCall = Math.max(0, s.currentBet - me.bet);
    if (toCall === 0) {
      el.callBtn.textContent = "过牌";
    } else if (toCall >= me.chips) {
      el.callBtn.textContent = `跟注全下 ${formatMoney(me.chips)}`;
    } else {
      el.callBtn.textContent = `跟注 ${formatMoney(toCall)}`;
    }

    const minTotal = s.currentBet + s.minRaise;
    const maxTotal = me.bet + me.chips;
    el.raiseBtn.disabled = maxTotal <= s.currentBet || maxTotal < minTotal || !!me.raiseLocked;
  }

  function renderTopBar() {
    if (!window.CasinoShell) return;
    const me = state.players[0];
    window.CasinoShell.setStats(
      "亚瑟筹码",
      formatMoney(me.chips),
      `盲注 · ${state.seatCount}人局`,
      `$${SB} / $${BB}`
    );
  }

  function render() {
    renderSeats();
    renderBoard();
    renderHud();
    renderActions();
    renderTopBar();
  }

  /* =========================================================
     加注滑块面板
     ========================================================= */
  function openRaisePanel() {
    const me = state.players[0];
    const minTotal = Math.min(me.bet + me.chips, state.currentBet + state.minRaise);
    const maxTotal = me.bet + me.chips;
    if (maxTotal <= state.currentBet) return;

    el.raiseSlider.min = String(minTotal);
    el.raiseSlider.max = String(maxTotal);
    el.raiseSlider.step = "10";
    el.raiseSlider.value = String(minTotal);
    el.raiseValue.textContent = formatMoney(minTotal);
    el.raisePanel.classList.remove("hidden");
  }

  function hideRaisePanel() {
    el.raisePanel.classList.add("hidden");
  }

  function bindEvents() {
    if (initialized) return;
    initialized = true;

    el.foldBtn.addEventListener("click", () => applyAction(state.players[0], "fold"));

    el.callBtn.addEventListener("click", () => {
      const me = state.players[0];
      const toCall = Math.max(0, state.currentBet - me.bet);
      applyAction(me, toCall === 0 ? "check" : "call");
    });

    el.raiseBtn.addEventListener("click", () => {
      if (el.raisePanel.classList.contains("hidden")) {
        openRaisePanel();
      } else {
        hideRaisePanel();
      }
    });

    el.allinBtn.addEventListener("click", () => applyAction(state.players[0], "allin"));

    if (el.seatsBtn) {
      el.seatsBtn.addEventListener("click", () => {
        if (!state || state.busy || state.locked) return;
        if (isMobilePortrait()) {
          sound() && sound().playClick();
          window.CasinoShell &&
            window.CasinoShell.toast("六人局不适配手机竖屏，请横屏或使用电脑游玩", 3200);
          return;
        }
        state.seatCount = state.seatCount === 4 ? 6 : 4;
        state.players = buildPlayers(state.seatCount);
        state.dealerIndex = 0;
        state.pot = 0;
        state.board = [];
        state.message = `点击「开始牌局」入座（${state.seatCount}人局） · 盲注 $10 / $20`;
        el.seatsLayer.innerHTML = "";
        el.playerSeat.innerHTML = "";
        sound() && sound().playChip(140);
        render();
        saveProgress();
      });
    }

    el.nextBtn.addEventListener("click", () => runAsync(startHand));

    el.raiseSlider.addEventListener("input", () => {
      el.raiseValue.textContent = formatMoney(Number(el.raiseSlider.value));
    });

    el.raiseQuick.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const minTotal = Number(el.raiseSlider.min);
      const maxTotal = Number(el.raiseSlider.max);
      const frac = btn.dataset.frac;
      let target = minTotal;
      if (frac === "allin") {
        target = maxTotal;
      } else {
        const f = Number(frac);
        target = Math.round((state.currentBet + state.pot * f) / 10) * 10;
      }
      target = Math.max(minTotal, Math.min(maxTotal, target));
      el.raiseSlider.value = String(target);
      el.raiseValue.textContent = formatMoney(target);
    });

    el.raiseCancel.addEventListener("click", hideRaisePanel);

    el.raiseConfirm.addEventListener("click", () => {
      const val = Number(el.raiseSlider.value);
      applyAction(state.players[0], "raise", val);
    });
  }

  function init() {
    bindEvents();
    clearTimers();
    hideRaisePanel();
    el.seatsLayer.innerHTML = "";
    el.boardCards.innerHTML = "";
    el.playerSeat.innerHTML = "";
    state = freshState();
    const saved = loadProgress();
    if (saved) restoreState(saved);
    render();
    saveProgress();
  }

  function destroy() {
    clearTimers();
    hideRaisePanel();
    if (state && state.players) {
      state.players.forEach((p) => clearTimeout(p.bubbleTimer));
    }
    el.seatsLayer.innerHTML = "";
    el.boardCards.innerHTML = "";
    el.playerSeat.innerHTML = "";
    state = null;
  }

  function reset() {
    // 「抢劫」= 清档重来：丢掉旧存档，回到默认 4 人桌 $2,000 并由 init() 重新落盘
    clearProgress();
    destroy();
    init();
    sound() && sound().playShuffle();
  }

  window.HoldemGame = { init, destroy, reset };
})();