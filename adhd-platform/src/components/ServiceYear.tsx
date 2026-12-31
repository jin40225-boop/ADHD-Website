import { useEffect, useState } from 'react';
import { getProjectBySlug, getUpcomingSessions } from '@/lib/api';
import { canRegister, parentSlots } from '@/lib/seatAvailability';
import type { SessionSlot } from '@contracts/types';
import { Link } from 'react-router-dom';
import './service-year.css';

const taipei=(iso:string)=>new Date(Date.parse(iso)+28800000).toISOString();
const dayLabel=new Intl.DateTimeFormat('zh-TW',{month:'long',day:'numeric',weekday:'short',timeZone:'Asia/Taipei'});
type Service='parent'|'peer-group';

function AvailableDates({service}:{service:Service}){
  const [slots,setSlots]=useState<SessionSlot[]>();
  const [failed,setFailed]=useState(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let active=true;
    async function load(){
      const p=await getProjectBySlug(service);
      const policy=service==='parent'?'on_confirm':'on_submit';
      if (!p) throw Error('SERVICE');
      if (p.seatPolicy!==policy) {if(active)setSlots([]);return}
      const rows=await getUpcomingSessions(p.id);
      if(active) setSlots((service==='parent'?parentSlots(rows):rows).filter(s=>{
        const day=taipei(s.startsAt).slice(0,10);
        return day>='2027-01-01' && day<'2027-04-01' && Date.parse(s.endsAt)>Date.now();
      }));
    }
    setFailed(false);
    void load().catch(()=>{if(active)setFailed(true)});
    const timer=window.setTimeout(()=>setRefresh(n=>n+1),60000);
    return ()=>{active=false;window.clearTimeout(timer)};
  },[service,refresh]);
  if(failed)return <p role="alert">目前無法確認場次。<button className="underline" onClick={()=>setRefresh(n=>n+1)}>重新查詢</button></p>;
  if(!slots)return <p role="status">查詢報名時段中…</p>;
  if(!slots.length)return <div><strong className="plan-flag">目前尚未開放報名</strong>
    <div className="plan-calendar">{['2027-01-10','2027-02-13','2027-03-14'].filter(d=>d>=taipei(new Date().toISOString()).slice(0,10)).map(d=><time key={d} dateTime={d}>{dayLabel.format(new Date(d))}</time>)}</div>
    <p>{service==='parent'?'上午 09:00、10:00、11:00 開始。':'14:00 大A新手場，15:30 同儕聚會。'}開放後請回本頁填表。</p></div>;
  const open=(s:SessionSlot)=>canRegister(s,service==='parent'?'on_confirm':'on_submit')&&!!s.registrationDeadline&&Date.parse(s.registrationDeadline)>Date.now();
  const days=[...new Set(slots.map(s=>taipei(s.startsAt).slice(0,10)))];
  return <>
    <div className="plan-calendar">{days.map(date=>{
      const day=slots.filter(s=>taipei(s.startsAt).startsWith(date));
      const cutoff=day[0].registrationDeadline;
      return <time dateTime={date} key={date}>{dayLabel.format(new Date(day[0].startsAt))}
        {day.map(s=><span key={s.id}>{taipei(s.startsAt).slice(11,16)}　{open(s)?(service==='parent'?'可申請':'可報名'):s.registrationDeadline&&Date.parse(s.registrationDeadline)<=Date.now()?'已截止':'停止受理'}</span>)}
        {cutoff&&<span>{taipei(cutoff).slice(5,10).replace('-','/')} {taipei(cutoff).slice(11,16)} 截止</span>}
      </time>;
    })}</div>
    {slots.some(open)?<div className="plan-links"><Link to={'/'+service+'/register'}>{service==='parent'?'選擇時段，填寫諮詢申請':'選擇新手場、同儕聚會或兩場一起報名'} →</Link></div>:<strong>目前無可報名的時段</strong>}
  </>;
}
export function Schedule116({service}:{service?:Service}) {
  return <section className={service?'plan-dates':'sy-plan'} aria-label="116 年活動報名">
    <h2>116 年（2027）<wbr />1–3 月線上活動</h2>
    <div>台灣時間。{service==='parent'?'每組 60 分鐘，同時段可多人申請，篩選後只錄取一組。':service?'兩段各 90 分鐘，可分開報名或兩段都參加。':'1 月 10 日、2 月 13 日、3 月 14 日。請到活動專頁查看即時名額和截止時間。'}</div>
    {service?<AvailableDates service={service}/>:<div className="plan-links">
      <Link to="/parent">09:00–12:00　親職線上諮詢與申請 →</Link>
      <Link to="/peer-group">14:00 新手場・15:30 同儕聚會報名 →</Link>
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
