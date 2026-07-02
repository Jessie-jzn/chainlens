// 检测文本是否为乱码。
// 思路：正常中文/英文文本里"异常字符"占比应该 < 5%。
// 乱码资料（编码错误、二进制流当文本）异常字符会超过 15%。

// 正常字符的 Unicode 范围
function isNormalChar(code: number): boolean {
  // ASCII（包含英文、数字、常见标点）
  if (code >= 0x20 && code <= 0x7e) return true;
  // 制表符、换行
  if (code === 0x09 || code === 0x0a || code === 0x0d) return true;
  // CJK 统一汉字（绝大部分中文）
  if (code >= 0x4e00 && code <= 0x9fff) return true;
  // CJK 扩展 A
  if (code >= 0x3400 && code <= 0x4dbf) return true;
  // CJK 标点（，。？！等）
  if (code >= 0x3000 && code <= 0x303f) return true;
  // 全角 ASCII（：；？！等）
  if (code >= 0xff00 && code <= 0xffef) return true;
  // 注音符号、ㄅㄆㄇ
  if (code >= 0x3100 && code <= 0x312f) return true;
  // 中文兼容标点
  if (code >= 0x2000 && code <= 0x206f) return true;
  // 货币符号 ¥ €
  if (code >= 0x20a0 && code <= 0x20cf) return true;
  // 数学运算符 ± × ÷
  if (code >= 0x2200 && code <= 0x22ff) return true;
  // 几何图形（用于表格/图标）
  if (code >= 0x25a0 && code <= 0x25ff) return true;
  // emoji 范围（保守保留）
  if (code >= 0x1f300 && code <= 0x1f9ff) return true;
  return false;
}

export function isGarbage(text: string, threshold: number = 0.15): boolean {
  if (!text || text.length < 20) return false; // 太短不判

  let abnormalCount = 0;
  let total = 0;
  let privateUseCount = 0;

  // 遍历 code point（不是 UTF-16 unit，避免代理对误判）
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    total++;
    if (code >= 0xe000 && code <= 0xf8ff) {
      privateUseCount++;
    }
    if (!isNormalChar(code)) {
      abnormalCount++;
    }
  }

  if (total === 0) return false;
  // 私用区字符通常来自 PDF 抽取异常，少量容忍，过多直接判垃圾
  if (privateUseCount >= 3) return true;
  return abnormalCount / total > threshold;
}

// 返回过滤后的来源 + 过滤掉的数量
export function filterGarbage<T extends { title: string; content: string }>(sources: T[]): {
  kept: T[];
  removed: T[];
} {
  const kept: T[] = [];
  const removed: T[] = [];

  for (const s of sources) {
    // 主要检测 content,title 较短不可靠
    if (isGarbage(s.content)) {
      removed.push(s);
    } else {
      kept.push(s);
    }
  }

  return { kept, removed };
}
