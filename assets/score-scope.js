'use strict';
window.scoreScope=(()=>{
 const storageKey='htb.local.studentLinks.v1';
 let include=false, links=new Map(), warning='', cache=new Map();
 try{links=new Map(JSON.parse(localStorage.getItem(storageKey)||'[]'))}catch{warning='Không đọc được liên kết mã. Hãy nhập lại file điểm có họ tên.'}
 const studentKey=r=>JSON.stringify([r.year,canonicalClass(r.class),String(r.student).trim()]);
 function register(pairs){
  if(!pairs.length)return;
  for(const [r,name] of pairs)links.set(studentKey(r),internalCopyId(r.year,canonicalClass(r.class),name));
  try{localStorage.setItem(storageKey,JSON.stringify([...links]));warning=''}catch{warning='Không đủ bộ nhớ để giữ liên kết mã sau khi đóng trang.'}
 }
 function matches(r){
  if(!excludedStudents.length)return false;
  if(!cache.has(r.year)){
   const ids=new Set();
   for(const e of excludedStudents){
    const c=canonicalClass(e.class);
    ids.add(JSON.stringify([c,internalCopyId(r.year,c,e.name)]));
    if(e.code)ids.add(JSON.stringify([c,e.code]));
   }
   cache.set(r.year,ids);
  }
  const ids=cache.get(r.year),c=canonicalClass(r.class),id=String(r.student).trim();
  if(ids.has(JSON.stringify([c,id])))return true;
  const mapped=links.get(studentKey(r));
  return mapped?ids.has(JSON.stringify([c,mapped])):isExcludedStudent(r.name||id,c);
 }
 function apply(rows){return include||!excludedStudents.length?rows:rows.filter(r=>!matches(r))}
 const panels=['dashboard','hqgd'].map(id=>{
  const el=document.createElement('div');
  el.className='filtercard score-scope';
  el.innerHTML='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b>Học sinh trong danh sách không tính điểm</b><button class="btn" type="button">Thống kê luôn</button><button class="btn" type="button">Bỏ qua</button></div><div role="status" style="font-size:13px;line-height:1.6;margin-top:8px"></div>';
  $(id).querySelector('.filtercard').before(el);
  el.querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>{include=i===0;render()});
  return el;
 });
 function update(){
  panels.forEach((el,i)=>{
   el.querySelectorAll('button').forEach((btn,j)=>{
    const active=include===(j===0);
    btn.classList.toggle('primary',active);btn.setAttribute('aria-pressed',String(active));
    btn.textContent=(active?'✓ ':'')+(j?'Bỏ qua':'Thống kê luôn');
   });
   const y=$(i?'hqYear':'year').value,g=$('hqGrade').value;
   const tn=!i&&isGrade12Scope()?$('thiTN').value:'';const rows=i?records.filter(r=>r.year===y&&(!g||String(r.grade)===g)&&!r.tnExcluded):unfilteredScope().filter(r=>!tn||isCommonTNSubject(r.subject)||r.thiTN===$('thiTN').value);
   const n=rows.filter(matches).length;
   const msg=rows.some(r=>String(r.student).startsWith('VIEW-'))&&excludedStudents.length&&!n?'Mã đã ẩn. Chưa đối chiếu được danh sách, cả hai chế độ đang cho cùng kết quả.':exclusionLoadError?'Danh sách lỗi. Chưa thể bỏ qua học sinh.':!excludedStudents.length?'Chưa có danh sách. Nhập tại mục Sao chép vào file mẫu.':
   (i?'Cả năm, mọi môn và kỳ trong phạm vi khối':'Theo bộ lọc')+' · '+number(n)+' / '+number(rows.length)+' lượt điểm khớp danh sách.'+(!n&&rows.length?' Kiểm tra mã học sinh hoặc nhập lại đủ điểm có họ tên.':'');
   el.querySelector('[role=status]').textContent=(include?'Tính cả danh sách':'Bỏ qua các dòng khớp')+' · '+msg+' '+warning;
  });
 }
 return {apply,register,update,reset(){cache.clear();render()}};
})();
render();
