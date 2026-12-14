import type { Snapshot } from './ReviewDesk';
export const sample:Snapshot = {
  people:['A','B','C','D'].map((id,i)=>({id,name:'示範家庭 '+id,active:i%2===0?1:0,history:4-i})),
  slots:[
    {id:'a',title:'家長諮詢',startsAt:'2027-01-09T10:00:00+08:00',capacity:4,bookedCount:2,status:'open'},
    {id:'b',title:'互助聚會',startsAt:'2027-01-15T19:30:00+08:00',capacity:2,bookedCount:2,status:'full'},
    {id:'c',title:'心理師諮詢',startsAt:'2027-01-23T14:00:00+08:00',capacity:1,bookedCount:1,status:'cancelled'}
  ],
  rows:[
    {id:'1',name:'示範家庭 A',contact:'A',slots:['a'],status:'pending',mail:'not_sent',released:true},
    {id:'2',name:'示範家庭 B',contact:'B',slots:['b'],status:'pending',mail:'replied_pending',released:false},
    {id:'3',name:'示範家庭 C',contact:'C',slots:['c'],status:'confirmed',mail:'reschedule_requested',released:false},
    {id:'4',name:'示範家庭 D',contact:'D',slots:['a'],status:'reviewing',mail:'overdue',released:false},
    {id:'5',name:'示範家庭 A',contact:'A',slots:['a','b'],status:'confirmed',mail:'attend_confirmed',released:false}
  ]
};
