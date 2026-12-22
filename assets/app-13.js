'use strict';
// Shared website configuration. Access codes are never embedded in the website.
const CLOUD_ENDPOINT='https://htb-pho-diem-api.hoanghai9107.workers.dev';
let cloudRole=null,cloudBusy=false,cloudAccess='',cloudActive=true,cloudTimer=null,cloudApplying=false,cloudGeneration=0,cloudConflict=false;
let cloudState={endpoint:CLOUD_ENDPOINT,revision:null,dirty:records.length>0};
try{const state=JSON.parse(localStorage.getItem(KEY)||'null')?.cloudSync;if(state?.endpoint===CLOUD_ENDPOINT&&(state.revision===null||Number.isInteger(state.revision)&&state.revision>=0)&&typeof state.dirty==='boolean')cloudState=state;}catch{}
if(KEY==='hoclieu.public.v1')cloudState={endpoint:CLOUD_ENDPOINT,revision:null,dirty:false};
function cloudLocalState(){return {...cloudState,dirty:cloudApplying?cloudState.dirty:true};}
let cloudLastError=false;
function cloudUpdateBadge(){$('cloudBadge').textContent=cloudBusy?'☁ Đang đồng bộ':cloudConflict?'☁ Cần xử lý dữ liệu':!cloudActive?'☁ Chưa xác thực':cloudLastError?'☁ Chưa đồng bộ':cloudState.dirty?'☁ Điểm chờ lưu':cloudRole?'☁ Đã đồng bộ':'☁ Chờ kết nối';window.dispatchEvent(new Event('htb-cloud-status'));}
function cloudMessage(text,error=false){cloudLastError=error;$('cloudStatus').textContent=text;$('cloudStatus').classList.toggle('has-error',error);$('cloudBadge').title=text;cloudUpdateBadge();}
function cloudButtons(){for(const id of ['cloudConnect','cloudDisconnect','cloudLoad','cloudSave'])$(id).disabled=cloudBusy;$('cloudLoad').disabled=cloudBusy||!cloudRole;$('cloudSave').disabled=cloudBusy||cloudRole!=='editor'||cloudConflict;cloudUpdateBadge();}
function updateCloudMeta(data){$('cloudRemoteCount').textContent='Kho cloud: '+number(data.count||0)+' lượt điểm';$('cloudRevision').textContent='Phiên bản: '+data.revision+(data.updatedAt?' · '+new Date(data.updatedAt).toLocaleString('vi-VN'):'');}
function persistCloudState(){cloudApplying=true;try{if(!save(records,settings))throw Error('Không lưu được trạng thái đồng bộ trên trình duyệt.');}finally{cloudApplying=false;}}
async function cloudRequest(path,method='GET',body){const res=await fetch(CLOUD_ENDPOINT+(!cloudAccess?'/public':'')+path,{method,headers:{...(cloudAccess?{Authorization:'Bearer '+cloudAccess}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout(45000)});let data;try{data=await res.json();}catch{throw Error('API chưa trả về JSON. Kiểm tra cấu hình Worker.');}if(!res.ok){const e=Error(data.error||'Không kết nối được kho dữ liệu.');e.status=res.status;throw e;}return data;}
function queueCloud(delay=1000){clearTimeout(cloudTimer);if(cloudActive&&location.protocol!=='file:')cloudTimer=setTimeout(()=>syncCloud(),delay);}
function cloudFailure(e){if(e.status===401){cloudActive=false;cloudRole=null;cloudAccess='';$('cloudCode').value='';try{localStorage.removeItem('htb.cloud.code');sessionStorage.removeItem('htb.cloud.code');}catch{}cloudMessage('Worker chưa hỗ trợ chế độ xem tự động hoặc mã quản lý không hợp lệ. Cập nhật Worker theo hướng dẫn trong gói; người xem không cần mã.',true);}else if(e.status===409){cloudConflict=true;cloudMessage('Có bản cập nhật từ máy khác. Điểm trên máy được giữ lại, chưa ghi đè cloud. Tải Excel sao lưu rồi lấy bản cloud mới và nhập bổ sung.',true);}else{cloudMessage(e.message+(KEY==='hoclieu.public.v1'?' Chưa tải được dữ liệu cloud mới; giữ dữ liệu đang xem trong phiên này và sẽ tự thử lại.':' Điểm chưa đồng bộ vẫn được giữ trên máy; sẽ tự thử lại. Nếu lỗi mạng kéo dài, kiểm tra ALLOWED_ORIGINS của Worker.'),true);}}
async function fetchCloudData(){const value=await cloudRequest('/dataset');if(!Number.isInteger(value.revision)||value.revision<0)throw Error('Phiên bản dữ liệu cloud không hợp lệ.');if(value.settings===null&&Array.isArray(value.records)&&!value.records.length)return {...value,empty:true};return {...value,...validateCloudPayload(value)};}
function applyCloudData(value){
 const publicView=KEY==='hoclieu.public.v1',previous=cloudState;
 cloudState={endpoint:CLOUD_ENDPOINT,revision:value.revision,dirty:false};
 // Public viewers use the validated cloud snapshot in memory. A large anonymous
 // dataset can exceed localStorage quota on mobile; caching must not block viewing.
 if(!publicView){cloudApplying=true;try{if(!save(value.empty?records:value.records,value.empty?settings:value.settings)){cloudState=previous;throw Error('Không lưu được bản cloud trên trình duyệt.');}}finally{cloudApplying=false;}}
 if(!value.empty||publicView){records=value.empty?[]:value.records;if(!value.empty)settings=value.settings;demo=false;refreshFilters(false);render();renderRaw();renderSettings();initCopyControls();}
 if(publicView){try{localStorage.removeItem(KEY);}catch{} }
 cloudConflict=false;updateCloudMeta({...value,count:value.empty?0:value.records.length});
}

function sameDataset(value){if(value.empty)return !records.length;const sort=a=>a.map(r=>[key(r),r.score,r.thiTN||'']).sort((a,b)=>a[0].localeCompare(b[0]));return JSON.stringify(sort(records))===JSON.stringify(sort(value.records))&&JSON.stringify(settings)===JSON.stringify(value.settings);}
async function uploadCloud(){const body={...validateCloudPayload({records,settings}),revision:cloudState.revision},generation=cloudGeneration;cloudMessage('Đang tự lưu điểm lên Cloudflare…');const result=await cloudRequest('/dataset','POST',body);if(!Number.isInteger(result.revision)||result.revision!==body.revision+1)throw Error('Cloud trả về phiên bản lưu không hợp lệ.');if(settings.hqgdAssignments?.length){const verify=await fetchCloudData();if(JSON.stringify(verify.settings?.hqgdAssignments)!==JSON.stringify(body.settings.hqgdAssignments))throw Error('Worker chưa lưu phân công HQGD. Hãy cập nhật cloudflare-worker.mjs của gói mới; bản phân công trên máy vẫn được giữ.');}cloudState={endpoint:CLOUD_ENDPOINT,revision:result.revision,dirty:cloudGeneration!==generation};persistCloudState();updateCloudMeta(result);cloudMessage(cloudState.dirty?'Đang có điểm mới, sẽ tiếp tục đồng bộ…':'Đã tự lưu '+number(result.count)+' lượt điểm lên Cloudflare.');}
async function syncCloud(){if(cloudBusy||!cloudActive||location.protocol==='file:')return;clearTimeout(cloudTimer);if(navigator.onLine===false){cloudMessage(KEY==='hoclieu.public.v1'?'Mất mạng. Giữ dữ liệu đang xem trong phiên này; tự tải cloud khi có mạng.':'Mất mạng. Điểm chờ lưu được giữ trên máy, sẽ tự gửi lại khi có mạng.',true);queueCloud(30000);return;}cloudBusy=true;cloudButtons();cloudMessage('Đang đồng bộ Cloudflare…');try{
 const info=await cloudRequest('/status');if(!['editor','viewer'].includes(info.role)||!Number.isInteger(info.revision)||info.revision<0)throw Error('API không đúng phiên bản kho dữ liệu.');cloudRole=info.role;$('cloudRole').textContent='Quyền: '+(cloudRole==='editor'?'Tự tải và tự lưu điểm':'Chỉ xem · Tự tải điểm');updateCloudMeta(info);
 if(cloudAccess&&KEY==='hoclieu.public.v1'){localStorage.setItem('htb.cloud.code',cloudAccess);location.reload();return;}
 if(cloudAccess)try{localStorage.setItem('htb.cloud.code',cloudAccess);sessionStorage.removeItem('htb.cloud.code');}catch{}
 if(cloudState.dirty){
  if(cloudRole!=='editor'){cloudMessage('Mã chỉ đọc: điểm trên máy chưa được lưu cloud. Dùng mã ghi để đồng bộ thay đổi.',true);return;}
  if(cloudState.revision!==info.revision){
   if(info.revision===0&&cloudState.revision===null){cloudState.revision=0;persistCloudState();}
   else{const generation=cloudGeneration,value=await fetchCloudData();if(generation!==cloudGeneration)return;if(sameDataset(value)){applyCloudData(value);cloudMessage('Dữ liệu trên máy đã khớp Cloudflare.');return;}cloudConflict=true;cloudMessage('Điểm trên máy và cloud khác nhau. Đã giữ cả hai bản. Tải Excel sao lưu, lấy bản cloud mới rồi nhập bổ sung để tiếp tục tự lưu.',true);return;}
  }
  if(!cloudConflict)await uploadCloud();
 }else if(cloudState.revision!==info.revision){const generation=cloudGeneration,value=await fetchCloudData();if(generation!==cloudGeneration||cloudState.dirty)return;applyCloudData(value);cloudMessage(value.empty?'Cloud chưa có điểm. Nhập Excel để hệ thống tự lưu lên cloud.':'Đã tự tải '+number(records.length)+' lượt điểm từ Cloudflare.');}
 else{cloudConflict=false;cloudMessage(KEY==='hoclieu.public.v1'?'Đang xem '+number(records.length)+' lượt điểm từ Cloudflare. Tự kiểm tra dữ liệu mới mỗi 30 giây; không cần lưu toàn bộ điểm vào bộ nhớ trình duyệt.':'Đã đồng bộ Cloudflare. Điểm mới sẽ tự lưu, dữ liệu cloud được kiểm tra mỗi 30 giây.');}
 }catch(e){cloudFailure(e);}finally{cloudBusy=false;cloudButtons();if(cloudActive)queueCloud(cloudState.dirty&&!cloudConflict&&cloudRole==='editor'?3000:30000);}
}
$('cloudConnect').onclick=()=>{const code=$('cloudCode').value.trim();if(code&&(code.length<32||code.length>256))return cloudMessage('Mã truy cập phải có từ 32 đến 256 ký tự.',true);cloudAccess=code;cloudActive=true;cloudConflict=false;syncCloud();};
$('cloudDisconnect').onclick=()=>{cloudActive=false;clearTimeout(cloudTimer);cloudRole=null;cloudAccess='';$('cloudCode').value='';try{localStorage.removeItem('htb.cloud.code');sessionStorage.removeItem('htb.cloud.code');}catch{}if(KEY==='hoclieu.v1'){location.reload();return;}$('cloudRole').textContent='Quyền: chưa xác định';cloudMessage('Đã đăng xuất kho và xóa mã đã nhớ. Điểm chờ lưu trên máy được giữ nguyên.');cloudButtons();};
$('cloudLoad').onclick=async()=>{if(!cloudRole||cloudBusy)return;if(cloudState.dirty&&!confirm('Máy đang có điểm chưa lưu lên cloud. Hãy tải Excel sao lưu trước. Tiếp tục thay bằng dữ liệu cloud?'))return;cloudBusy=true;cloudButtons();const generation=cloudGeneration;try{const value=await fetchCloudData();if(generation!==cloudGeneration)throw Error('Điểm vừa thay đổi trong lúc tải. Đã giữ điểm trên máy; hãy thử lại.');if(value.empty&&records.length)throw Error('Cloud đang trống. Đã giữ điểm trên máy để tránh mất dữ liệu.');applyCloudData(value);cloudMessage('Đã lấy bản cloud mới. Tự đồng bộ đang bật.');}catch(e){cloudFailure(e);}finally{cloudBusy=false;cloudButtons();queueCloud(30000);}};
$('cloudSave').onclick=()=>{if(cloudRole!=='editor'||cloudBusy||cloudConflict)return;cloudState.dirty=true;persistCloudState();syncCloud();};
$('cloudBackupLocal').onclick=backup;$('cloudBadge').onclick=()=>showPage('cloud');
window.addEventListener('htb-data-saved',()=>{if(cloudApplying)return;if(KEY==='hoclieu.public.v1'){cloudMessage('Chế độ xem: thay đổi này chỉ nằm trên máy. Xác thực mã ghi để cập nhật kho chung.',true);return;}cloudGeneration++;cloudState={...cloudState,dirty:true};cloudMessage('Điểm đã lưu trên máy, đang chờ tự lưu lên Cloudflare.');queueCloud();});
$('cloudUrl').value=CLOUD_ENDPOINT;$('cloudUrl').readOnly=true;
try{cloudAccess=localStorage.getItem('htb.cloud.code')||sessionStorage.getItem('htb.cloud.code')||'';$('cloudCode').value=cloudAccess;}catch{}
function resumeCloud(){if(cloudActive&&!cloudBusy)queueCloud(200);}
window.addEventListener('online',resumeCloud);window.addEventListener('focus',resumeCloud);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')resumeCloud();});
if(location.protocol==='file:')cloudMessage('Bản offline giữ điểm trên máy. Mở website HTTPS để tự đồng bộ với Cloudflare.',true);else syncCloud();cloudButtons();
