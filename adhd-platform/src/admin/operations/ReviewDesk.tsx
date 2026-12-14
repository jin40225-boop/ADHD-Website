import { useState } from 'react';
import type { SessionSlot } from '@contracts/types';
import type { MailState } from './types';
import './review-desk.css';

export type Slot = Pick<SessionSlot, 'id'|'title'|'startsAt'|'capacity'|'bookedCount'|'status'>;
export interface Review {
  id: string;
  name: string;
  contact: string;
  slots: string[];
  status: string;
  mail: MailState;
  released: boolean;
}
export interface Person { id:string; name:string; active:number; history:number }
export interface Snapshot { slots: Slot[]; rows: Review[]; people:Person[] }
const sessionLabels = { open:'開放', full:'額滿', closed:'截止', done:'已結束', cancelled:'已取消' };
const labels: Record<string,string> = {
  pending:'待審核', reviewing:'回信確認中', confirmed:'報名成功', success:'錄取／完成',
  waitlist:'候補', rejected:'退回', reschedule:'待改期', withdrawn:'中途放棄', cancelled:'已取消',
  not_sent:'未寄信', waiting_reply:'等待回覆', overdue:'逾期未回覆', reminded:'已催覆',
  replied_pending:'已回覆待處理', handled:'已處理', attend_confirmed:'已確認出席', reschedule_requested:'請假改期',
};
const groups = ['待審核','回信待辦','場次待核對','全部報名'];
const date = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});

function slotSummary(s: Slot) {
  const status = s.status === 'open' && s.bookedCount >= s.capacity ? '額滿' : sessionLabels[s.status];
  return date.format(new Date(s.startsAt)) + '　' + s.title + ' · ' + status + ' ' + s.bookedCount + '/' + s.capacity;
}

