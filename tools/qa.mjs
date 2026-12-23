#!/usr/bin/env node
/**
 * 梗圖猜字王：這句我看過 — 題庫契約檢查與 60 秒難度模擬工具
 *
 * 用法：
 *   node tools/qa.mjs                  # 預設讀取 ../phrases.js（不存在則用內建範例並印警告）
 *   node tools/qa.mjs path/to/file.js  # 指定題庫檔案路徑
 *
 * 零外部依賴，僅使用 Node.js 內建模組。
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================================================
// SPEC 契約常數
// ============================================================================

const SCENE_WHITELIST = [
  'cat_table',
  'dog_fire',
  'panda_shock',
  'monkey_think',
  'cow_worker',
  'frog_cry',
  'bear_lie',
  'rabbit_run',
  'pig_money',
  'owl_night',
  'fox_smug',
  'penguin_cold',
  'duck_confuse',
  'hamster_eat',
  'turtle_slow',
  'ghost_float',
];

const CAT_WHITELIST = [
  'work',
  'life',
  'love',
  'money',
  'game',
  'food',
  'emotion',
  'social',
];

const VALID_LEVELS = [1, 2, 3];
const TARGET_LEVEL_RATIO = { 1: 0.4, 2: 0.4, 3: 0.2 };
const MIN_PHRASE_COUNT = 100;
const MIN_SCENE_USAGE = 3;
const MIN_TEXT_LEN = 2;
const WARN_MAX_TEXT_LEN = 18;
const HARD_MAX_TEXT_LEN = 26;
const MIN_BLANKS = 1;
const MAX_BLANKS = 4;

// 標點符號與空白判定（不允許被挖空）
const PUNCT_OR_SPACE_RE = /^[\s\p{P}\p{Z}～＋＝｜<>《》「」『』【】（）〔〕—…·•‧]$/u;
const ID_FORMAT_RE = /^[a-z][a-z0-9_]*$/;

// 7 階稱號（對齊 SPEC 與引擎設計）
const TITLE_NAMES = [
  '梗圖小白', // 1階
  '路人甲',   // 2階
  '吃瓜群眾', // 3階
  '梗圖熟手', // 4階
  '迷因獵人', // 5階
  '梗王候補', // 6階
  '梗圖之王', // 7階
];

// ============================================================================
// 內建範例題庫（當 ../phrases.js 尚未存在時使用）
// ============================================================================

const BUILTIN_SAMPLE_PHRASES = [
  { id: 'wo_tai_nan_le', text: '我太難了', blanks: [2], scene: 'frog_cry', level: 1, cat: 'emotion', hint: '生活壓力大到只想嘆氣的口頭禪', note: '萬用哀號，遇事不順直接喊就對了' },
  { id: 'zhen_xiang', text: '真香', blanks: [1], scene: 'hamster_eat', level: 1, cat: 'food', hint: '嘴上說不要，身體卻很誠實的打臉名言', note: '從堅決拒絕到徹底愛上的經典反轉' },
  { id: 'tang_ping', text: '我要躺平', blanks: [2, 3], scene: 'bear_lie', level: 1, cat: 'life', hint: '決定放棄努力、順其自然的佛系宣言', note: '不拚了，先休息再說' },
  { id: 'po_fang_le', text: '我破防了', blanks: [1, 2], scene: 'panda_shock', level: 1, cat: 'emotion', hint: '心理承受不住、瞬間被戳中痛點時用', note: '原本是遊戲術語，現在泛指心態崩了' },
  { id: 'ni_li_mao_ma', text: '你禮貌嗎', blanks: [1, 2], scene: 'cat_table', level: 1, cat: 'social', hint: '對方講話太直白時吐槽用的反問句', note: '幽默控訴對方沒給台階下' },
  { id: 'qian_bao_zai_ku', text: '錢包在哭', blanks: [0, 3], scene: 'pig_money', level: 1, cat: 'money', hint: '衝動消費後看著餘額心痛的形容', note: '月底看到帳單的真實寫照' },
  { id: 'xian_bu_yao', text: '先不要', blanks: [0, 2], scene: 'rabbit_run', level: 1, cat: 'social', hint: '遇到麻煩或尷尬提案時的委婉拒絕', note: '比直接說不行多了一點求饒喜感' },
  { id: 'ban_wei_tai_zhong', text: '班味太重', blanks: [0, 1], scene: 'cow_worker', level: 2, cat: 'work', hint: '一眼就能看出剛從職場疲憊下線的氣息', note: '連休假都揮之不去的社畜疲態' },
  { id: 'yun_chuan_le', text: '我又暈船了', blanks: [2, 3], scene: 'duck_confuse', level: 2, cat: 'love', hint: '曖昧時太快動心、明知不該卻陷進去的狀態', note: '朋友勸也勸不醒的戀愛腦時刻' },
  { id: 'zhen_nai_xu_ming', text: '珍奶續命', blanks: [2, 3], scene: 'dog_fire', level: 2, cat: 'food', hint: '下午累到不行，全靠這杯手搖飲撐過去', note: '台灣上班族的日常能量補給' },
  { id: 'chou_ka_bao_di', text: '抽卡吃保底', blanks: [3, 4], scene: 'penguin_cold', level: 2, cat: 'game', hint: '手遊運氣極差，每次都要湊滿次數才中大獎', note: '非洲玩家最熟悉的心碎機制' },
  { id: 'zhou_yi_zheng_hou_qun', text: '週一症候群', blanks: [0, 1], scene: 'ghost_float', level: 2, cat: 'work', hint: '休假結束後開工前夕的集體憂鬱感', note: '從禮拜天晚上就開始發作' },
  { id: 'ao_ye_guan_jun', text: '追劇追到天亮', blanks: [4, 5], scene: 'owl_night', level: 2, cat: 'life', hint: '說好看完這集就睡，結果窗外都已經清晨了', note: '每次都騙自己再看五分鐘' },
  { id: 'wo_carry_quan_chang', text: '這局我凱瑞', blanks: [3, 4], scene: 'fox_smug', level: 2, cat: 'game', hint: '團戰靠一己之力把隊友全部帶飛的霸氣台詞', note: '源自英文 carry，代表全場最強輸出' },
  { id: 'xiao_chou_shi_wo', text: '小丑竟是我自己', blanks: [0, 1, 2], scene: 'monkey_think', level: 3, cat: 'emotion', hint: '以為別人在演戲，結果最傻的原來是本人', note: '自我調侃誤判局勢時的經典金句' },
  { id: 'jiu_cai_zi_wo_xiu_yang', text: '韭菜的自我修養', blanks: [0, 1, 5, 6], scene: 'turtle_slow', level: 3, cat: 'money', hint: '散戶進場屢買屢套卻依然淡定面對的調侃', note: '股市虧錢後的最高境界是幽默看待' },
  { id: 'da_shou_zhen_han', text: '我看不懂但我大受震撼', blanks: [6, 7, 8, 9], scene: 'panda_shock', level: 3, cat: 'social', hint: '面對完全無法理解的奇景時假裝有深度的評價', note: '其實就是滿頭問號的禮貌版說法' },
  { id: 'lao_ban_hua_da_bing', text: '老闆畫的餅吃飽了', blanks: [2, 4, 6], scene: 'cow_worker', level: 3, cat: 'work', hint: '形容主管只會開空頭支票卻從不加薪的吐槽', note: '口頭承諾再多也不能拿去繳房租' },
];

// ============================================================================
// 載入 phrases.js
// ============================================================================

function loadPhrases(targetPath) {
  if (!fs.existsSync(targetPath)) {
    return {
      phrases: BUILTIN_SAMPLE_PHRASES,
      usingFallback: true,
      sourceLabel: `內建範例 (${BUILTIN_SAMPLE_PHRASES.length} 題)`,
    };
  }

  const code = fs.readFileSync(targetPath, 'utf8');
  const windowObj = {};
  const sandbox = { window: windowObj, globalThis: windowObj };
  try {
    vm.runInNewContext(code, sandbox, { filename: targetPath, timeout: 2000 });
  } catch (err) {
    throw new Error(`解析 ${targetPath} 失敗：${err.message}`);
  }

  const phrases = sandbox.window.PHRASES ?? sandbox.PHRASES;
  if (!Array.isArray(phrases)) {
    throw new Error(`${targetPath} 未定義陣列 window.PHRASES`);
  }

  return {
    phrases,
    usingFallback: false,
    sourceLabel: targetPath,
  };
}

// ============================================================================
// 契約檢查
// ============================================================================

function validatePhrases(phrases, { usingFallback }) {
  const errors = [];
  const warnings = [];

  const sceneSet = new Set(SCENE_WHITELIST);
  const catSet = new Set(CAT_WHITELIST);
  const levelSet = new Set(VALID_LEVELS);

  const seenIds = new Map();
  const seenTexts = new Map();

  const levelCounts = { 1: 0, 2: 0, 3: 0, invalid: 0 };
  const catCounts = Object.fromEntries(CAT_WHITELIST.map((c) => [c, 0]));
  const unknownCats = new Map();
  const sceneCounts = Object.fromEntries(SCENE_WHITELIST.map((s) => [s, 0]));
  const unknownScenes = new Map();

  const textLengths = [];
  const blankCounts = [];
  const hintLeaks = [];

  if (!Array.isArray(phrases) || phrases.length === 0) {
    errors.push('題庫不是非空陣列');
    return {
      errors,
      warnings,
      stats: null,
    };
  }

  if (phrases.length < MIN_PHRASE_COUNT) {
    const msg = `題庫總數 ${phrases.length} 題，低於 SPEC 要求的至少 ${MIN_PHRASE_COUNT} 題`;
    if (usingFallback) {
      warnings.push(`${msg}（目前為內建範例模式）`);
    } else {
      errors.push(msg);
    }
  }

  phrases.forEach((item, idx) => {
    const tag = `#${idx + 1}${item && typeof item.id === 'string' ? ` (${item.id})` : ''}`;
    if (!item || typeof item !== 'object') {
      errors.push(`${tag}: 項目不是物件`);
      return;
    }

    // 1. id 檢查
    if (typeof item.id !== 'string' || item.id.trim() === '') {
      errors.push(`${tag}: 缺少合法 id`);
    } else {
      if (!ID_FORMAT_RE.test(item.id)) {
        warnings.push(`${tag}: id 格式建議為英文小寫與底線 (${ID_FORMAT_RE})`);
      }
      if (seenIds.has(item.id)) {
        errors.push(`${tag}: id 重複（首次出現於 #${seenIds.get(item.id) + 1}）`);
      } else {
        seenIds.set(item.id, idx);
      }
    }

    // 2. text 檢查
    let chars = [];
    if (typeof item.text !== 'string' || item.text.trim() === '') {
      errors.push(`${tag}: text 為空或非字串`);
    } else {
      chars = [...item.text];
      textLengths.push(chars.length);

      if (chars.length < MIN_TEXT_LEN) {
        errors.push(`${tag}: text 長度過短（${chars.length} 字，至少 ${MIN_TEXT_LEN} 字）`);
      } else if (chars.length > HARD_MAX_TEXT_LEN) {
        errors.push(`${tag}: text 過長（${chars.length} 字，超過手機卡片上限 ${HARD_MAX_TEXT_LEN} 字）`);
      } else if (chars.length > WARN_MAX_TEXT_LEN) {
        warnings.push(`${tag}: text 較長（${chars.length} 字，超過建議 ${WARN_MAX_TEXT_LEN} 字，請確認 390px 版面不換行爆版）`);
      }

      const normText = item.text.trim();
      if (seenTexts.has(normText)) {
        warnings.push(`${tag}: text 與 #${seenTexts.get(normText) + 1} 完全重複：「${normText}」`);
      } else {
        seenTexts.set(normText, idx);
      }
    }

    // 3. blanks 檢查
    const blankChars = [];
    if (!Array.isArray(item.blanks) || item.blanks.length === 0) {
      errors.push(`${tag}: blanks 必須為非空陣列`);
    } else {
      blankCounts.push(item.blanks.length);
      if (item.blanks.length < MIN_BLANKS || item.blanks.length > MAX_BLANKS) {
        errors.push(`${tag}: blanks 數量為 ${item.blanks.length}，超出 SPEC 範圍 ${MIN_BLANKS}-${MAX_BLANKS}`);
      }
      if (chars.length > 0 && item.blanks.length >= chars.length) {
        warnings.push(`${tag}: blanks 挖掉全部字元（${item.blanks.length}/${chars.length}），缺乏上下文提示`);
      }

      const blankIndexSet = new Set();
      let prevIdx = -1;
      let isUnsorted = false;

      for (const b of item.blanks) {
        if (!Number.isInteger(b)) {
          errors.push(`${tag}: blanks 含非整數索引 (${String(b)})`);
          continue;
        }
        if (b < 0 || b >= chars.length) {
          errors.push(`${tag}: blanks 索引 ${b} 超出 text 範圍 [0..${chars.length - 1}]（text="${item.text}"）`);
          continue;
        }
        if (blankIndexSet.has(b)) {
          errors.push(`${tag}: blanks 索引 ${b} 重複`);
          continue;
        }
        blankIndexSet.add(b);
        if (b < prevIdx) isUnsorted = true;
        prevIdx = b;

        const ch = chars[b];
        if (PUNCT_OR_SPACE_RE.test(ch)) {
          errors.push(`${tag}: blanks[${b}] 挖到標點或空白「${ch}」（text="${item.text}"）`);
        } else {
          blankChars.push(ch);
        }
      }

      if (isUnsorted) {
        warnings.push(`${tag}: blanks 索引未由小到大排序 [${item.blanks.join(', ')}]`);
      }
    }

    // 4. level 檢查
    if (!levelSet.has(item.level)) {
      levelCounts.invalid += 1;
      errors.push(`${tag}: level 不合法 (${String(item.level)})，須為 1 | 2 | 3`);
    } else {
      levelCounts[item.level] += 1;
    }

    // 5. scene 白名單檢查
    if (typeof item.scene !== 'string' || !sceneSet.has(item.scene)) {
      const key = String(item.scene);
      unknownScenes.set(key, (unknownScenes.get(key) || 0) + 1);
      errors.push(`${tag}: scene "${key}" 不在 16 種白名單內`);
    } else {
      sceneCounts[item.scene] += 1;
    }

    // 6. cat 白名單檢查
    if (typeof item.cat !== 'string' || !catSet.has(item.cat)) {
      const key = String(item.cat);
      unknownCats.set(key, (unknownCats.get(key) || 0) + 1);
      errors.push(`${tag}: cat "${key}" 不在 8 種白名單內`);
    } else {
      catCounts[item.cat] += 1;
    }

    // 7. hint 非空 + 是否洩漏答案字
    if (typeof item.hint !== 'string' || item.hint.trim() === '') {
      errors.push(`${tag}: hint 不可為空`);
    } else if (blankChars.length > 0) {
      const hintLower = item.hint.toLowerCase();
      const leaked = [...new Set(blankChars.filter((ch) => hintLower.includes(ch.toLowerCase())))];
      if (leaked.length > 0) {
        hintLeaks.push({ id: item.id || tag, leaked, hint: item.hint, text: item.text });
        warnings.push(`${tag}: hint 疑似洩漏答案字 [${leaked.join('、')}] -> hint="${item.hint}"`);
      }
    }

    // 8. note 非空
    if (typeof item.note !== 'string' || item.note.trim() === '') {
      errors.push(`${tag}: note 不可為空`);
    }
  });

  // 整體分佈檢查
  const total = phrases.length;
  for (const lv of VALID_LEVELS) {
    const ratio = levelCounts[lv] / total;
    const diff = Math.abs(ratio - TARGET_LEVEL_RATIO[lv]);
    if (total >= 30 && diff > 0.12) {
      warnings.push(
        `level ${lv} 佔比 ${(ratio * 100).toFixed(1)}%（${levelCounts[lv]}/${total}），偏離目標 ${(TARGET_LEVEL_RATIO[lv] * 100).toFixed(0)}% 超過 12%`
      );
    }
  }

  for (const scene of SCENE_WHITELIST) {
    if (sceneCounts[scene] === 0) {
      warnings.push(`scene "${scene}" 完全未使用 (0 題)`);
    } else if (!usingFallback && sceneCounts[scene] < MIN_SCENE_USAGE) {
      warnings.push(`scene "${scene}" 僅使用 ${sceneCounts[scene]} 次，低於建議至少 ${MIN_SCENE_USAGE} 次`);
    }
  }

  for (const cat of CAT_WHITELIST) {
    if (catCounts[cat] === 0) {
      warnings.push(`cat "${cat}" 完全未使用 (0 題)`);
    } else if (total >= 30 && catCounts[cat] / total > 0.3) {
      warnings.push(`cat "${cat}" 佔比 ${((catCounts[cat] / total) * 100).toFixed(1)}% 過高（建議分散）`);
    }
  }

  const sortedLens = [...textLengths].sort((a, b) => a - b);
  const avgLen = textLengths.length ? textLengths.reduce((s, n) => s + n, 0) / textLengths.length : 0;
  const avgBlanks = blankCounts.length ? blankCounts.reduce((s, n) => s + n, 0) / blankCounts.length : 0;

  return {
    errors,
    warnings,
    stats: {
      total,
      levelCounts,
      catCounts,
      unknownCats,
      sceneCounts,
      unknownScenes,
      textLen: {
        min: sortedLens[0] ?? 0,
        median: percentile(sortedLens, 50),
        avg: avgLen,
        max: sortedLens[sortedLens.length - 1] ?? 0,
      },
      avgBlanks,
      hintLeakCount: hintLeaks.length,
    },
  };
}

// ============================================================================
// 數學 / PRNG 工具
// ============================================================================

function createRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng, mean, std) {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * std;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function percentile(sortedAsc, p) {
  if (!sortedAsc.length) return 0;
  const idx = (p / 100) * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

// ============================================================================
// 60 秒單局難度與計分模擬
// ============================================================================

/**
 * 難度進程（對齊 SPEC 與引擎設計）：
 *   答對 0-4 題 -> level 1
 *   答對 5-9 題 -> level 1 / 2 混合
 *   答對 10+ 題 -> level 2 / 3 混合
 */
