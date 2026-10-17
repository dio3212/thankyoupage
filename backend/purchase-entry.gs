// Receiver extension deployed with Apps Script version 7 on 2026-10-18.
// The routing branch and integration procedure are documented in backend/README.md.
// Uses the existing private SHEET_ID and jsonOk; no credentials belong here.
function handlePurchaseEntry(data) {
  var pages = ['thank-you-online-course', 'thank-you-inperson-course',
    'thank-you-inperson-course-levelh', 'thank-you-consult', 'thank-you-vip'];
  var answers = ["Google 搜尋結果", "FB IG 贊助廣告", "Threads", "Facebook／Instagram 一般貼文", "YouTube", "Email 電子報", "ChatGPT / AI", "官網其他頁面", "其他", "忘記／不確定"];
  var ref = String(data.order_ref || '');
  if (pages.indexOf(data.page) < 0 || answers.indexOf(data.entry_answer) < 0 ||
      data.survey_v !== '4' || (ref && !/^DIO[0-9A-F]{17}$/.test(ref))) {
    return jsonOk({ok: false, error: 'Invalid purchase_entry payload'});
  }
  function text(value, limit) {
    var s = String(value || '').slice(0, limit);
    return /^[\s]*[=+\-@]/.test(s) ? "'" + s : s;
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return jsonOk({ok: false, error: 'Busy; retry'});
  try {
    var book = SpreadsheetApp.openById(SHEET_ID);
    var sheet = book.getSheetByName('課程頁入口');
    var headers = ['時間', '訂單編號', '本次課程頁入口', '補充說明', '感謝頁', '問卷版本', 'User Agent'];
    if (!sheet) {
      sheet = book.insertSheet('課程頁入口');
      sheet.appendRow(headers);
      sheet.setFrozenRows(1);
    } else {
      var actual = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
      if (headers.some(function (h, i) { return actual[i] !== h; })) {
        return jsonOk({ok: false, error: 'Unexpected purchase_entry headers'});
      }
    }
    // Retries after a lost acknowledgement must not duplicate this order's Q3.
    if (ref && sheet.getLastRow() > 1) {
      var orders = sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues();
      if (orders.some(function (row) { return String(row[0]) === ref; })) {
        return jsonOk({ok: true, type: 'purchase_entry', duplicate: true});
      }
    }
    sheet.appendRow([
      Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy/MM/dd HH:mm:ss'),
      ref, data.entry_answer, text(data.entry_detail, 300), data.page,
      data.survey_v, text(data.user_agent, 500)
    ]);
    return jsonOk({ok: true, type: 'purchase_entry'});
  } finally {
    lock.releaseLock();
  }
}
