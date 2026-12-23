/**
 * 寄出前的兩個檢查：收件人是不是畫面上那一個、信裡有沒有沒填的空格。
 *
 * 後台畫面與 send-email-v2 用同一份，兩邊的判斷才不會分岔；檔頭不匯入任何套件。
 */

/** 同一個信箱：去空白、不分大小寫。空的不算任何人。 */
export function sameAddress(a: unknown, b: unknown): boolean {
  const left = String(a ?? '').trim().toLowerCase();
  return Boolean(left) && left === String(b ?? '').trim().toLowerCase();
}

const BLANKS: RegExp[] = [
  /\{\{[^{}]*\}\}/g,
  // 全形大括號：成對的整段列出，落單的也算。
  /｛[^｛｝]*｝|[｛｝]/g,
  // 兩個以上的全形底線是範本留給人填的空格；半形底線常出現在網址與信箱，不算。
  /＿{2,}/g,
  // 單層大括號包中文。半形冒號、分號、引號與等號代表那是樣式或程式，不是沒填的空格。
  /(?<![{$])\{(?=[^{}\n]*[㐀-鿿])[^{}\n:;"'=<>]{1,80}\}(?!\})/g,
];

/** 還沒填好的地方，原樣列出（含括號或底線），讓人在信裡找得到。 */
export function residualVariables(...texts: string[]): string[] {
  const found = texts.flatMap((text) => {
    const plain = text.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '');
    return BLANKS.flatMap((pattern) => [...plain.matchAll(pattern)].map((match) => match[0]));
  });
  return [...new Set(found)];
}