function pickQuestionLevel(correctCount, availableLevels, rng) {
  let candidates;
  if (correctCount < 5) {
    candidates = [1];
  } else if (correctCount < 10) {
    candidates = [1, 2];
  } else {
    candidates = [2, 3];
  }
  const filtered = candidates.filter((lv) => availableLevels.has(lv));
  if (filtered.length === 0) {
    const all = [...availableLevels];
    return all.length ? all[Math.floor(rng() * all.length)] : 1;
  }
  return filtered[Math.floor(rng() * filtered.length)];
}

/**
 * SPEC 計分公式：
 *   基礎 100
 * + 剩餘時間獎勵：該題用時越短越高，上限 +100 -> clamp(round((10 - solveTime) * 10), 0, 100)
 * + 連擊獎勵：min(100, combo * 10)
 * × level 加成：level1 x1 / level2 x1.5 / level3 x2（四捨五入）
 */
function calcQuestionScore(solveTimeSec, combo, level) {
  const base = 100;
  const speedBonus = Math.round(clamp((10 - solveTimeSec) * 10, 0, 100));
  const comboBonus = Math.min(100, combo * 10);
  const mult = level === 1 ? 1 : level === 2 ? 1.5 : 2;
  return Math.round((base + speedBonus + comboBonus) * mult);
}

