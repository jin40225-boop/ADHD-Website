/**
 * 場次現在走到哪個階段。純函式、不碰資料庫，`scripts/check-session-phase.mjs` 直接載入同一份檔案。
 *
 * - upcoming：還沒開始
 * - ongoing：已開始、還沒過結束時間
 * - needsClosing：時間過了，但狀態還沒改成已完成／已取消
 * - closed：已完成或已取消
 */
import type { SessionSlot } from '@contracts/types';

export type SessionPhase = 'upcoming' | 'ongoing' | 'needsClosing' | 'closed';

export function sessionPhase(
  session: Pick<SessionSlot, 'startsAt' | 'endsAt' | 'status' | 'slotOptions'>,
  now: Date,
): SessionPhase {
  if (session.status === 'done' || session.status === 'cancelled') return 'closed';

  // 導航場次的候選時段可能被手動調得比 endsAt 晚，取最晚者，才不會還有時段可約就被當成過期。
  const ends = [session.endsAt, ...(session.slotOptions ?? []).map((slot) => slot.endsAt)].map((iso) => Date.parse(iso));
  // 任何一個結束時間讀不懂就不判過期（NaN 參與 Math.max 結果是 NaN，比較一律為 false）。
  if (now.getTime() > Math.max(...ends)) return 'needsClosing';

  return Date.parse(session.startsAt) <= now.getTime() ? 'ongoing' : 'upcoming';
}

/**
 * 存檔後場次該是什麼狀態。
 *
 * 人選的「已完成／已取消／未上架」一律優先。抽屜存檔時必定帶著名額，若先看名額重算額滿，
 * 選好的「已完成」會被蓋回「開放中」，畫面卻顯示已儲存——過期場次就永遠結不了案。
 */
export function nextSessionStatus(
  session: Pick<SessionSlot, 'status' | 'bookedCount'>,
  patch: Partial<Pick<SessionSlot, 'status' | 'capacity'>>,
): SessionSlot['status'] {
  const chosen = patch.status ?? session.status;
  if (chosen !== 'open' && chosen !== 'full') return chosen;
  if (patch.capacity === undefined || (session.status !== 'open' && session.status !== 'full')) return chosen;
  return session.bookedCount >= patch.capacity ? 'full' : 'open';
}
