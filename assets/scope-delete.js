'use strict';
(() => {
  const panel = $('deletePanel');
  const fields = ['delYear', 'delPeriod', 'delGrade', 'delSubject'].map($);
  const box = $('delClasses');
  const button = $('delSubmit');
  let shownRecords;
  let groups = new Map();

  function options(field, values, prompt, keep) {
    const old = field.value;
    field.replaceChildren(new Option(prompt, ''), ...values.map(value => new Option(value, value)));
    if (keep && values.includes(old)) field.value = old;
  }

  function selected() {
    return [...box.querySelectorAll('input:checked')].map(input => input.value);
  }

  function scopeLabel() {
    const [year, period, grade, subject] = fields.map(field => field.value);
    return [year, period, grade === '*' ? 'Tất cả khối' : 'Khối ' + grade,
      subject === '*' ? 'Tất cả môn' : subject].join(' · ');
  }

  function chosenRows() {
    const [year, period, grade, subject] = fields.map(field => field.value);
    const classes = new Set(selected());
    return records.filter(r => r.year === year && r.period === period &&
      (grade === '*' || String(r.grade) === grade) &&
      (subject === '*' || r.subject === subject) && classes.has(r.class));
  }

  function updateStatus() {
    const names = selected();
    const total = names.reduce((sum, name) => sum + groups.get(name), 0);
    const allowed = cloudRole === 'editor' && cloudActive && KEY === 'hoclieu.v1';
    button.disabled = !allowed || cloudBusy || cloudConflict || loading || !total;
    $('delWhole').disabled = !fields[0].value || !fields[1].value || !allowed || cloudBusy || cloudConflict || loading;
    $('delBackup').disabled = !allowed || !total || loading || cloudBusy || cloudConflict;
    const whole = total && fields[2].value === '*' && fields[3].value === '*' && names.length === groups.size;
    button.textContent = whole ? 'Xóa toàn bộ đợt ' + fields[1].value : 'Xóa điểm đã chọn';
    $('delStatus').textContent = !allowed ? 'Vào Kho dữ liệu Cloudflare và xác thực bằng mã quản lý để xóa điểm.'
      : cloudConflict ? 'Có xung đột đồng bộ. Kiểm tra Kho dữ liệu Cloudflare trước khi xóa.'
      : total ? scopeLabel() + ' · ' + names.length + ' lớp · ' + number(total) + ' lượt điểm sẽ bị xóa.'
      : 'Chọn năm học, đợt và phạm vi cần xóa.';
  }

  function rebuild(changed = -1) {
    shownRecords = records;
    let rows = records;
    const keys = ['year', 'period', 'grade', 'subject'];
    fields.forEach((field, i) => {
      const values = [...new Set(rows.map(row => String(row[keys[i]])))].sort((a,b) =>
        i === 1 ? PERIODS.indexOf(a) - PERIODS.indexOf(b) : a.localeCompare(b,'vi',{numeric:true}));
      if (i > changed) {
        options(field, values, ['Chọn năm học','Chọn đợt','Chọn khối','Chọn môn'][i], changed === -1);
        if (i >= 2 && values.length) field.add(new Option(i === 2 ? 'Tất cả khối' : 'Tất cả môn', '*'), 1);
      }
      const value = field.value;
      if (!(i >= 2 && value === '*')) rows = rows.filter(row => String(row[keys[i]]) === value);
    });
    groups = new Map();
    for (const row of rows) groups.set(row.class, (groups.get(row.class) || 0) + 1);
    box.replaceChildren();
    for (const name of [...groups.keys()].sort((a,b) => a.localeCompare(b,'vi',{numeric:true}))) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = name;
      label.append(input, ' ' + name + ' (' + groups.get(name) + ' lượt)');
      box.append(label);
    }
    $('delAll').disabled = $('delNone').disabled = !groups.size;
    updateStatus();
  }

  fields.forEach((field, index) => field.onchange = () => rebuild(index));
  box.onchange = updateStatus;
  for (const id of ['delAll','delNone']) $(id).onclick = () => {
    for (const input of box.querySelectorAll('input')) input.checked = id === 'delAll';
    updateStatus();
  };
  panel.ontoggle = () => { if (panel.open) rebuild(); };
  window.addEventListener('htb-cloud-status', () => {
    if (!panel.open) return;
    if (shownRecords !== records) rebuild();
    else updateStatus();
  });

  $('delWhole').onclick = () => {
    updateStatus(); if ($('delWhole').disabled) return;
    if (shownRecords !== records) { rebuild(); return toast('Dữ liệu đã đổi. Vui lòng chọn lại.'); }
    if (!fields[0].value || !fields[1].value) return;
    fields[2].value = '*';
    rebuild(2);
    fields[3].value = '*';
    rebuild(3);
    $('delAll').click();
  };

  $('delBackup').onclick = () => {
    if (shownRecords !== records) { rebuild(); return toast('Dữ liệu đã đổi. Vui lòng chọn lại.'); }
    updateStatus();
    if ($('delBackup').disabled) return;
    const rows = chosenRows();
    if (!rows.length) return;
    exportBook([HEADERS,...rows.map(r=>[r.year,r.period,r.grade,r.class,r.subject,r.student,r.score,r.thiTN||''])],
      'Sao_luu_'+fields[0].value+'_'+plainKey(fields[1].value)+'_'+rows.length+'_luot.xlsx');
  };

  button.onclick = () => {
    if (shownRecords !== records) { rebuild(); return toast('Dữ liệu vừa thay đổi. Vui lòng chọn lại lớp.'); }
    updateStatus();
    if (button.disabled) return;
    const remove = new Set(chosenRows());
    const count = remove.size;
    if (!count) return;
    const details = selected().map(name => name + ' (' + groups.get(name) + ')');
    const message = [scopeLabel(), details.length + ' lớp · ' + number(count) + ' lượt điểm',
      details.slice(0,12).join(', ') + (details.length > 12 ? '…' : ''),
      'Thao tác sẽ đồng bộ lên kho chung và xóa cả điểm đã có từ trước trong phạm vi này.',
      'Bạn có chắc muốn xóa?'].join('\n');
    if (!confirm(message)) return;
    const remaining = records.filter(r => !remove.has(r));
    if (!save(remaining)) return;
    records = remaining;
    demo = false;
    refreshFilters(false);
    render();
    renderRaw();
    rebuild();
    toast('Đã xóa ' + count + ' lượt điểm trên máy. Theo dõi trạng thái đồng bộ Cloudflare.');
  };
})();