const PLAYER_PROFILES = [
  {
    key: 'novice',
    name: '新手',
    meanTimeSec: 12.0,
    accuracy: 0.60,
    directSkipProb: 0.08, // 遇到完全看不懂的題直接按跳過（扣 5 秒）
    retryTimeRatio: 0.45, // 答錯退回錯字後的二次作答用時比例
    retryAccBoost: 0.20,  // 保留答對格後二次作答答對率提升
    wrongSkipAfterRetry: true,
  },
  {
    key: 'skilled',
    name: '熟手',
    meanTimeSec: 6.0,
    accuracy: 0.85,
    directSkipProb: 0.04,
    retryTimeRatio: 0.45,
    retryAccBoost: 0.10,
    wrongSkipAfterRetry: true,
  },
  {
    key: 'pro',
    name: '高手',
    meanTimeSec: 3.5,
    accuracy: 0.95,
    directSkipProb: 0.01,
    retryTimeRatio: 0.45,
    retryAccBoost: 0.03,
    wrongSkipAfterRetry: true,
  },
];

const SIM_ROUNDS = 3000;
const GAME_DURATION_SEC = 60;
const WRONG_PENALTY_SEC = 3;
const SKIP_PENALTY_SEC = 5;
const CORRECT_TRANSITION_SEC = 0.6; // 答對彈窗/換題過場體感時間

