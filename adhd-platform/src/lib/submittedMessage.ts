/**
 * 報名送出後要跟對方說什麼。
 *
 * 三種活動要做的事不同：開放參加的聚會不必審核；一人一時段的預約要等確認；
 * 要挑人的服務要等結果。全部說成「等審核結果」，會讓聚會的人空等一封不會來的信。
 * 目前依服務線分辨；分不出來的線只說「已收到」，不替它承諾任何事。
 */
export interface SubmittedMessage {
  title: string;
  lines: string[];
}

const MESSAGES: Record<string, SubmittedMessage> = {
  'peer-group': {
    title: '報名完成！',
    lines: ['不用等審核，以下場次已為您保留名額。', '會議連結會在聚會前寄到你的信箱。', '前一天還沒收到連結，請來信。'],
  },
  parent: {
    title: '已收到你的親職諮詢申請',
    lines: ['目前正在等候篩選，收到錄取通知才算預約成功。請留意報名時填寫的電子信箱。'],
  },
  navigator: {
    title: '已收到你的申請',
    lines: ['名額有限，需要先看過申請內容。', '不論結果如何，都會寄信告訴你；收到錄取信才算預約成功。'],
  },
  career: {
    title: '已收到你的申請',
    lines: ['名額有限，需要先看過申請內容。', '不論結果如何，都會寄信告訴你；收到錄取信才算預約成功。'],
  },
};

export function submittedMessage(slug: string): SubmittedMessage {
  return MESSAGES[slug] ?? { title: '已收到你的報名', lines: ['後續通知會寄到你的信箱。'] };
}
