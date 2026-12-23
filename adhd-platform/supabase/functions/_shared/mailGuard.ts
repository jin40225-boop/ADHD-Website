/**
 * 寄信守門：要不要寄、寄給誰。
 *
 * 判斷是純函式、檔頭不匯入任何套件，讓 scripts/check-mail-sandbox.mjs 能直接載入實跑。
 * 原則只有一條：分不清楚時不可寄給真人——讀不到設定就拒寄，來源不是正式站就當測試。
 */

export const DEFAULT_SITE_URL = 'https://jin40225-boop.github.io';
/** 沙盒群發只寄幾封樣本：看得出內容就好，不必把整份名單灌進測試信箱。 */
export const SANDBOX_SAMPLE_LIMIT = 3;

/** 測試信的主旨記號；gmail-sync 靠它把測試信擋在信件中心外面。 */
export const SANDBOX_SUBJECT_PREFIX = '〔測試〕';

export interface MailSettings {
  mailSandbox: boolean;
  sandboxRecipient: string | null;
}

export interface OutgoingMail {
  to: string;
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
}

export interface MailRefusal {
  ok: false;
  code: 'MAIL_SETTINGS_UNREADABLE' | 'MAIL_SANDBOX_NO_RECIPIENT' | 'MAIL_SANDBOX_BLOCKS_INVITE';
  /** 直接顯示給使用者的白話說明。 */
  message: string;
}

export type MailGate =
  | MailRefusal
  | { ok: true; sandbox: false }
  | { ok: true; sandbox: true; forced: boolean; recipient: string };

const UNREADABLE: MailRefusal = {
  ok: false,
  code: 'MAIL_SETTINGS_UNREADABLE',
  message: '讀不到寄信設定，這封信沒有寄出。請確認資料庫已經更新。',
};

// 只收單一、乾淨的信箱：逗號或換行混進收件人欄位，就會寄給不只一個人。
const EMAIL_PATTERN = /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/;

/** 不是正式站（或沒有 Origin）發出的請求，不管開關一律當測試。 */
export function isForcedSandbox(origin: string | null, siteUrl?: string): boolean {
  if (!origin) return true;
  try {
    return origin !== new URL(siteUrl || DEFAULT_SITE_URL).origin;
  } catch {
    return true;
  }
}

export function decideSandbox(settings: MailSettings | null, origin: string | null, siteUrl?: string): MailGate {
  if (!settings) return UNREADABLE;
  const forced = isForcedSandbox(origin, siteUrl);
  if (!forced && !settings.mailSandbox) return { ok: true, sandbox: false };
  const recipient = (settings.sandboxRecipient ?? '').trim();
  if (!EMAIL_PATTERN.test(recipient)) {
    return { ok: false, code: 'MAIL_SANDBOX_NO_RECIPIENT', message: '目前是寄信測試，但還沒有設定可用的測試信箱，這封信沒有寄出。請到「設定」填寫。' };
  }
  return { ok: true, sandbox: true, forced, recipient };
}

/** 沙盒版的信：只寄測試信箱，原本要寄給誰寫在信首。 */
export function applySandbox(mail: OutgoingMail, recipient: string): OutgoingMail {
  const original = [
    `原收件人：${mail.to}`,
    ...(mail.cc.length ? [`副本：${mail.cc.join(', ')}`] : []),
    ...(mail.bcc.length ? [`密件副本：${mail.bcc.join(', ')}`] : []),
  ].join('；');
  return { to: recipient, cc: [], bcc: [], subject: `${SANDBOX_SUBJECT_PREFIX}${mail.subject}`, body: `${original}\n\n${mail.body}` };
}

/** 邀請信由 Supabase 內建寄出，改不了收件人，所以沙盒時只能整個擋掉。 */
export function decideInvite(settings: MailSettings | null, origin: string | null, siteUrl?: string): MailRefusal | { ok: true } {
  if (!settings) return UNREADABLE;
  if (settings.mailSandbox || isForcedSandbox(origin, siteUrl)) {
    return { ok: false, code: 'MAIL_SANDBOX_BLOCKS_INVITE', message: '寄信測試中，不能邀請新成員。' };
  }
  return { ok: true };
}

interface SettingsReader {
  from(table: string): {
    select(columns: string): { maybeSingle(): PromiseLike<{ data: unknown; error: unknown }> };
  };
}

/** 讀不到（查詢錯誤、沒有那一列、沒有欄位）一律回 null，由上面的判斷拒寄。 */
export async function readMailSettings(admin: SettingsReader): Promise<MailSettings | null> {
  try {
    const { data, error } = await admin.from('app_settings').select('mail_sandbox, sandbox_recipient').maybeSingle();
    const row = data as { mail_sandbox?: unknown; sandbox_recipient?: unknown } | null;
    if (error || !row || typeof row.mail_sandbox !== 'boolean' || row.sandbox_recipient === undefined) return null;
    return {
      mailSandbox: row.mail_sandbox,
      sandboxRecipient: typeof row.sandbox_recipient === 'string' ? row.sandbox_recipient : null,
    };
  } catch {
    return null;
  }
}