function simulateOneGame(profile, availableLevels, rng) {
  let timeLeft = GAME_DURATION_SEC;
  let score = 0;
  let correct = 0;
  let combo = 0;
  let maxCombo = 0;
  let wrongs = 0;
  let skips = 0;

  while (timeLeft > 0) {
    const level = pickQuestionLevel(correct, availableLevels, rng);

    // 策略 1：看題後直接跳過（簡化策略：思考 35% 平均時間後決定跳過，扣 5 秒，連擊歸零）
    if (rng() < profile.directSkipProb) {
      const thinkTime = clamp(
        sampleNormal(rng, profile.meanTimeSec * 0.35, profile.meanTimeSec * 0.1),
        0.8,
        profile.meanTimeSec * 0.7
      );
      timeLeft -= thinkTime + SKIP_PENALTY_SEC;
      if (timeLeft <= 0) break;
      combo = 0;
      skips += 1;
      continue;
    }

    // 策略 2：正常作答
    const attemptTime = clamp(
      sampleNormal(rng, profile.meanTimeSec, profile.meanTimeSec * 0.18),
      profile.meanTimeSec * 0.55,
      profile.meanTimeSec * 1.6
    );
    timeLeft -= attemptTime;
    if (timeLeft <= 0) break;

    if (rng() < profile.accuracy) {
      correct += 1;
      combo += 1;
      if (combo > maxCombo) maxCombo = combo;
      score += calcQuestionScore(attemptTime, combo, level);
      timeLeft -= CORRECT_TRANSITION_SEC;
      continue;
    }

    // 答錯：扣 3 秒、連擊歸零，錯字退回重試一次
    wrongs += 1;
    combo = 0;
    timeLeft -= WRONG_PENALTY_SEC;
    if (timeLeft <= 0) break;

    const retryTime = clamp(
      sampleNormal(
        rng,
        profile.meanTimeSec * profile.retryTimeRatio,
        profile.meanTimeSec * 0.1
      ),
      1.0,
      profile.meanTimeSec * 0.9
    );
    timeLeft -= retryTime;
    if (timeLeft <= 0) break;

    const retryAcc = Math.min(0.98, profile.accuracy + profile.retryAccBoost);
    if (rng() < retryAcc) {
      correct += 1;
      combo += 1;
      if (combo > maxCombo) maxCombo = combo;
      // 整題總用時含第一次作答 + 修正時間
      score += calcQuestionScore(attemptTime + retryTime, combo, level);
      timeLeft -= CORRECT_TRANSITION_SEC;
    } else {
      // 二次仍錯：再扣 3 秒或乾脆跳過（扣 5 秒）換下一題避免卡死
      wrongs += 1;
      combo = 0;
      if (profile.wrongSkipAfterRetry) {
        skips += 1;
        timeLeft -= SKIP_PENALTY_SEC;
      } else {
        timeLeft -= WRONG_PENALTY_SEC;
      }
    }
  }

  return { score, correct, maxCombo, wrongs, skips };
}

