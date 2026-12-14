// 唯讀移轉演練。只在記憶體建立對照，不連資料庫、不寫檔、不列出個資。
const tables = ['contacts','registrations','sessions','cases','service_records','follow_up_tasks','email_threads','contact_groups','contact_group_members'];

export function rehearse(source) {
  const errors = {};
  function flag(reason) { errors[reason] = (errors[reason] ?? 0) + 1; }
  const index = {};
  const counts = {};
  for (const key of tables) {
    if (!Array.isArray(source[key])) throw new Error('缺少來源表 '+key);
    counts[key] = source[key].length;
    index[key] = new Map();
    for (const row of source[key]) {
      const id = key === 'contact_group_members' ? JSON.stringify([row.group_id,row.contact_id]) : row.id;
      if (!id || index[key].has(id)) flag(key+' 主鍵缺漏或重複');
      else index[key].set(id,row);
    }
  }
  function check(table,id,optional=false) {
    if (optional && id == null) return;
    if (!index[table].has(id)) flag(table+' 關聯缺漏');
    return index[table].get(id);
  }
  const registrationSessions = [];
  const seats = new Map();
  for (const r of source.registrations) {
    check('contacts',r.contact_id);
    if (!Array.isArray(r.session_ids)) { flag('場次格式錯誤'); continue; }
    if (!Object.hasOwn(r,'capacity_released_at')) flag('缺少名額釋放欄位');
    if (new Set(r.session_ids).size !== r.session_ids.length) flag('同筆報名場次重複');
    for (const id of r.session_ids) {
      const s = check('sessions',id);
      if (!s) continue;
      if (!r.project_id || r.project_id !== s.project_id) flag('場次跨計畫');
      registrationSessions.push({registration_id:r.id,session_id:id});
      if (r.capacity_released_at === null) seats.set(id,(seats.get(id)??0)+1);
    }
  }
  for (const s of source.sessions) {
    if (s.booked_count !== (seats.get(s.id)??0)) flag('名額對帳差異');
    if (s.booked_count > s.capacity) flag('超出場次容量');
  }
  const focus = new Set();
  const links = source.cases.map(c=>{
    const r = check('registrations',c.registration_id,true);
    if (r && (c.project_id!==r.project_id || (c.contact_id && c.contact_id!==r.contact_id))) flag('舊案與報名歸屬衝突');
    const id = c.contact_id ?? r?.contact_id;
    check('contacts',id);
    if (!c.archived_at && ['active','paused'].includes(c.status)) focus.add(id);
    return {case_id:c.id,contact_id:id};
  });
  for (const record of source.service_records) check('cases',record.case_id);
  for (const task of source.follow_up_tasks) {
    check('contacts',task.contact_id,true);
    const c=check('cases',task.case_id,true);
    const r=check('registrations',task.registration_id,true);
    if ([c,r].some(x=>x && x.project_id!==task.project_id)) flag('任務跨計畫');
    if (new Set([task.contact_id,c?.contact_id,r?.contact_id].filter(Boolean)).size>1) flag('任務歸屬衝突');
  }
  for (const thread of source.email_threads) check('registrations',thread.registration_id,true);
  for (const m of source.contact_group_members) {
    check('contacts',m.contact_id);
    check('contact_groups',m.group_id);
  }
  // 保留原始主鍵與封存紀錄。重點追蹤只產生候選名單，交由人員確認。
  const valid = !Object.keys(errors).length;
  return {counts,errors,valid,plan:valid?{links,registrationSessions,focusCandidates:[...focus]}:null};
}
