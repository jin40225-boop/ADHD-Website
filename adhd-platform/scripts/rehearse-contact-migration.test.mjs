import test from 'node:test';
import assert from 'node:assert/strict';
import { rehearse } from './rehearse-contact-migration.mjs';

function fixture() {
  return {
    contacts:[{id:'a',display_name:'同名'},{id:'b',display_name:'同名'}],
    sessions:['1','2'].map(id=>({id,project_id:'p',capacity:1,booked_count:1})),
    registrations:[{id:'r',contact_id:'a',project_id:'p',session_ids:['1','2'],capacity_released_at:null},
      {id:'s',contact_id:'b',project_id:'p',session_ids:['1'],capacity_released_at:'2026-01-01'}],
    cases:[{id:'c',registration_id:'r',status:'active',project_id:'p'},{id:'d',contact_id:'b',status:'closed'}],
    service_records:[{id:'v',case_id:'d',archived_at:'2025-01-01'}],
    follow_up_tasks:[{id:'t',case_id:'c',project_id:'p'}],
    email_threads:[{id:'e',registration_id:'s'}],
    contact_groups:[{id:'g'}],contact_group_members:[{contact_id:'b',group_id:'g'}]
  };
}
test('同名不合併、多場分列、舊案依報名對接、封存資料保留、重跑結果一致',()=>{
  const x=fixture(), copy=structuredClone(x);
  const result=rehearse(x);
  assert.deepEqual(result.plan.focusCandidates,['a']);
  assert.equal(result.plan.registrationSessions.length,3);
  assert.equal(result.counts.service_records,1);
  assert.deepEqual(result,rehearse(x));
  assert.deepEqual(copy,x);
});
for(const [name,change] of Object.entries({
  重複主鍵:x=>x.contacts.push(x.contacts[0]),
  重複場次:x=>x.registrations[0].session_ids.push('1'),
  名額不符:x=>x.sessions[0].booked_count=0,
  舊案歸屬衝突:x=>x.cases[0].contact_id='b',
  缺少紀錄關聯:x=>x.service_records[0].case_id='none',
  任務跨計畫:x=>x.follow_up_tasks[0].project_id='q',
  缺聯絡人:x=>x.contacts.pop(),
  缺少名額欄位:x=>delete x.registrations[0].capacity_released_at,
  名冊重複:x=>x.contact_group_members.push(x.contact_group_members[0]),
  信件失聯:x=>x.email_threads[0].registration_id='none'
})) test(name,()=>{ const x=fixture();change(x);assert.equal(rehearse(x).plan,null); });
test('來源表缺漏不得當成空表',()=>assert.throws(()=>rehearse({})));
