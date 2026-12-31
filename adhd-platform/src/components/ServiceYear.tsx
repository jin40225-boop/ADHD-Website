import { Link } from 'react-router-dom';
import './service-year.css';

const days = [['2027-01-10','1 月 10 日（日）'],['2027-02-13','2 月 13 日（六）'],['2027-03-14','3 月 14 日（日）']];

export function Schedule116({service}:{service?:'parent'|'peer-group'}) {
  const now = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const upcoming = days.filter(([date])=>date>=now);
  if (!upcoming.length) return <p className="plan-dates">116 年 1–3 月活動已結束，下一季日期待公布。</p>;
  return <section className={service?'plan-dates':'sy-plan'} aria-label="116 年活動預告">
    <h2>116 年（2027）<wbr />1–3 月線上活動</h2>
    <strong className="plan-flag">活動預告 · 尚未開放報名</strong>
    <div className="plan-calendar">{upcoming.map(([date,label])=><time dateTime={date} key={date}>{label}</time>)}</div>
    <div className="mt-3">各活動日皆為相同時段，以下為台灣時間。{service?'開放報名後，請回到本頁申請。':'請到各活動專頁查看開放消息。'}</div>
    {service==='parent' && <div className="mt-2 font-bold">上午 09:00、10:00、11:00 開始，每組 60 分鐘。</div>}
    {service==='peer-group' && <div className="mt-2 font-bold">14:00 新手場或 15:30 同儕聚會，兩段可分開參加。</div>}
    {!service && <div className="plan-links">
      <Link to="/parent">09:00–12:00　親職線上諮詢 →</Link>
      <Link to="/peer-group">14:00 新手場・15:30 同儕聚會 →</Link>
    </div>}
  </section>;
}

export function ParentNotice() {
  return <aside className="parent-notice" aria-label="服務範圍與行政分工">
    <h2>免責聲明</h2>
    <p>本服務由 ADHD 成人或專業人員擔任志工，提供生命經驗分享與親職討論，非諮商或醫療行為，內容僅供參考。</p>
    <p className="pp-admin">大A彥宇-林彥宇負責本服務的行政辦理與總召。志工自發提供服務，並不隸屬於大A彥宇團隊。</p>
  </aside>;
}

export function Year115() {
  return <details className="sy-recap" id="year115">
    <summary>115 年度活動已結束　<span>查看年度報名統計</span></summary>
    <h2>115 年服務回顧</h2>
    <p>謝謝每一位願意分享經驗、提出問題的朋友。這一年，大家透過線上互助聚會、親職諮詢和個別諮詢，討論家庭、工作與日常生活中的困難。</p>
    <dl>{[['181','份報名表'],['113','位可確認的報名者'],['209','可核對的報名人次']].map(([n,t])=><div key={t}><dt>{t}</dt><dd>{n}</dd></div>)}</dl>
    <p>同一人跨活動只計一位，同人同場只計一次，跨場分計。另有 34 份歷史表單無法確認身分，未納入去重人數。這些表單估計另有 104 人次，含估計共 313 報名人次。6 份無法對應場次的表單未計入人次。</p>
    <p>依 115 年報名紀錄統計，含取消、撤回與未錄取，不代表實際出席。已排除測試資料及由外部受理的協辦活動。</p>
  </details>
}
