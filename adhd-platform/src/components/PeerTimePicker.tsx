import type { FormField, SessionSlot } from '@contracts/types';
import { normalizeOptions, type FormAnswer } from '@/features/form-engine/form-utils';
import './service-year.css';

type Props = {
  sessions: SessionSlot[];
  field: FormField;
  value: FormAnswer;
  error?: string;
  change: (ids: string[]) => void;
};

function localTime(iso: string) {
  return new Date(Date.parse(iso) + 8 * 3600000).toISOString();
}

export function PeerTimePicker({sessions, field, value, error, change}: Props) {
  const options = normalizeOptions(field.options);
  const chosen = new Set(Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);
  const groups = new Map<string, SessionSlot[]>();
  for (const s of sessions) {
    const date = localTime(s.startsAt).slice(0,10);
    groups.set(date, [...(groups.get(date) ?? []), s]);
  }
  const option = (s: SessionSlot) => options.find(o => o.value === s.id);
  const toggle = (items: SessionSlot[], check: boolean) => {
    const next = new Set(chosen);
    items.forEach(s => check ? next.add(s.id) : next.delete(s.id));
    change(sessions.filter(s => next.has(s.id) && option(s) && !option(s)?.disabled).map(s => s.id));
  };
  const clock = (iso:string) => localTime(iso).slice(11,16);
  return <fieldset className="sy-picker" aria-describedby={error ? 'sy-required' : undefined}>
    <legend>選擇場次 <small>必填</small></legend>
    <p>各場獨立報名，可跨日複選。只想參加同儕聚會，直接勾選 15:30 就好。</p>
    {error && <p role="alert" id="sy-required">請至少選一場</p>}
    {[...groups].map(([date,items])=>{
      const selected = items.filter(s=>chosen.has(s.id));
      const both = selected.length===2;
      return <fieldset key={date} className="sy-date" data-date={date}>
        <legend>{date.slice(5).replace('-','/')}（{'日一二三四五六'[new Date(date).getUTCDay()]}）</legend>
        {items.length===2 && <button type="button" disabled={items.some(s=>!option(s) || option(s)?.disabled)}
          onClick={()=>toggle(items,!both)}>{both?'取消兩場':'兩場都選'}</button>}
        <div className="sy-pair">
          {items.map(s=>{
            const o=option(s);
            const disabled=!o || !!o.disabled;
            const checked=chosen.has(s.id);
            return <label className={(s.title==='大A新手場'?'sy-early':'sy-late')+(checked?' sy-selected':'')} key={s.id}>
              <input type="checkbox" name={field.key} value={s.id} checked={checked} disabled={disabled}
                onChange={e=>toggle([s],e.target.checked)} />
              <b>{s.title}</b><span>{clock(s.startsAt)}–{clock(s.endsAt)}</span>
              <small>{disabled?'已停止受理':o.label.split('（').slice(-1)[0].replace(/）$/,'')}</small>
            </label>
          })}
        </div>
        <p role="status">{both?'✓ 兩場都參加　14:00–17:00':selected.length?'✓ 只參加'+selected[0].title+'　'+clock(selected[0].startsAt)+'–'+clock(selected[0].endsAt):'可單選一場，也可兩場都選'}</p>
      </fieldset>
    })}
  </fieldset>
}
