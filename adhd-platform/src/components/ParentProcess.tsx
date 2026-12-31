import { ArrowRight, Inbox, ClipboardList, MailCheck, Video } from 'lucide-react';
import './parent-process.css';

const steps = [
  { icon:Inbox, title:'收到報名表', detail:'你送出表單後，我們就會收到申請。這時還沒確定時段。' },
  { icon:ClipboardList, title:'志工進行篩選', detail:'同一時段可收多份申請。志工看過申請內容後，每個時段只錄取一組。' },
  { icon:MailCheck, title:'收到確認信', detail:'收到報名成功的確認信後，請核對信中的日期和時間。' },
  { icon:Video, title:'線上見面', detail:'報名成功後，我們會將 Google Meet 連結寄到你的信箱。當天請按連結加入。' },
];

export function ParentProcess({afterSubmit=false}:{afterSubmit?:boolean}) {
  return <section className={'parent-process'+(afterSubmit?' parent-process--sent':'')} aria-labelledby="parent-process-heading" id="after-registration">
    <h2 id="parent-process-heading">送出報名表後，接下來呢？</h2>
    <p className="pp-lead">送出表單後還要等候篩選。<strong>收到確認信，才算報名成功。</strong></p>
    <ol>
      {steps.map(({icon:Icon,title,detail},i)=><li key={title} aria-current={afterSubmit && i===0?'step':undefined}>
        <div className="pp-track" aria-hidden="true">
          <span><Icon size={30} strokeWidth={1.8} /></span>
          {i<steps.length-1 && <ArrowRight size={22} strokeWidth={2.3} className="pp-arrow" />}
        </div>
        <div className="pp-text">
          <h3><span>{i+1}</span>{title}</h3>
          {afterSubmit && i===0 && <strong className="pp-here">目前進度</strong>}
          <p>{detail}</p>
        </div>
      </li>)}
    </ol>
    <p className="pp-hint">送出後請保留完成畫面。系統不會立即寄出收件信，請留意後續的篩選結果。</p>
  </section>;
}