function runSimulations(phrases) {
  const availableLevels = new Set(
    phrases.map((p) => p?.level).filter((lv) => VALID_LEVELS.includes(lv))
  );
  if (availableLevels.size === 0) {
    availableLevels.add(1);
    availableLevels.add(2);
    availableLevels.add(3);
  }

  const rng = createRng(20261224);
  const results = {};

  for (const profile of PLAYER_PROFILES) {
    const scores = [];
    const corrects = [];
    const maxCombos = [];
    let totalWrongs = 0;
    let totalSkips = 0;

    for (let i = 0; i < SIM_ROUNDS; i++) {
      const r = simulateOneGame(profile, availableLevels, rng);
      scores.push(r.score);
      corrects.push(r.correct);
      maxCombos.push(r.maxCombo);
      totalWrongs += r.wrongs;
      totalSkips += r.skips;
    }

    scores.sort((a, b) => a - b);
    corrects.sort((a, b) => a - b);
    maxCombos.sort((a, b) => a - b);

    results[profile.key] = {
      profile,
      scores,
      corrects,
      summary: {
        correctP50: percentile(corrects, 50),
        correctP90: percentile(corrects, 90),
        correctMean: corrects.reduce((s, n) => s + n, 0) / SIM_ROUNDS,
        scoreP10: percentile(scores, 10),
        scoreP50: percentile(scores, 50),
        scoreP90: percentile(scores, 90),
        scoreP95: percentile(scores, 95),
        scoreMean: scores.reduce((s, n) => s + n, 0) / SIM_ROUNDS,
        maxComboP50: percentile(maxCombos, 50),
        avgWrongs: totalWrongs / SIM_ROUNDS,
        avgSkips: totalSkips / SIM_ROUNDS,
      },
    };
  }

  return results;
}

