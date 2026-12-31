'use strict';

// Parse quoted CSV (including multiline descriptions), retaining only the severity column.
function csvLevels(text) {
  let column=-1, cell='', row=[], quoted=false, first=true;
  const levels=[];
  for (let i=0; i<=text.length; i++) {
    const c=text[i]??'\n';
    if (c==='"') {
      if(quoted && text[i+1]==='"'){cell+='"';i++;}
      else quoted=!quoted;
    } else if (!quoted && (c===',' || c==='\n')) {
      row.push(cell.trim());
      cell='';
      if (c===',') continue;
      if(first) {
        column=row.findIndex(s=>s.toLowerCase()==='severity');
        if(column<0) throw Error();
        first=false;
      } else if(row.length>1 || row[0]) levels.push(row[column]);
      row=[];
    } else cell+=c;
  }
  if (quoted) throw Error();
  return levels;
}

function summarize(text,csv) {
  text=text.replace(/^\uFEFF/,'');
  const levels=['critical','high','medium','low','info'];
  const counts=[0,0,0,0,0,0];
  let entries;
  if(csv) entries=csvLevels(text);
  else {
    const json=JSON.parse(text);
    const rows=Array.isArray(json)?json:json?.findings??json?.vulnerabilities??json?.reports;
    if(!Array.isArray(rows)) throw Error();
    entries=rows.map(row=>row?.severity);
  }
  for(const value of entries) {
    const key=typeof value==='string'?value.trim().toLowerCase():'';
    const index=levels.indexOf(key==='informational'?'info':key);
    counts[index<0?5:index]++;
  }
  if(entries.length && counts[5]===entries.length) throw Error();
  return counts;
}

if(typeof module!=='undefined') module.exports={summarize};
else {
  const el=id=>document.getElementById(id);
  const fmt=new Intl.NumberFormat('vi-VN');
  async function refresh(){
    try{
      const res=await fetch('/stats',{cache:'no-store',signal:AbortSignal.timeout(3500)});
      if(!res.ok) throw Error();
      const {mode,counts,pending,failed,delivered,online,since,community}=await res.json();
      el('state').textContent='●  Cập nhật lúc '+new Date().toLocaleTimeString('vi-VN');
      el('state').className='';
      el('since').textContent='Từ '+new Date(since).toLocaleString('vi-VN');
      el('online').textContent=fmt.format(online);
      el('bar').max=community.goal;
      el('bar').value=Math.min(community.stars,community.goal);
      el('stars').textContent=fmt.format(community.stars)+' / '+community.goal+' sao';
      for(const key of ['visits','rounds','catches','rides','passengers']) el(key).textContent=fmt.format(counts[key]);
      el('sync').textContent=mode==='local'?'Chế độ nội bộ · Chưa gửi dữ liệu đến Strix.':
        'Strix đã xác nhận '+delivered+' gói · '+pending+' nhóm đang chờ · '+failed+' gói chưa được xác nhận';
    }catch{
      el('state').textContent='Mất kết nối · Số liệu có thể đã cũ';
      el('state').className='off';
    }
  }
  refresh();
  setInterval(refresh,5000);
  el('file').onchange=async event=>{
    const file=event.target.files[0];
    if(!file) return;
    if(file.size>4*1024*1024) {el('report').textContent='Chọn tệp dưới 4 MB.';return;}
    try{
      const text=await file.text();
      if(el('file').files[0]!==file) return;
      const counts=summarize(text,/\.csv$/i.test(file.name));
      const labels=['Rất nghiêm trọng','Cao','Trung bình','Thấp','Thông tin','Chưa phân loại'];
      el('report').textContent=counts.map((n,i)=>labels[i]+' '+n).join('   ·   ');
    }catch{
      if(el('file').files[0]===file) el('report').textContent='Chưa đọc được báo cáo. Kiểm tra định dạng và trường severity.'
    }
  };
}
