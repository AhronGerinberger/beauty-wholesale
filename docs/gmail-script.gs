/**
 * ביוטי סיטונאות – שליחת הזמנות במייל מה-Gmail של החנות.
 * מדביקים ב-https://script.google.com כשמחוברים לחשבון של החנות.
 */
var SHOP_EMAIL = 'beauti5884@gmail.com';   // לאן מגיעות ההזמנות
var CUSTOMER_COPY = true;                  // לשלוח גם עותק ללקוח
var MAX_CUSTOMER_PER_DAY = 30;             // תקרה יומית לעותקים (הגנה מפני ניצול)

/** מריצים פעם אחת: מבקש הרשאה, שולח מייל בדיקה ומדפיס את הסוד ל-Cloudflare */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SECRET', secret);
  }
  MailApp.sendEmail(SHOP_EMAIL, 'ביוטי סיטונאות – המייל מחובר', 'מעכשיו הזמנות מהאתר יגיעו לכאן.');
  Logger.log('MAIL_WEBHOOK_SECRET: ' + secret);
}

/** השרת של האתר קורא לכאן בכל הזמנה */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || data.secret !== secret) return reply(false);

    var mail = { to: SHOP_EMAIL, subject: data.subject, body: data.text, name: 'ביוטי סיטונאות' };
    if (data.replyTo) mail.replyTo = data.replyTo;
    if (data.pdf) mail.attachments = [Utilities.newBlob(Utilities.base64Decode(data.pdf), 'application/pdf', data.filename)];
    MailApp.sendEmail(mail);

    if (CUSTOMER_COPY && data.customer && underDailyLimit()) {
      try {
        var copy = { to: data.customer.to, subject: data.customer.subject, body: data.customer.text, name: 'ביוטי סיטונאות', replyTo: SHOP_EMAIL };
        if (mail.attachments) copy.attachments = mail.attachments;   // גם הלקוח מקבל את טופס ההזמנה ב-PDF
        MailApp.sendEmail(copy);
      } catch (err) {}
    }
    return reply(true);
  } catch (err) {
    return reply(false);
  }
}

function underDailyLimit() {
  var props = PropertiesService.getScriptProperties();
  var key = 'COPIES_' + Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'yyyyMMdd');
  var n = Number(props.getProperty(key) || 0);
  if (n >= MAX_CUSTOMER_PER_DAY) return false;
  props.setProperty(key, String(n + 1));
  return true;
}

function reply(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok: ok })).setMimeType(ContentService.MimeType.JSON);
}