function roundToStep(value, step) {
  return Math.max(step, Math.round(value / step) * step);
}

/**
 * 依據三類玩家分數分佈自動計算建議稱號門檻（7 階）：
 *   目標：新手主要落 2-3 階、熟手主要落 4-5 階、高手才摸到 7 階（最高階）
 */
function buildRecommendedThresholds(simResults) {
  const novice = simResults.novice.summary;
  const skilled = simResults.skilled.summary;
  const pro = simResults.pro.summary;

  // 以 50 / 100 為單位取整，兼顧手感與門檻遞增清晰度
  const t1 = 0;
  const t2 = roundToStep(novice.scoreP10 + (novice.scoreP50 - novice.scoreP10) * 0.2, 50);
  const t3 = roundToStep(Math.max(t2 + 150, novice.scoreP50 + (novice.scoreP90 - novice.scoreP50) * 0.35), 50);
  const t4 = roundToStep(Math.max(t3 + 300, Math.max(novice.scoreP90 * 1.4, skilled.scoreP10 * 0.95)), 100);
  const t5 = roundToStep(Math.max(t4 + 500, skilled.scoreP50 + (skilled.scoreP90 - skilled.scoreP50) * 0.35), 100);
  const t6 = roundToStep(Math.max(t5 + 700, Math.max(skilled.scoreP95 * 1.2, pro.scoreP10 * 0.9)), 100);
  const t7 = roundToStep(Math.max(t6 + 800, pro.scoreP50 * 1.04), 100);

  const minScores = [t1, t2, t3, t4, t5, t6, t7];
  return TITLE_NAMES.map((title, i) => ({
    tier: i + 1,
    title,
    minScore: minScores[i],
  }));
}

