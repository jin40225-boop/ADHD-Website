import { useState } from 'react';
import type { SessionSlot } from '@contracts/types';
import './parent-review.css';

type Slot = Pick<SessionSlot,'id'|'startsAt'|'endsAt'|'bookedCount'|'status'>;
export type ParentCandidate = {id:string; status:string; sessionIds:string[]};
export function parentDecision(r:ParentCandidate,status:string,slot?:string) {
  return {p_id:r.id,p_expected:r.status,p_slots:r.sessionIds,p_status:status,p_slot:slot??null};
}
export function reviewError(raw:string) {
  if (raw.includes('SESSION_FULL_OR_CLOSED')) return '這個時段已額滿或停止受理，請重新選擇。原申請未變動。';
  if (raw.includes('STALE_REVIEW')) return '這筆申請已由其他人變更。請核對最新資料後再操作。';
  if (raw.includes('PARENT_SELECT_ONE')) return '請從候選時段中指定一個時段。';
  if (raw.includes('FORBIDDEN')) return '目前帳號沒有此服務的審核權限。';
  if (raw.includes('PARENT_SINGLE_SEAT')) return '每個親職諮詢時段限錄取一組。';
  return '操作未完成，請重新整理後核對狀態。';
}
const label:Record<string,string>={pending:'待篩選',reviewing:'審核中',confirmed:'已錄取',success:'錄取／完成',rejected:'未錄取',withdrawn:'已撤回',cancelled:'已取消',reschedule:'待改期',waitlist:'候補'};
const format=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function ParentReview({row,slots,busy,decide}:{row:ParentCandidate;slots:Slot[];busy:boolean;decide:(status:string,id?:string)=>void}) {
  const [slot,setSlot]=useState('');
  const [action,setAction]=useState('');
  const held=['confirmed','success'].includes(row.status);
  const candidates=slots.filter(s=>row.sessionIds.includes(s.id));
  const available=(s:Slot)=>s.status==='open' && s.bookedCount===0 && Date.parse(s.endsAt)>Date.now();
  const selected=candidates.find(s=>s.id===slot && available(s));
  const options=held?['cancelled','reschedule','reviewing']:['confirmed','reviewing','rejected','withdrawn','pending'];
  if(candidates.length && candidates.every(s=>Date.parse(s.endsAt)<=Date.now())) return <span>{label[row.status]??row.status}（歷史紀錄）</span>;
  return <div className="pr-decision">
    <b>{label[row.status]??row.status} · {held?'已占 1 組':'未占名額'}</b>
    {held ? <span>{candidates.map(s=>format.format(new Date(s.startsAt))).join('、')}</span> :
      <select aria-label="選擇錄取時段" value={selected?.id??''} disabled={busy} onChange={e=>{setSlot(e.target.value);setAction('')}}>
        <option value="">選一個時段錄取</option>
        {candidates.map(s=><option key={s.id} value={s.id} disabled={!available(s)}>{format.format(new Date(s.startsAt))}{!available(s)?'（額滿或已關閉）':''}</option>)}
      </select>}
    {!held && candidates.length>0 && !candidates.some(available) && <span>候選時段皆已額滿或關閉，可保留申請等待釋出，或標記未錄取。</span>}
    <div className="pr-actions">
      {!held && <button type="button" disabled={busy||!selected} onClick={()=>setAction('confirmed')}>錄取這一組</button>}
      <select aria-label="其他審核決定" disabled={busy} value={action==='confirmed'?'':action} onChange={e=>setAction(e.target.value)}>
        <option value="">其他處理</option>
        {options.filter(k=>k!=='confirmed' && k!==row.status).map(k=><option key={k} value={k}>{k==='cancelled'?'取消錄取':k==='reviewing'?'轉審核中':k==='pending'?'回待篩選':label[k]}</option>)}
      </select>
    </div>
    {action && <div className="pr-check">
      <span>{action==='confirmed'?(selected?format.format(new Date(selected.startsAt))+'，錄取後本時段即額滿。':'時段已變動，請重選。'):'改為「'+label[action]+'」'+(held?'並釋出名額。':'。')}</span>
      <button type="button" disabled={busy||(action==='confirmed'&&!selected)} onClick={()=>{decide(action,action==='confirmed'?selected?.id:undefined);setAction('');setSlot('')}}>{action==='confirmed'?'確認錄取':'確認變更'}</button>
      <button type="button" disabled={busy} onClick={()=>setAction('')}>返回</button>
    </div>}
  </div>;
}
