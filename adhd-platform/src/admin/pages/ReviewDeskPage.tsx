import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mapMailStatus } from '../operations/api';
import { ReviewDesk, type Snapshot } from '../operations/ReviewDesk';
import { sample } from '../operations/review-sample';

async function loadSnapshot():Promise<Snapshot> {
  if (!supabase) throw new Error('尚未連線，無法讀取後台。');
  // 僅讀核對所需欄位，不載入表單答案、信件正文或附件。
  const [contacts, slots, cases] = await Promise.all([
    supabase.from('contacts').select(`
      id,display_name,registrations(
        id,status,session_ids,capacity_released_at,archived_at,
        email_threads(id,mail_state,mail_state_override,last_outbound_at,last_inbound_at,follow_up_due_at),
        attendance_confirmations(action,responded_at)
      )`,{count:'exact'}).is('archived_at',null).order('created_at',{ascending:false}),
    supabase.from('sessions').select('id,title,starts_at,capacity,booked_count,status',{count:'exact'}).order('starts_at'),
    supabase.from('cases').select('contact_id,registration_id,status,service_records(archived_at)',{count:'exact'}).is('archived_at',null)
  ]);
  if (contacts.error || slots.error || cases.error) throw new Error('讀取失敗，請確認登入權限與網路。');
  if (cases.count !== cases.data.length || contacts.count !== contacts.data.length || slots.count !== slots.data.length)
    throw new Error('查詢結果不完整，請先使用原報名審核頁。');
  const people = new Map(contacts.data.map(c=>[c.id,{id:c.id,name:c.display_name,active:0,history:0}]));
  const owners = new Map(contacts.data.flatMap(c=>c.registrations.map(r=>[r.id,c.id] as const)));
  for (const item of cases.data) {
    const viaRegistration = owners.get(item.registration_id);
    if (item.contact_id && viaRegistration && item.contact_id !== viaRegistration)
      throw new Error('舊案與報名的聯絡人不一致，請至個案管理核對。');
    const linked = people.get(item.contact_id ?? viaRegistration);
    if (!linked) throw new Error('仍有舊案無法連到聯絡人，請至個案管理核對。');
    if (['active','paused'].includes(item.status)) linked.active++;
    linked.history += item.service_records.filter(r=>!r.archived_at).length;
  }
  return {
    people: [...people.values()],
    slots: slots.data.map(s=>({id:s.id,title:s.title,startsAt:s.starts_at,capacity:s.capacity,bookedCount:s.booked_count,status:s.status})),
    rows: contacts.data.flatMap(c=>c.registrations.filter(r=>!r.archived_at).map(r=>({
      id:r.id,name:c.display_name,contact:c.id,slots:r.session_ids??[],status:r.status,
      released:Boolean(r.capacity_released_at),
      mail:mapMailStatus(r.email_threads??[],r.attendance_confirmations??[])?.effective??'not_sent'
    })))
  };
}

export default function ReviewDeskPage() {
  const [refresh,setRefresh] = useState(0);
  const [data,setData] = useState<Snapshot>();
  const [error,setError] = useState('');
  const demo = import.meta.env.DEV && !supabase;
  useEffect(()=>{
    if (demo) return;
    let live = true;
    setError('');
    setData(undefined);
    loadSnapshot().then(result=>{if(live)setData(result)}).catch(e=>{if(live)setError(e.message)});
    return ()=>{live=false};
  },[refresh,demo]);
  const retry = ()=>setRefresh(n=>n+1);
  if (demo) return <ReviewDesk data={sample} demo/>;
  if (error) return <p role="alert">{error} <button onClick={retry}>重試</button></p>;
  if (!data) return <p role="status">正在核對報名與場次…</p>;
  return <ReviewDesk data={data} refresh={retry}/>;
}