function getTierIndex(score, thresholds) {
  let idx = 0;
  for (let i = 0; i < thresholds.length; i++) {
    if (score >= thresholds[i].minScore) idx = i;
  }
  return idx;
}

// ============================================================================
// 報告輸出
// ============================================================================

function padEndDisplay(str, targetWidth) {
  let width = 0;
  for (const ch of str) {
    width += ch.charCodeAt(0) > 255 ? 2 : 1;
  }
  return str + ' '.repeat(Math.max(0, targetWidth - width));
}

function printReport({ sourceLabel, usingFallback, validation, simResults, thresholds }) {
  const { errors, warnings, stats } = validation;

  console.log('========================================================================');
  console.log(' 梗圖猜字王：這句我看過 — QA 契約檢查與難度模擬報告');
  console.log('========================================================================');
  console.log(`題庫來源：${sourceLabel}`);
  if (usingFallback) {
    console.log('[WARN] 找不到 ../phrases.js，已改用內建範例題庫執行驗證與模擬！');
  }
  console.log('');

  console.log('--- 1. 題庫契約檢查摘要 ---');
  if (stats) {
    console.log(`總題數：${stats.total} 題（SPEC 要求 >= ${MIN_PHRASE_COUNT}）`);
    console.log(
      `text 長度：min=${stats.textLen.min} / median=${stats.textLen.median.toFixed(1)} / avg=${stats.textLen.avg.toFixed(1)} / max=${stats.textLen.max} 字`
    );
    console.log(`平均挖空字數：${stats.avgBlanks.toFixed(2)} 字/題`);
    console.log(`hint 洩漏答案字題數：${stats.hintLeakCount} 題`);
    console.log('');

    console.log('Level 分佈（目標約 40% / 40% / 20%）：');
    for (const lv of VALID_LEVELS) {
      const c = stats.levelCounts[lv];
      const pct = ((c / stats.total) * 100).toFixed(1).padStart(5);
      console.log(`  Level ${lv}: ${String(c).padStart(3)} 題 (${pct}%)`);
    }
    if (stats.levelCounts.invalid > 0) {
      console.log(`  無效 Level: ${stats.levelCounts.invalid} 題`);
    }
    console.log('');

    console.log('Category 分佈（8 種白名單）：');
    const catLine = CAT_WHITELIST.map((c) => `${c}:${stats.catCounts[c]}`).join(' | ');
    console.log(`  ${catLine}`);
    console.log('');

    console.log('Scene 分佈（16 種白名單，建議每種 >= 3 題）：');
    for (let i = 0; i < SCENE_WHITELIST.length; i += 4) {
      const chunk = SCENE_WHITELIST.slice(i, i + 4)
        .map((s) => `${s.padEnd(13)}:${String(stats.sceneCounts[s]).padStart(2)}`)
        .join('  ');
      console.log(`  ${chunk}`);
    }
  }

  console.log('');
  console.log(`檢查結果：${errors.length} 項錯誤 (ERROR)，${warnings.length} 項警告 (WARN)`);
  if (errors.length > 0) {
    console.log('\n[ERROR 清單]');
    errors.forEach((e, i) => console.log(`  ${i + 1}. ${e}`));
  }
  if (warnings.length > 0) {
    console.log('\n[WARN 清單]');
    warnings.forEach((w, i) => console.log(`  ${i + 1}. ${w}`));
  }

  console.log('');
  console.log(`--- 2. 60 秒單局難度與計分模擬（各 ${SIM_ROUNDS} 局） ---`);
  console.log(
    '計分假設：每題 100 + 速答獎勵 clamp((10-用時)*10, 0..100) + 連擊獎勵 min(100, combo*10)，再乘 level 加成 (1 / 1.5 / 2)'
  );
  console.log(
    `懲罰與過場：答錯 -${WRONG_PENALTY_SEC}s（連擊歸零，退回錯字重試 1 次，再錯則跳過）、跳過 -${SKIP_PENALTY_SEC}s（連擊歸零）、答對換題 ${CORRECT_TRANSITION_SEC}s`
  );
  console.log('');
  console.log(
    `${padEndDisplay('玩家類型', 10)} | ${padEndDisplay('答對 P50', 9)} | ${padEndDisplay('答對 P90', 9)} | ${padEndDisplay('分數 P50', 10)} | ${padEndDisplay('分數 P90', 10)} | ${padEndDisplay('平均錯/跳', 11)} | 最高連擊P50`
  );
  console.log('-'.repeat(84));

  for (const profile of PLAYER_PROFILES) {
    const s = simResults[profile.key].summary;
    const label = `${profile.name}`;
    const errSkip = `${s.avgWrongs.toFixed(1)}/${s.avgSkips.toFixed(1)}`;
    console.log(
      `${padEndDisplay(label, 10)} | ${String(s.correctP50.toFixed(1)).padStart(9)} | ${String(s.correctP90.toFixed(1)).padStart(9)} | ${String(Math.round(s.scoreP50)).padStart(10)} | ${String(Math.round(s.scoreP90)).padStart(10)} | ${errSkip.padStart(11)} | ${String(Math.round(s.maxComboP50)).padStart(6)}`
    );
  }

  console.log('');
  console.log('--- 3. 建議稱號門檻（7 階）與落點驗證 ---');
  console.log(
    `${padEndDisplay('階級', 6)} | ${padEndDisplay('稱號', 12)} | ${padEndDisplay('建議門檻', 10)} | ${padEndDisplay('新手佔比', 9)} | ${padEndDisplay('熟手佔比', 9)} | 高手佔比`
  );
  console.log('-'.repeat(68));

  const tierDist = {};
  for (const profile of PLAYER_PROFILES) {
    const counts = new Array(thresholds.length).fill(0);
    for (const sc of simResults[profile.key].scores) {
      counts[getTierIndex(sc, thresholds)] += 1;
    }
    tierDist[profile.key] = counts.map((c) => (c / SIM_ROUNDS) * 100);
  }

  thresholds.forEach((t, i) => {
    const nPct = `${tierDist.novice[i].toFixed(1)}%`.padStart(9);
    const sPct = `${tierDist.skilled[i].toFixed(1)}%`.padStart(9);
    const pPct = `${tierDist.pro[i].toFixed(1)}%`.padStart(9);
    console.log(
      `${padEndDisplay(`${t.tier}階`, 6)} | ${padEndDisplay(t.title, 12)} | ${(`${t.minScore}+`).padStart(10)} | ${nPct} | ${sPct} | ${pPct}`
    );
  });

  const novice23 = tierDist.novice[1] + tierDist.novice[2];
  const skilled45 = tierDist.skilled[3] + tierDist.skilled[4];
  const skilled7 = tierDist.skilled[6];
  const pro7 = tierDist.pro[6];

  console.log('');
  console.log('門檻目標驗證：');
  console.log(`  - 新手落 2-3 階比例：${novice23.toFixed(1)}%`);
  console.log(`  - 熟手落 4-5 階比例：${skilled45.toFixed(1)}%`);
  console.log(`  - 熟手摸到 7 階比例：${skilled7.toFixed(1)}%（應接近 0%）`);
  console.log(`  - 高手摸到 7 階比例：${pro7.toFixed(1)}%（具挑戰性但可達成）`);
  console.log('========================================================================');
}

// ============================================================================
// 主程式
// ============================================================================

function main() {
  const cliArg = process.argv[2];
  const targetPath = cliArg
    ? path.resolve(process.cwd(), cliArg)
    : path.resolve(__dirname, '../phrases.js');

  let loaded;
  try {
    loaded = loadPhrases(targetPath);
  } catch (err) {
    console.error(`[FATAL] ${err.message}`);
    process.exit(1);
  }

  const validation = validatePhrases(loaded.phrases, {
    usingFallback: loaded.usingFallback,
  });
  const simResults = runSimulations(loaded.phrases);
  const thresholds = buildRecommendedThresholds(simResults);

  printReport({
    sourceLabel: loaded.sourceLabel,
    usingFallback: loaded.usingFallback,
    validation,
    simResults,
    thresholds,
  });

  if (validation.errors.length > 0) {
    process.exitCode = 1;
  }
}

main();
