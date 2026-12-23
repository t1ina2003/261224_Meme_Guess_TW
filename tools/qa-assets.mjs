#!/usr/bin/env node
/**
 * 梗圖猜字王：這句我看過 — v2 美術資產 QA 檢查工具
 *
 * 檢查項目：
 *   1. 16 個白名單 scene id 皆有對應 assets/<id>.webp
 *   2. 目錄內無任何多餘檔案或子目錄
 *   3. 每個檔案皆為合法 WebP（驗證 RIFF/WEBP 容器標頭與檔案長度一致性）
 *   4. 精確解析 VP8（有損）、VP8L（無損）、VP8X（擴展）標頭取得寬高，檢查合理範圍與一致性
 *   5. 單張檔案大小 < 80 KB（81,920 bytes）
 *   6. 全部資產總量 < 1 MB（1,048,576 bytes）
 *
 * 用法：
 *   node tools/qa-assets.mjs              # 預設檢查 ../assets
 *   node tools/qa-assets.mjs path/to/dir  # 指定資產目錄
 *
 * 零外部依賴，僅使用 Node.js 內建模組。失敗時以 exit code 1 結束。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================================================
// 契約常數（對齊 SPEC 與 tools/qa.mjs）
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

const MAX_FILE_BYTES = 80 * 1024;       // 80 KiB (81,920 bytes)
const MAX_TOTAL_BYTES = 1024 * 1024;    // 1 MiB (1,048,576 bytes)
const MIN_DIMENSION_PX = 256;           // 最低合理解析度（避免模糊縮圖）
const MAX_DIMENSION_PX = 2048;          // 最高合理解析度（避免過度肥大）

// ============================================================================
// WebP 標頭解析（RFC 9649：支援 VP8 / VP8L / VP8X）
// ============================================================================

/**
 * 解析 WebP 二進位標頭，回傳格式類型與精確寬高。
 * @param {Buffer} buf
 * @returns {{ ok: true, format: 'VP8'|'VP8L'|'VP8X', width: number, height: number, riffSize: number } | { ok: false, reason: string }}
 */