export function ReviewDesk({data, demo=false, refresh}: {data:Snapshot; demo?:boolean; refresh?:()=>void}) {
  const [view,setView] = useState('待辦');
  const [person,setPerson] = useState('');
  const [group, setGroup] = useState(0);
  const [slot, setSlot] = useState('');
  const [query, setQuery] = useState('');
  const [changes, setChanges] = useState<Record<string,string>>({});
  const [log,setLog] = useState<string[]>([]);
  const base = demo ? 'https://jin40225-boop.github.io/ADHD-Website/admin/' : import.meta.env.BASE_URL+'admin/';
  const byId = new Map(data.slots.map(s=>[s.id,s]));
  const current = data.people.find(c=>c.id===person);
  const people = data.people.filter(c=>(view!=='重點追蹤'||c.active>0) && c.name.includes(query.trim()));
  function openPerson(id:string) {
    setPerson(id); setView('待辦'); setGroup(3); setSlot(''); setQuery('');
  }
  const rows = data.rows.filter(r=>(!person || r.contact===person) && (!slot || r.slots.includes(slot)) &&
    [r.name,...r.slots.map(id=>byId.get(id)?.title)].join(' ').includes(query.trim())).map(r=>{
    const status = changes[r.id] ?? r.status;
    const issues:string[] = [];
    if (!r.slots.length) issues.push('未指定場次');
    for (const id of r.slots) {
      const s = byId.get(id);
      if (!s) issues.push('找不到場次');
      else if (s.status==='cancelled' && !r.released) issues.push('場次取消，仍占名額');
      else if (s.bookedCount>s.capacity) issues.push('場次超額');
    }
    if (!r.released && ['withdrawn','rejected','cancelled'].includes(status)) issues.push('請核對名額釋放');
    return {...r,status,issues,flags:[status==='pending',['replied_pending','overdue','reschedule_requested'].includes(r.mail),issues.length>0,true]};
  });
  const visible = rows.filter(r=>r.flags[group]);
  const selected = byId.get(slot);
  function simulate(r:Review,status:string) {
    setChanges(prev=>({...prev,[r.id]:status}));
    setLog(prev=>[r.name+' · '+labels[r.status]+' → '+labels[status],...prev]);
  }
  return <section className="review-desk">
    <div className="rd-top"><div><small>ADHD 家長支持平台　／　今日工作</small>
      <h1>報名與場次核對</h1></div>
      {demo ? <a className="rd-primary" href={base+'registrations'}>登入正式後台 ↗</a> : <button onClick={refresh}>重新整理</button>}
    </div>
    {demo && <p className="rd-warn">虛構資料試用 · 不寄信、不改名額，重新整理即重設。</p>}
    <details className="rd-shortcuts"><summary>正式後台捷徑</summary><nav aria-label="正式後台">{[['registrations','報名審核'],['sessions','場次與行事曆'],['people','聯絡人'],['inbox','收件匣'],['tasks','追蹤任務']].map(([path,title])=>
      <a key={path} href={base+path}>{title}{demo?' ↗':''}</a>)}</nav></details>
    <div className="rd-tabs">{['待辦','全部聯絡人','重點追蹤','場次名冊'].map(v=>
      <button key={v} aria-pressed={view===v} onClick={()=>{setView(v);setPerson('');setSlot('');setQuery('');setGroup(v==='待辦'?0:3)}}>{v}</button>)}</div>
    {view==='全部聯絡人'||view==='重點追蹤' ? <>
      {view==='重點追蹤' && <p>暫列仍有進行中或暫停案件的聯絡人，尚未更動正式標記。</p>}
      <label>尋找聯絡人<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <h2>{view} · {people.length} 人</h2>
      {people.map(c=><article key={c.id}><strong>{c.name}</strong><div>追蹤 {c.active} 案 · 服務紀錄 {c.history} 筆</div>
        <button onClick={()=>openPerson(c.id)}>查看歷次報名</button></article>)}
    </> : <>
    {current && <div className="rd-log"><strong>{current.name} · 追蹤 {current.active} 案 · 服務紀錄 {current.history} 筆</strong>
      <button onClick={()=>{setPerson('');setView('全部聯絡人')}}>返回聯絡人</button></div>}
    <details key={view} open={view==="場次名冊"}><summary>{slot||query?"調整篩選":"依場次或聯絡人篩選"}</summary><div className="rd-filters">
      <label>場次<select value={slot} onChange={e=>{setSlot(e.target.value);setGroup(3)}}>
        <option value="">所有場次</option>{data.slots.map(s=><option key={s.id} value={s.id}>{slotSummary(s)}</option>)}
      </select></label>
      <label>搜尋<input type="search" placeholder="聯絡人或場次名稱" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    </div>
    </details>
    {view==='場次名冊' && !selected && <p>請選擇場次，查看該場報名與候補名單。</p>}
    {(view!=='場次名冊'||selected) && <>
    {selected && <p>{slotSummary(selected)}　已占名額以場次紀錄為準。</p>}
    <div className="rd-tabs">{groups.map((name,i)=><button key={name} aria-pressed={i===group} onClick={()=>setGroup(i)}>
      {name} <b>{rows.filter(r=>r.flags[i]).length}</b></button>)}</div>
    <div role="status">{demo && log.length>0 && <div className="rd-log">已模擬　{log[0]} <button onClick={()=>{setChanges({});setLog([])}}>重設試用</button></div>}</div>
    <h2>{groups[group]} · {visible.length} 筆</h2>
    {!visible.length && <p>目前條件下沒有符合的報名。可切換至「全部報名」或清除篩選。</p>}
    {visible.map(r=><article key={r.id}>
      <div><strong>{r.name}</strong><div className="rd-badges"><span>{labels[r.status]??r.status}</span><span>{labels[r.mail]??r.mail}</span></div></div>
      <div>{r.slots.map(id=><div key={id}>{byId.has(id)?slotSummary(byId.get(id)!):'場次資料缺漏'}</div>)}
        <small>{r.released?'已釋放名額':r.slots.length?'占用名額':'無場次'}</small>
        {r.issues.length>0 && <p className="rd-warn">{r.issues.join('、')}</p>}</div>
      <div className="rd-actions">{demo ? r.status==='pending' ?
        <><button className="rd-primary" onClick={()=>simulate(r,'reviewing')}>模擬轉回信確認</button><button onClick={()=>simulate(r,'waitlist')}>模擬候補</button></> :
        <button onClick={()=>openPerson(r.contact)}>查看此人報名</button>
        : <><a className="rd-primary" href={base+'registrations?registration='+encodeURIComponent(r.id)}>開啟審核</a>
        <a href={base+'people?contact='+encodeURIComponent(r.contact)}>查看往來</a></>}</div>
    </article>)}
    <small>同一筆報名可有多個待辦。多場報名只計一筆，名額分場顯示。</small>
    </>}
    </>}
  </section>;
}