function parseWebpHeader(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 20) {
    return { ok: false, reason: `檔案過小（僅 ${buf?.length ?? 0} bytes，不足 WebP 最小標頭長度）` };
  }

  const riff = buf.subarray(0, 4).toString('ascii');
  if (riff !== 'RIFF') {
    return { ok: false, reason: `檔頭不是 RIFF（實際為 "${riff}"）` };
  }

  const riffSize = buf.readUInt32LE(4);
  const webp = buf.subarray(8, 12).toString('ascii');
  if (webp !== 'WEBP') {
    return { ok: false, reason: `容器類型不是 WEBP（實際為 "${webp}"）` };
  }

  // RIFF chunk size 應等於 fileSize - 8（若奇數位元組補零，檔案可能為 riffSize + 8 或 +9）
  if (riffSize + 8 > buf.length) {
    return {
      ok: false,
      reason: `檔案疑遭截斷（RIFF 宣告大小 ${riffSize + 8} bytes，實際僅 ${buf.length} bytes）`,
    };
  }
  if (riffSize + 9 < buf.length) {
    return {
      ok: false,
      reason: `RIFF 大小與實際檔長不符（RIFF 宣告 ${riffSize + 8} bytes，實際 ${buf.length} bytes）`,
    };
  }

  const fourcc = buf.subarray(12, 16).toString('ascii');
  const chunkSize = buf.readUInt32LE(16);
  if (20 + chunkSize > buf.length) {
    return {
      ok: false,
      reason: `區塊 "${fourcc.trim()}" 宣告大小 (${chunkSize} bytes) 超出檔案範圍`,
    };
  }

  // 1. VP8（有損格式，Simple File Format）
  if (fourcc === 'VP8 ') {
    if (buf.length < 30 || chunkSize < 10) {
      return { ok: false, reason: 'VP8 區塊長度不足，無法讀取關鍵影格標頭' };
    }
    const frameTag0 = buf[20];
    const isKeyframe = (frameTag0 & 0x01) === 0;
    if (!isKeyframe) {
      return { ok: false, reason: 'VP8 影格不是 keyframe（靜態 WebP 必須為 keyframe）' };
    }
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) {
      return {
        ok: false,
        reason: `VP8 缺少合法起始碼 9d 01 2a（實際為 ${buf.subarray(23, 26).toString('hex')}）`,
      };
    }
    const rawWidth = buf.readUInt16LE(26);
    const rawHeight = buf.readUInt16LE(28);
    const width = rawWidth & 0x3fff;
    const height = rawHeight & 0x3fff;
    if (width <= 0 || height <= 0) {
      return { ok: false, reason: `VP8 寬高不合法 (${width}x${height})` };
    }
    return { ok: true, format: 'VP8', width, height, riffSize };
  }

  // 2. VP8L（無損格式，Simple File Format）
  if (fourcc === 'VP8L') {
    if (buf.length < 25 || chunkSize < 5) {
      return { ok: false, reason: 'VP8L 區塊長度不足，無法讀取無損標頭' };
    }
    if (buf[20] !== 0x2f) {
      return {
        ok: false,
        reason: `VP8L 缺少簽章位元組 0x2f（實際為 0x${buf[20].toString(16).padStart(2, '0')}）`,
      };
    }
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return { ok: true, format: 'VP8L', width, height, riffSize };
  }

  // 3. VP8X（擴展格式，Extended File Format，含動畫/Alpha/ICC/EXIF/XMP）
  if (fourcc === 'VP8X') {
    if (buf.length < 30 || chunkSize < 10) {
      return { ok: false, reason: 'VP8X 區塊長度不足，無法讀取畫布尺寸' };
    }
    const width = (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1;
    const height = (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1;
    return { ok: true, format: 'VP8X', width, height, riffSize };
  }

  return { ok: false, reason: `不支援或不合法的 WebP 主區塊 FourCC："${fourcc}"` };
}

// ============================================================================
// 檢查邏輯
// ============================================================================

function formatKB(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(3)} MB`;
}

function auditAssets(assetsDir) {
  const errors = [];
  const warnings = [];
  const rows = [];

  if (!fs.existsSync(assetsDir)) {
    errors.push(`找不到資產目錄：${assetsDir}`);
    return { errors, warnings, rows, extraEntries: [], totalBytes: 0, dimSummary: new Map() };
  }

  const dirStat = fs.statSync(assetsDir);
  if (!dirStat.isDirectory()) {
    errors.push(`路徑不是目錄：${assetsDir}`);
    return { errors, warnings, rows, extraEntries: [], totalBytes: 0, dimSummary: new Map() };
  }

  const expectedFiles = new Set(SCENE_WHITELIST.map((id) => `${id}.webp`));
  const actualEntries = fs.readdirSync(assetsDir, { withFileTypes: true });
  const extraEntries = [];

  for (const entry of actualEntries) {
    if (!expectedFiles.has(entry.name)) {
      const kind = entry.isDirectory() ? '目錄' : '檔案';
      extraEntries.push(`${entry.name} (${kind})`);
      errors.push(`assets/ 存在多餘${kind}：${entry.name}`);
    }
  }

  let totalBytes = 0;
  const dimSummary = new Map();

  for (const sceneId of SCENE_WHITELIST) {
    const fileName = `${sceneId}.webp`;
    const filePath = path.join(assetsDir, fileName);
    const row = {
      sceneId,
      fileName,
      exists: false,
      bytes: 0,
      format: '-',
      width: null,
      height: null,
      issues: [],
    };

    if (!fs.existsSync(filePath)) {
      const msg = `缺少必要圖檔：${fileName}`;
      row.issues.push(msg);
      errors.push(`[${sceneId}] ${msg}`);
      rows.push(row);
      continue;
    }

    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      const msg = `${fileName} 不是一般檔案`;
      row.issues.push(msg);
      errors.push(`[${sceneId}] ${msg}`);
      rows.push(row);
      continue;
    }

    row.exists = true;
    row.bytes = stat.size;
    totalBytes += stat.size;

    if (stat.size === 0) {
      const msg = '檔案大小為 0 bytes';
      row.issues.push(msg);
      errors.push(`[${sceneId}] ${msg}`);
    } else if (stat.size >= MAX_FILE_BYTES) {
      const msg = `超過單張上限（${formatKB(stat.size)} / ${stat.size} B >= 80 KB）`;
      row.issues.push(msg);
      errors.push(`[${sceneId}] ${msg}`);
    }

    const buf = fs.readFileSync(filePath);
    const parsed = parseWebpHeader(buf);
    if (!parsed.ok) {
      row.issues.push(parsed.reason);
      errors.push(`[${sceneId}] 非合法 WebP：${parsed.reason}`);
    } else {
      row.format = parsed.format;
      row.width = parsed.width;
      row.height = parsed.height;

      const dimKey = `${parsed.width}x${parsed.height}`;
      dimSummary.set(dimKey, (dimSummary.get(dimKey) || 0) + 1);

      if (
        parsed.width < MIN_DIMENSION_PX ||
        parsed.height < MIN_DIMENSION_PX ||
        parsed.width > MAX_DIMENSION_PX ||
        parsed.height > MAX_DIMENSION_PX
      ) {
        const msg = `尺寸 ${dimKey} 超出合理範圍（${MIN_DIMENSION_PX}..${MAX_DIMENSION_PX} px）`;
        row.issues.push(msg);
        errors.push(`[${sceneId}] ${msg}`);
      }
    }

    rows.push(row);
  }

  if (totalBytes >= MAX_TOTAL_BYTES) {
    errors.push(
      `資產總量超標：${formatKB(totalBytes)} (${formatMB(totalBytes)}, ${totalBytes} B) >= 1 MB (${MAX_TOTAL_BYTES} B)`
    );
  }

  if (dimSummary.size > 1) {
    const desc = [...dimSummary.entries()].map(([k, v]) => `${k} (${v}張)`).join('、');
    warnings.push(`各圖尺寸不一致：${desc}（建議統一解析度與長寬比以免裁切行為不一）`);
  }

  return { errors, warnings, rows, extraEntries, totalBytes, dimSummary };
}

// ============================================================================
// 報告輸出
// ============================================================================

function displayWidth(str) {
  let width = 0;
  for (const ch of str) {
    width += ch.charCodeAt(0) > 255 ? 2 : 1;
  }
  return width;
}

function padEndDisplay(str, targetWidth) {
  return str + ' '.repeat(Math.max(0, targetWidth - displayWidth(str)));
}

function padStartDisplay(str, targetWidth) {
  return ' '.repeat(Math.max(0, targetWidth - displayWidth(str))) + str;
}

function printReport(assetsDir, result) {
  const { errors, warnings, rows, extraEntries, totalBytes, dimSummary } = result;
  const presentRows = rows.filter((r) => r.exists);

  console.log('==============================================================================');
  console.log(' 梗圖猜字王：這句我看過 — v2 美術資產 QA 報告');
  console.log('==============================================================================');
  console.log(`檢查目錄：${assetsDir}`);
  console.log(`規格標準：${SCENE_WHITELIST.length} 張 WebP | 單張 < 80 KB (81,920 B) | 總量 < 1 MB (1,048,576 B) | 無多餘檔案`);
  console.log('');

  const header =
    `${padEndDisplay('Scene ID', 14)} | ${padEndDisplay('檔名', 20)} | ${padEndDisplay('格式', 5)} | ${padEndDisplay('尺寸', 9)} | ${padStartDisplay('大小 (KB)', 10)} | ${padStartDisplay('Bytes', 7)} | 狀態`;
  console.log(header);
  console.log('-'.repeat(86));

  for (const r of rows) {
    const dimStr = r.width && r.height ? `${r.width}x${r.height}` : '-';
    const kbStr = r.exists ? formatKB(r.bytes) : '-';
    const byteStr = r.exists ? String(r.bytes) : '-';
    const status = r.issues.length === 0 ? 'PASS' : `FAIL (${r.issues[0]})`;
    console.log(
      `${padEndDisplay(r.sceneId, 14)} | ${padEndDisplay(r.fileName, 20)} | ${padEndDisplay(r.format, 5)} | ${padEndDisplay(dimStr, 9)} | ${padStartDisplay(kbStr, 10)} | ${padStartDisplay(byteStr, 7)} | ${status}`
    );
  }

  console.log('-'.repeat(86));

  const maxRow = presentRows.reduce((best, r) => (!best || r.bytes > best.bytes ? r : best), null);
  const minRow = presentRows.reduce((best, r) => (!best || r.bytes < best.bytes ? r : best), null);
  const avgBytes = presentRows.length > 0 ? totalBytes / presentRows.length : 0;
  const totalPct = ((totalBytes / MAX_TOTAL_BYTES) * 100).toFixed(1);
  const dimDesc = dimSummary.size
    ? [...dimSummary.entries()].map(([k, v]) => `${k} × ${v} 張`).join('、')
    : '無';

  console.log('');
  console.log('--- 統計摘要 ---');
  console.log(`場景覆蓋：${presentRows.length} / ${SCENE_WHITELIST.length} 張（多餘項目：${extraEntries.length}）`);
  console.log(`解析尺寸：${dimDesc}（直接解析 WebP 二進位標頭）`);
  console.log(
    `總檔案量：${formatKB(totalBytes)} (${formatMB(totalBytes)} / ${totalBytes.toLocaleString('en-US')} bytes，佔 1 MB 上限 ${totalPct}%)`
  );
  if (maxRow && minRow) {
    console.log(
      `單張分佈：最小 ${formatKB(minRow.bytes)} (${minRow.fileName}) | 平均 ${formatKB(avgBytes)} | 最大 ${formatKB(maxRow.bytes)} (${maxRow.fileName}，佔 80 KB 上限 ${((maxRow.bytes / MAX_FILE_BYTES) * 100).toFixed(1)}%)`
    );
  }

  console.log('');
  console.log(`檢查結果：${errors.length} 項錯誤 (ERROR)，${warnings.length} 項警告 (WARN)`);

  if (errors.length > 0) {
    console.log('\n[ERROR 清單]');
    errors.forEach((e, idx) => console.log(`  ${idx + 1}. ${e}`));
  }
  if (warnings.length > 0) {
    console.log('\n[WARN 清單]');
    warnings.forEach((w, idx) => console.log(`  ${idx + 1}. ${w}`));
  }

  console.log('');
  console.log(errors.length === 0 ? '✅ QA PASS：全部 16 張 v2 美術資產皆符合規格！' : '❌ QA FAIL：請修正上述錯誤後重新執行檢查。');
  console.log('==============================================================================');
}

// ============================================================================
// 主程式
// ============================================================================

function main() {
  const customDir = process.argv[2];
  const assetsDir = customDir
    ? path.resolve(process.cwd(), customDir)
    : path.resolve(__dirname, '../assets');

  const result = auditAssets(assetsDir);
  printReport(assetsDir, result);
  process.exit(result.errors.length > 0 ? 1 : 0);
}

main();
