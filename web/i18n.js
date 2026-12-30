// English interface (Settings › لغة التطبيق). The app is written in Arabic; with English chosen, every piece of interface text
// is swapped for its English line here as it appears on screen (a MutationObserver), so app.js stays as it is.
// The Quran, tafsir, azkar, lessons and other book texts stay in Arabic. Keys: the Arabic text with numbers as #, a surah
// name as @ and a juz name as % (filled back in order, in English form).
(function () {
  var lang;
  try { lang = JSON.parse(localStorage.getItem("q.lang") || '"ar"'); } catch (e) { lang = "ar"; }
  window.LANG = lang === "en" ? "en" : "ar";
  if (window.LANG !== "en") return;
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
  document.documentElement.classList.add("en");

  var SURAH_EN = ["Al-Fatihah", "Al-Baqarah", "Ali 'Imran", "An-Nisa", "Al-Ma'idah", "Al-An'am", "Al-A'raf", "Al-Anfal", "At-Tawbah", "Yunus", "Hud", "Yusuf", "Ar-Ra'd", "Ibrahim", "Al-Hijr", "An-Nahl", "Al-Isra", "Al-Kahf", "Maryam", "Taha", "Al-Anbiya", "Al-Hajj", "Al-Mu'minun", "An-Nur", "Al-Furqan", "Ash-Shu'ara", "An-Naml", "Al-Qasas", "Al-'Ankabut", "Ar-Rum", "Luqman", "As-Sajdah", "Al-Ahzab", "Saba", "Fatir", "Ya-Sin", "As-Saffat", "Sad", "Az-Zumar", "Ghafir", "Fussilat", "Ash-Shura", "Az-Zukhruf", "Ad-Dukhan", "Al-Jathiyah", "Al-Ahqaf", "Muhammad", "Al-Fath", "Al-Hujurat", "Qaf", "Adh-Dhariyat", "At-Tur", "An-Najm", "Al-Qamar", "Ar-Rahman", "Al-Waqi'ah", "Al-Hadid", "Al-Mujadilah", "Al-Hashr", "Al-Mumtahanah", "As-Saff", "Al-Jumu'ah", "Al-Munafiqun", "At-Taghabun", "At-Talaq", "At-Tahrim", "Al-Mulk", "Al-Qalam", "Al-Haqqah", "Al-Ma'arij", "Nuh", "Al-Jinn", "Al-Muzzammil", "Al-Muddaththir", "Al-Qiyamah", "Al-Insan", "Al-Mursalat", "An-Naba", "An-Nazi'at", "'Abasa", "At-Takwir", "Al-Infitar", "Al-Mutaffifin", "Al-Inshiqaq", "Al-Buruj", "At-Tariq", "Al-A'la", "Al-Ghashiyah", "Al-Fajr", "Al-Balad", "Ash-Shams", "Al-Layl", "Ad-Duha", "Ash-Sharh", "At-Tin", "Al-'Alaq", "Al-Qadr", "Al-Bayyinah", "Az-Zalzalah", "Al-'Adiyat", "Al-Qari'ah", "At-Takathur", "Al-'Asr", "Al-Humazah", "Al-Fil", "Quraysh", "Al-Ma'un", "Al-Kawthar", "Al-Kafirun", "An-Nasr", "Al-Masad", "Al-Ikhlas", "Al-Falaq", "An-Nas"];
  var JUZ_AR = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر", "الحادي عشر", "الثاني عشر", "الثالث عشر", "الرابع عشر", "الخامس عشر", "السادس عشر", "السابع عشر", "الثامن عشر", "التاسع عشر", "العشرون", "الحادي والعشرون", "الثاني والعشرون", "الثالث والعشرون", "الرابع والعشرون", "الخامس والعشرون", "السادس والعشرون", "السابع والعشرون", "الثامن والعشرون", "التاسع والعشرون", "الثلاثون"];

  var WD = { "الأحد": "Sun", "الاثنين": "Mon", "الثلاثاء": "Tue", "الأربعاء": "Wed", "الخميس": "Thu", "الجمعة": "Fri", "السبت": "Sat" };
  var D = {
    // 5.19: toasts, confirm and text-field dialogs that had no English line
    "استؤنف التمرير التلقائي": "Auto-scroll resumed", "تابِع": "Follow along", "جارٍ تجهيز النموذج…": "Getting the model ready…", "جارٍ فتح الميكروفون…": "Opening the microphone…", "صدق الله العظيم": "Sadaqa Allahu al-'Azim",
    "القراءة بالصوت تعمل في تطبيق الهاتف فقط": "Voice reading works in the phone app only", "ابدأ القراءة": "Start reading",
    "يلزم إذن الميكروفون": "Microphone permission is needed", "يلزم إذن الميكروفون للقراءة بالصوت": "Microphone permission is needed to read by voice",
    "اقرأ آية…": "Recite an ayah…", "لم أتعرّف على الآية، اقرأ بضع كلمات أخرى": "Couldn't tell the ayah, recite a few more words", "أكمل القراءة…": "Keep reading…",
    "هذا الملف ليس نسخة احتياطية من التطبيق": "This file is not a backup of the app", "صوت الأذان يعمل على الهاتف": "The adhan sound plays on the phone",
    "أغلق التطبيق وانتظر دقيقة. إذا لم يصل الأذان، راجع الملاحظة تحت الزر.": "Close the app and wait a minute. If the adhan does not come, see the note under the button.",
    "تعذّر تحديد الموقع، اختر مدينتك": "Couldn't find your location, choose your city", "التنزيل متاح في تطبيق الهاتف فقط": "Downloads work in the phone app only",
    "التسجيل غير متاح على هذا الجهاز": "Recording is not available on this device", "يلزم إذن الميكروفون للتسجيل": "Microphone permission is needed to record",
    "توقّف الميكروفون لتسمع القارئ": "Mic off while the reciter plays",
    "سمّع من حفظك": "Recite from memory", "اكتب رقم من # لـ #": "Enter a number from # to #", "اكتب الذكر": "Write the dhikr", "العدد الذي تريد الوصول إليه": "The count you want to reach",
    "بدأت ختمة رمضان، ورد كل يوم حوالي # صفحة": "Ramadan khatma started, about # pages a day", "ستبدأ الخطة في أول رمضان": "The plan will start at the beginning of Ramadan",
    "حُفظت سورة @ للاستماع بدون إنترنت": "Surah @ saved for listening offline", "حُفظت الجزء % للاستماع بدون إنترنت": "Juz % saved for listening offline",
    "ستُفتح الآيات التالية تلقائيًا وأنت تسمّع": "The next ayahs open by themselves while you recite", "سينتهي الاختبار في آخر هذه الآيات": "The test ends at the last of these ayahs",
    "تحذف الملاحظة؟": "Delete the note?", "تحذف العلامة؟": "Delete the bookmark?",
    // 5.11 G1.8:strings the English scan (tools/qa/i18n_scan.js) found untranslated, and the G3.9 mic tips / mic test
    // 5.11 G7
    "ملي ثانية لكل فك": "ms per decode", "ملي ثانية لكل فك (# ث صوت)": "ms per decode (# s of audio)",
    // 5.11 G6: hifz hub, map picker, auto flip
    "بعد آخر آية ستُفتح الآيات التالية والميكروفون يعمل": "After the last ayah the next ayat open, with the mic still on", "سينتهي الاختبار عند آخر آية وتظهر النتيجة": "The test ends at the last ayah and shows the score",
    "#٪ تذكّرت # من # كلمة · أكمل": "#% · remembered # of # words · go on",
    "سورة @ · صفحة #": "Surah @ · page #", "@ · #": "@ · #", "ابدأ من الآية": "Start from ayah", "من الآية #": "From ayah #", "السورة": "Surah", "اختبار على المصحف": "Test on the mushaf", "اختبار بالكلمات": "Test with hidden words",
    "افتح الصفحة": "Open the page", "إلغاء": "Cancel", "قلب تلقائي": "Auto flip", "قلب الصفحة تلقائي": "Turn the page by itself", "انتهت الصفحة": "Page done",
    "ستُقلب الصفحة تلقائيًا في آخرها": "The page will turn by itself at its end", "لن تُقلب الصفحة: ينتهي الاختبار في آخر الصفحة": "No auto flip: the test ends at the end of the page",
    "كل مربع صفحة، وللصفحة التي فيها أكثر من سورة مربع لكل سورة. اضغط على المربع لتفتح آياته في المصحف، واضغط ضغطة طويلة لتختبر نفسك فيها. «محتاجة مراجعة» إذا كانت آخر مراجعة قبل أكثر من # يوم أو نتيجة الاختبار أقل من #٪.": "Each box is a page; a page with more than one surah has a box per surah. Tap a box to open its ayat in the mushaf, long-press it to test yourself on them. «Needs review» if the last review was more than # days ago or the test score is under #%.",
    // 5.11 G5: the stats screen
    "الإحصائيات": "Statistics", "اليوم # صفحة · آخر # أيام # صفحة": "Today # pages · last # days # pages", "صفحات محفوظة": "Pages memorised",
    "آية سُمعت": "Ayahs recited", "آية للمراجعة": "Ayahs to review", "اختبار بالصوت": "Voice tests", "دقة التسميع": "Recitation accuracy",
    "آخر الاختبارات": "Latest tests", "#/#/# · # آية · # خطأ": "#/#/# · # ayahs · # mistakes", "مقطع سُمع": "Pieces heard", "كلمة سُمعت": "Words heard",
    "لا توجد قراءة بالميكروفون بعد في آخر # أيام. تُحسب هذه الأرقام على الهاتف فقط.": "No recitation with the mic in the last # days yet. These numbers are counted on the phone only.",
    "التسميع صح": "Recited correctly", "المتابعة في الصفحة": "Followed on the page", "الفهرس والبحث وجدا الآية": "Index & search found the ayah",
    "الكلمات المسموعة كل يوم": "Words heard per day", "تسجيلات الصوت": "Voice recordings", "مفعّلة": "On", "معطّلة": "Off",
    "آخر # أيام، على الهاتف فقط. إذا كانت النسبة منخفضة فجرّب مكانًا أهدأ أو «اختبار الميكروفون» في الإعدادات.": "Last # days, on the phone only. If a rate is low, try a quieter place or «Mic test» in Settings.",
    "المساعدة في التحسين": "Helping improve", "بانتظار الرفع": "Waiting to upload", "لم يُحفظ": "Not kept",
    // 5.11 QA: the hifz test screen (surah list «١٢. يوسف», progress line, buttons)
    "#. @": "#. @", "#٪ محفوظ · # آية للمراجعة": "#% memorised · # ayahs to review", "خريطة الحفظ ←": "Memorisation map →", "سجّل": "Record", "أظهر": "Show",
    "الحفظ": "Memorisation", "القراءة والختمة": "Reading and khatma", "التجويد والقراءات": "Tajweed and qira'at", "أدعية وعبادات": "Duas and worship",
    "اقرأ آية وأنا أفتحها": "Recite an ayah and I'll open it", "القراءة بالصوت": "Read by voice", "مصحف المدينة": "Madinah Mushaf",
    "التعرّف على التلاوة": "Recitation recognition", "اختبار الميكروفون": "Mic test", "اختبر": "Test", "لا": "No",
    "عند موافقتك يحفظ التطبيق مقاطع قصيرة من تسميعك وقراءتك بالمايك ويرسلها بدون اسم أو حساب، لنحسّن التعرّف على التلاوة لكل القرّاء. تُرفع على wifi فقط إلا إذا سمحت بباقة البيانات، ويمكنك الإلغاء ومسح تسجيلاتك في أي وقت.": "If you agree, the app keeps short clips of your recitation and your mic reading and sends them with no name or account, to improve recitation recognition for every reciter. They upload on Wi-Fi only unless you allow mobile data, and you can stop and delete your recordings at any time.",
    "الهيئة المصرية العامة للمساحة": "Egyptian General Authority of Survey", "أم القرى (مكة المكرمة)": "Umm al-Qura (Makkah)", "رابطة العالم الإسلامي": "Muslim World League",
    "جامعة العلوم الإسلامية بكراتشي": "University of Islamic Sciences, Karachi", "أمريكا الشمالية (ISNA)": "North America (ISNA)", "الإمارات (دبي)": "UAE (Dubai)", "قطر": "Qatar",
    "استمع للآيات": "Listen to the ayahs", "+ ذكر خاص بك": "+ Your own dhikr", "عدد…": "Count…", "اسم الختمة": "Khatma name",
    "المصحف في هذا التطبيق برواية حفص عن عاصم.": "The mushaf in this app follows the Hafs 'an 'Asim narration.",
    "أصل الكتاب «التيسير» لأبي عمرو الداني في القراءات السبع، وزاد عليه ابن الجزري القراءات الثلاث (أبا جعفر ويعقوب وخلفًا) وما يبدأ بقوله «قلت».": "The book is based on «At-Taysir» by Abu 'Amr ad-Dani on the seven readings; Ibn al-Jazari added the other three (Abu Ja'far, Ya'qub and Khalaf) and the notes that begin with «I say».",
    "افتح أي آية (اضغط عليها ثم «تفسير وإعراب ومعاني») واختر تبويب «القراءات»، فيظهر كلام ابن الجزري عن كلماتها.": "Open any ayah (tap it, then «Tafsir, i'rab and meanings») and choose the «Readings» tab to see Ibn al-Jazari's notes on its words.",
    "نصائح قبل أن تبدأ": "Tips before you start", "اجلس في مكان هادئ قدر الإمكان": "Sit somewhere as quiet as you can",
    "اجعل الهاتف على بعد #–# سم من فمك": "Hold the phone #–# cm from your mouth", "اقرأ بصوت واضح وثابت": "Recite in a clear, steady voice",
    "تأكّد أن الميكروفون غير مغطّى بيدك أو بالغلاف": "Make sure your hand or the case isn't covering the mic", "اختبر الميكروفون": "Test the mic", "ابدأ": "Start",
    "الميكروفون غير متاح هنا": "The mic isn't available here", "اصمت ثانيتين…": "Stay quiet for two seconds…", "اقرأ آية بصوتك المعتاد # ثواني…": "Recite an ayah in your normal voice for # seconds…",
    "تعذّر فتح الميكروفون، تأكّد من الإذن": "Couldn't open the mic — check the permission",
    "النتيجة: ممتاز (# dB)": "Result: excellent (# dB)", "النتيجة: جيد (# dB)": "Result: good (# dB)",
    "النتيجة: ضعيف (# dB) · المكان فيه ضوضاء، جرّب مكانًا أهدأ": "Result: weak (# dB) · it's noisy here, try a quieter place",
    "النتيجة: ضعيف (# dB) · قرّب الهاتف أو ارفع صوتك قليلًا": "Result: weak (# dB) · hold the phone closer or speak a little louder",
    "ممتاز · # dB": "Excellent · # dB", "جيد · # dB": "Good · # dB", "ضعيف · # dB": "Weak · # dB",
    "نموذج التعرّف على التلاوة قيد التنزيل، تابعه من الإعدادات › التحميلات": "The recitation model is still downloading — follow it in Settings › Downloads",
    "اكتمل تنزيل نموذج التعرّف على التلاوة": "The recitation model has finished downloading",
    "أوامر صوتية": "Voice commands", "أقرب آيات لقراءتك": "Closest ayahs to your recitation", "تشغيل التلاوة": "Playing the recitation", "تم الإيقاف": "Stopped",
    "أسمعك… قل أمرًا مثل «افتح سورة الكهف» أو «صفحة خمسين»، أو اقرأ آية.": "Listening… say a command such as «افتح سورة الكهف» or «صفحة خمسين», or recite an ayah.",
    "🎤 اضغط على الميكروفون وقل أمرًا: «افتح سورة الكهف»، «صفحة خمسين»، «الجزء الثلاثين»، «سورة البقرة آية مائة»، «آية الكرسي»، «شغّل»، «وقف»، «الصفحة التالية»، «مواقيت الصلاة»، «أذكار الصباح». أو اقرأ آية وسيظهر لك مكانها.": "🎤 Tap the mic and say a command in Arabic: «افتح سورة الكهف», «صفحة خمسين», «الجزء الثلاثين», «سورة البقرة آية مية», «آية الكرسي», «شغّل», «وقف», «الصفحة التالية», «مواقيت الصلاة», «أذكار الصباح». Or recite an ayah to find where it is.",
    "الأوامر الصوتية تعمل في تطبيق الهاتف فقط": "Voice commands work in the phone app only", "يلزم إذن الميكروفون للأوامر الصوتية": "Voice commands need the microphone permission",
    // 3.9: downloads, thematic colours, edition download
    "التحميلات": "Downloads", "تُنزَّل صفحات كل طبعة مرة واحدة وتعمل بدون إنترنت. يمكنك حذف أي طبعة لتوفير المساحة، وتنزيلها مرة أخرى متى شئت.": "Each edition's pages download once and then work offline. Delete any edition to free space, and download it again whenever you like.",
    "معاني ألوان المصحف الموضوعي": "What the thematic colours mean", "حذف كل الطبعات": "Delete all editions", "في الانتظار…": "Waiting…", "انقطع الإنترنت، سيُستأنف التنزيل تلقائيًا…": "No connection; the download will resume by itself…", "فشل التنزيل · # ميجا": "Download failed · # MB", "حذف": "Delete", "تنزيل": "Download", "✓ على الهاتف · # ميجا": "✓ On this phone · # MB", "غير منزّلة · # ميجا": "Not downloaded · # MB", "جارٍ التنزيل…": "Downloading…",
    "تحذف صفحات # من الهاتف؟": "Delete this edition's pages from the phone?", "تحذف صفحات كل الطبعات من الهاتف؟ يمكنك تنزيلها مرة أخرى من هنا.": "Delete the pages of every edition from the phone? You can download them again here.",
    "ستُنزَّل صفحات المصحف مرة واحدة (حوالي # ميجا) وبعدها تعمل بدون إنترنت.": "The mushaf pages download once (about # MB), then work offline.", "إلغاء": "Cancel", "حاول مرة أخرى": "Try again", "فشل التنزيل. تأكّد من الإنترنت وحاول مرة أخرى.": "The download failed. Check the internet and try again.",
    "#٪": "#%", "طبعة الملك فهد": "King Fahd edition", "طبعة الشمرلي": "Shamarly edition", "طبعة الحرمين": "Haramain edition",
    "ألوان المصحف الموضوعي": "Thematic mushaf colours", "معاني الألوان": "What the colours mean",
    "تقسيم «التفصيل الموضوعي» بإذن دار الفجر الإسلامي، فكرة وإعداد الأستاذ مروان نور الدين سوار. لكل موضوع درجتان من لونه ليظهر أوله وآخره.": "The «al-Tafsil al-Mawdu'i» division, with the permission of Dar al-Fajr al-Islami; idea and preparation by Marwan Nour al-Din Sawar. Each topic has two shades of its colour so its start and end show.",
    "آيات الله في الكون والأنفس، وفضله على عباده": "God's signs in the universe and in people, and His grace to His servants", "النبي ﷺ والمؤمنون وجزاؤهم والجنة": "The Prophet ﷺ, the believers, their reward and Paradise", "آيات الأحكام": "Verses of rulings",
    "قصص الرسل والأنبياء والأمم السابقة": "Stories of the messengers, prophets and earlier nations", "القرآن الكريم، وصفات الإنسان، والرد على المشركين، وسنة الله في خلقه": "The Quran, human nature, answers to the idolaters, and God's way with His creation",
    "يوم القيامة وعلاماته، والموت والقبر والحساب والحشر والبعث": "The Day of Judgement and its signs; death, the grave, the reckoning and the resurrection", "جهنم وأوصافها، وعذاب المشركين والكافرين فيها": "Hell, its description, and the punishment of the disbelievers in it",
    "حدّد موقعك أو اختر مدينتك لحساب مواقيت الصلاة على الجهاز (بدون إنترنت).": "Set your location or choose your city to calculate prayer times on the phone (offline).", "حدّد موقعك أولًا من شاشة مواقيت الصلاة.": "Set your location first on the prayer times screen.",
    "العربية": "العربية",
    // 3.6 / 3.7
    "الأذكار": "Adhkar", "الصلاة": "Prayer", "المزيد": "More", "مثل الهاتف": "Like the phone", "مع المغرب": "Night after maghrib",
    "نسخة احتياطية (العلامات والختمة والملاحظات والحفظ والإعدادات)": "Backup (bookmarks, khatma, notes, hifz, settings)", "حفظ نسخة": "Save a copy", "استرجاع": "Restore",
    "ختمة رمضان": "Ramadan khatma", "رمضان بعد # يوم (# فبراير)، الخطة # يوم تبدأ أوله.": "Ramadan in # days (Feb #); a #-day plan starting on its first day.", "ابدأ": "Start", "استبدل الخطة": "Replace plan",
    "إحصائيات القراءة": "Reading stats", "صفحة اليوم": "pages today", "آخر ٧ أيام": "last 7 days", "آخر ٣٠ يوم": "last 30 days", "يوم متتالي": "day streak", "أطول مدة": "best streak",
    "اليوم:": "Today:", "كلمة و": "words and ", "حرف": "letters", "آخر ٣٠ يوم:": "Last 30 days:", "اليوم": "Today",
    "أحد": "Sun", "اثنين": "Mon", "ثلاثاء": "Tue", "أربعاء": "Wed", "خميس": "Thu", "جمعة": "Fri", "سبت": "Sat",
    "تُحسب الصفحات التي فتحتها في المصحف (كل صفحة مرة واحدة في اليوم).": "Counts the mushaf pages you opened (each page once a day).",
    "متابعة الحفظ": "Memorisation log", "سجّل السور التي حفظتها": "Log the surahs you know by heart", "حفظت # سورة": "# surahs memorised", "# آية من #": "# of # verses",
    "حفظت # سورة (#٪ من القرآن)": "# surahs memorised (#% of the Quran)", "# آية": "# verses", "راجعتها من # يوم": "revised # days ago", "راجع اليوم": "Revise today", "اقرأ": "Read", "راجعتها ✓": "Revised ✓", "اختبرني": "Test me",
    "اضغط على السورة عندما تحفظها. وبعد أن تراجع سورة اضغط «راجعتها» ليرشّح لك التطبيق التالية.": "Tap a surah once you know it. After revising one, tap «Revised» so the app suggests the next.",
    "أدعية مختارة": "Selected duas", "اختبار الحفظ": "Memorisation test", "إمساكية رمضان": "Ramadan timetable", "شاشة الترحيب": "Welcome screen",
    "من تبويب الحفظ تصل إلى أدوات الحفظ والمراجعة.": "From the Memorise tab you reach the memorisation and review tools.", "من تبويب الحفظ تصل إلى مجلسك وأدواتك.": "From the Memorise tab you reach your session and your tools.", "من «المزيد» تصل إلى الختمة وسائر الأدوات.": "From «More» you reach the khatma and the other tools.",
    "من الإعدادات تضبط القراءة والمظهر والصوت والتنبيهات.": "Settings let you adjust reading, appearance, audio and reminders.",
    "اضغط الميكروفون لتقرأ الآية بصوتك فيفتحها التطبيق ويتابع تلاوتك.": "Tap the microphone and recite an ayah: the app opens it and follows your recitation.",
    "خريطة الحفظ تُريك ما حفظته وما يحتاج إلى مراجعة.": "The memorisation map shows what you have memorised and what needs revision.",
    "اضغط مطوّلًا على أي أيقونة بلا اسم، مثل هاتين، لترى اسمها.": "Press and hold an icon without a label, like these two, to see its name.",
    "جولة تعريفية": "App tour", "تخطّي": "Skip", "السابق": "Back", "التالي": "Next", "إنهاء": "Done", "# من #": "# of #",
    "عرض الشرح": "Show tour", "الجولة التعريفية في التطبيق": "App tour",
    "أذكار النوم": "Before sleep", "الاستيقاظ من النوم": "On waking", "البيت والمسجد": "Home & mosque", "الطعام": "Food", "السفر": "Travel", "الهم والكرب": "Worry & distress", "أدعية من القرآن": "Duas from the Quran",
    "المصدر: «حصن المسلم» لسعيد بن وهف القحطاني. الآيات من نص المصحف نفسه المستخدم في التطبيق.": "Source: Hisn al-Muslim by Sa'id al-Qahtani. Verses are from the app's own mushaf text.",
    "إخفاء": "Hide", "ربع الكلمات": "A quarter", "النص": "Half", "كل الكلمات": "All words",
    "اقرأ من حفظك. إذا نسيت كلمة اضغط عليها لتظهر، وفي النهاية اضغط «انتهيت». الآيات #–# من #.": "Recite from memory. Tap a hidden word you forget to reveal it, then tap «Done». Verses #–# of #.",
    "سجّل تلاوتك": "Record yourself", "سجّل مرة أخرى": "Record again", "إيقاف التسجيل": "Stop recording", "اسمع القارئ": "Hear the reciter", "انتهيت": "Done", "الآيات التالية": "Next verses",
    "تذكّرت # من # كلمة": "remembered # of # words", "، ما شاء الله": ", well done", "، تحتاج إلى مراجعة بسيطة": ", needs a little revision", "، راجعها مرة أخرى": ", revise it again",
    "الموقع وطريقة الحساب": "Location & calculation", "الكهف يوم الجمعة": "Al-Kahf on Friday", "صيام السنة غدًا": "Sunnah fast tomorrow", "مراجعة الحفظ": "Hifz revision",
    "ملخص قراءة اليوم": "Today's reading summary", "هدف القراءة اليومي": "Daily reading goal", "حدّد هدفًا يوميًا": "Set a daily goal", "هدف اليوم": "Today's goal", "# من # صفحة": "# of # pages",
    "كم صفحة في اليوم؟ تُحسب الصفحات تلقائيًا وأنت تقرأ.": "How many pages a day? Pages are counted as you read.", "بدون": "None", "ذكِّرني إن لم أُتمّ الورد": "Remind me if not done", "تم": "Done",
    "حققت هدف اليوم: # صفحة": "Today's goal reached: # pages",
    "رمضان": "Ramadan", "الإمساك": "Imsak", "الإفطار": "Iftar", "المؤذن": "Muezzin", "تذكير قبل الأذان": "Reminder before adhan", "# د": "# min", "الأذان معطّل": "Adhan off",
    "صوت الأذان والتذكير قبله": "Adhan voice & reminder", "الحرم المكي": "Makkah Haram", "مشاركة الإمساكية صورة": "Share timetable as image",
    "أهلًا بك في «لوْح»": "Welcome to Lawh", "لوْح": "Lawh", "اختر المصحف الذي اعتدت القراءة فيه. يمكنك تغييره لاحقًا من الإعدادات.": "Choose the mushaf you usually read. You can change it later in Settings.",
    "نص مشكول (بدون صور)": "Vowelled text (no page images)", "تخطي": "Skip", "تخطي الكل": "Skip all", "التالي": "Next", "هيا نبدأ": "Let's start", "مدينتك": "Your city",
    "لمواقيت الصلاة والأذان والقبلة. يتم كل الحساب على الهاتف بدون إنترنت.": "For prayer times, adhan and qibla. Everything is worked out on the phone, offline.",
    "استخدم موقعي": "Use my location", "أو اختر مدينة…": "or pick a city…", "بماذا تريد أن نذكّرك؟": "What should we remind you of?", "يمكنك تغيير المواعيد لاحقًا من شاشة الصلاة.": "You can change times later on the Prayer screen.",
    "الأذان في مواعيده": "Adhan on time", "السور": "Surahs", "في الأذكار والأدعية": "In adhkar & duas", "المجموع الكلي: #": "All-time total: #",
    "ابحث في الآيات والسور، أو ٢:٢٥٥": "Search verses and surahs, or 2:255",

    // bar, home, index
    "القرآن الكريم": "The Noble Quran", "الفهرس": "Index", "فهرس السور": "Surah index", "رجوع": "Back", "بحث": "Search", "البحث": "Search",
    "الإعدادات": "Settings", "تمرير تلقائي": "Auto scroll", "إغلاق": "Close",
    "متابعة القراءة": "Continue reading", "ابدأ القراءة من أول المصحف": "Start reading from the beginning",
    "الختمة والعلامات": "Khatma & bookmarks", "ابدأ خطة ختمة واحفظ علاماتك": "Start a khatma plan and keep your bookmarks",
    "أذكار الصباح والمساء": "Morning & evening adhkar", "اتجاه القبلة": "Qibla direction", "أحكام التجويد": "Tajweed rules", "القراءات العشر": "The ten qira'at",
    "السور": "Surahs", "الأجزاء": "Juz'", "مكية · # آية": "Meccan · # verses", "مدنية · # آية": "Medinan · # verses",
    "مكية · # آية · @": "Meccan · # verses · @", "مدنية · # آية · @": "Medinan · # verses · @",
    "صفحة #": "Page #", "صفحة # – #": "Pages #–#", "الجزء %": "Juz %", "الجزء #": "Juz #", "سورة @": "Surah @", "@": "@", "@ #": "@ #",
    "@ # · صفحة #": "@ # · page #", "صفحة # · الجزء %": "Page # · Juz %", "سورة @ · الجزء %": "Surah @ · Juz %", "سورة @ · #": "Surah @ · #",
    "ابحث عن سورة بالاسم أو الرقم": "Find a surah by name or number",
    // settings
    "القراءة": "Reading", "المصحف": "Mushaf", "طبعة الملك فهد": "King Fahd print", "طبعة الشمرلي": "Shamarly print", "طبعة الحرمين": "Haramain print", "نص": "Text",
    "طريقة التقليب": "Page turning", "أفقي كالكتاب": "Sideways, like a book", "عمودي": "Vertical scroll", "تأثير قلب الصفحة": "Page curl effect",
    "تشغيل": "On", "إيقاف": "Off", "صفحتان متجاورتان على التابلت والفولد بالعرض": "Two pages side by side on a landscape tablet or foldable",
    "التحكم في الإضاءة بالسحب": "Brightness by swiping", "اسحب لأعلى أو لأسفل على الحافة اليسرى من الصفحة لتغيير الإضاءة داخل التطبيق فقط.": "Swipe up or down on the left edge of the page to change the brightness inside the app only.",
    "إبقاء الشاشة مضيئة": "Keep the screen on","شريط الهاتف في ملء الشاشة": "Phone status bar in full screen", "إظهار": "Show",
    "تنبيه الأخطاء": "Error alert", "اهتزاز وصوت قصير عند 5 كلمات خاطئة متتالية في التسميع": "A short buzz and beep after 5 wrong words in a row while reciting", "سرعة القراءة": "Reading pace", "عادي": "Normal", "مجوّد": "Mujawwad",
    "اختيار الميكروفون": "Microphone", "الميكروفون المستخدم:": "Mic used:", "الميكروفون المختار غير متصل، تم التسجيل من ميكروفون الهاتف": "The chosen mic is not connected, recorded from the phone's mic", "ميكروفون الهاتف": "Phone mic", "سماعة سلكية": "Wired headset", "ميكروفون USB": "USB mic", "سماعة بلوتوث": "Bluetooth headset",
    "التعرّف الحالي يستخدم خدمة الهاتف، واختيار الميكروفون يعمل مع نموذج التعرّف على التلاوة فقط.": "Recognition is using the phone's own service; the mic choice only works with the recitation model.",
    "آخر تسجيل جه من:": "Last recording came from:",
    "الميكروفون المختار غير متصل، سيُستخدم ميكروفون الهاتف": "The chosen mic is not connected, using the phone's mic",
    "حجم الصفحة في ملء الشاشة": "Page size in full screen", "على عرض الشاشة": "Fit width", "ملء الشاشة": "Stretch to fill", "النص فقط": "Text only", "ظل الكعب": "Spine shadow",
    "تعليم الآية عند اللمس": "Highlight the verse on tap", "عند فتح التطبيق": "When the app opens", "الواجهة الرئيسية": "Home screen", "آخر موضع في المصحف": "Last place in the mushaf",
    "الترجمة الإنجليزية تحت الآيات": "English translation under the verses", "الحزب #": "Hizb #", "ربع #": "Quarter #", "الشكل": "Appearance", "لون صفحة المصحف": "Mushaf page colour",
    "ألوان التجويد": "Tajweed colours", "حجم خط النص": "Text size", "مظهر التطبيق": "App theme", "تلقائي": "Auto", "فاتح": "Light", "داكن": "Dark",
    "الصوت والتطبيق": "Audio & app", "القارئ": "Reciter", "اهتزاز خفيف عند قلب الصفحة واختيار آية": "Light vibration on page turns and verse taps",
    "لغة التطبيق": "App language", "العربية": "العربية", "حول التطبيق": "About the app", "تم": "Done",
    "ورقي": "Paper", "أبيض": "White", "كريمي": "Cream", "رمادي": "Grey", "رمادي داكن": "Dark grey", "ليلي": "Night", "أسود": "Black", "لون من اختيارك": "Your own colour",
    "· الإصدار #": "· version #", "الخصوصية": "Privacy", "المصاحف وحقوق النشر": "Mushaf sources and copyright",
    "تطبيق مجاني بدون إعلانات، يعمل بدون إنترنت (ما عدا تحميل صوت القارئ أول مرة).": "A free app with no ads. It works offline (except downloading a reciter's audio the first time).",
    "التطبيق لا يجمع أي بيانات ولا يرسلها لأي جهة، ولا يحتاج حسابًا، وليس فيه إعلانات. الموقع يُستخدم على الجهاز فقط لحساب اتجاه القبلة ولا يُحفظ ولا يُرسل. الإنترنت يُستخدم فقط لتحميل صوت القارئ من everyayah.com أو من خادم التطبيق (lawh-audio.pages.dev)، ثم يُحفظ على الجهاز. العلامات والختمة والإعدادات محفوظة على جهازك فقط.":
      "The app collects no data and sends nothing to anyone; it needs no account and has no ads. Your location is used on the device only, to find the qibla, and is never stored or sent. The internet is used only to download recitation audio from everyayah.com or the app's own server (lawh-audio.pages.dev), which is then kept on the device. Bookmarks, khatma and settings stay on your device.",
    // reciters
    "مشاري راشد العفاسي": "Mishary Rashid Alafasy", "محمود خليل الحصري": "Mahmoud Khalil Al-Husary", "الحصري (المصحف المعلم)": "Al-Husary (teaching mushaf)", "الحصري (الإذاعة المصرية)": "Al-Husary (Egyptian Radio)",
    "محمد صديق المنشاوي (مرتل)": "Muhammad Siddiq Al-Minshawi (murattal)", "محمد صديق المنشاوي (مجود)": "Muhammad Siddiq Al-Minshawi (mujawwad)",
    "عبد الباسط عبد الصمد (مرتل)": "Abdul Basit Abdul Samad (murattal)", "عبد الباسط عبد الصمد (مجود)": "Abdul Basit Abdul Samad (mujawwad)",
    "محمد محمود الطبلاوي": "Muhammad Mahmoud Al-Tablawi", "مصطفى إسماعيل": "Mustafa Ismail", "محمود علي البنا": "Mahmoud Ali Al-Banna",
    "عبد الرحمن السديس": "Abdul Rahman Al-Sudais", "سعود الشريم": "Saud Al-Shuraim", "ماهر المعيقلي": "Maher Al-Muaiqly", "سعد الغامدي": "Saad Al-Ghamdi",
    "ياسر الدوسري": "Yasser Al-Dosari", "أبو بكر الشاطري": "Abu Bakr Al-Shatri", "علي الحذيفي": "Ali Al-Hudhaifi", "ناصر القطامي": "Nasser Al-Qatami",
    "محمد أيوب": "Muhammad Ayyub", "أحمد ديبان": "Ahmed Dayban", "محمد جبريل": "Muhammad Jibreel", "علي جابر": "Ali Jaber",
    // page and text view
    "وضع الحفظ": "Memorise mode", "وضع الحفظ والمراجعة": "Memorise & review mode", "إنهاء وضع الحفظ": "End memorise mode",
    "علامة على هذه الصفحة": "Bookmark this page", "دليل ألوان التجويد": "Tajweed colour key", "السابقة": "Previous", "التالية": "Next",
    "اضغط على أي آية في الصفحة لتظليلها ونسخها.": "Tap any verse on the page to highlight and copy it.", "استماع": "Listen", "قراءة ليلية": "Night reading",
    "السورة التالية: @": "Next surah: @", "السورة السابقة: @": "Previous surah: @", "لا توجد آيات في هذه الصفحة": "No verses on this page",
    "افتح الآية # في صفحة المصحف (صفحة #)": "Open verse # on its mushaf page (page #)", "الآية مظللة بالأصفر في صفحة المصحف": "The verse is highlighted in yellow on the page",
    "تفسير وإعراب ومعاني": "Tafsir, grammar & meanings", "علامة": "Bookmark", "بالتشكيل": "Copy with diacritics", "بدون تشكيل": "Copy without diacritics", "في النص": "In text view",
    "سورة @ · الآية #": "Surah @ · verse #", "نُسخت الآية بالتشكيل": "Verse copied with diacritics", "نُسخت الآية بدون تشكيل": "Verse copied without diacritics", "تعذّر النسخ": "Couldn't copy",
    "السرعة #": "Speed #", "أبطأ": "Slower", "أسرع": "Faster",
    // player and memorise bar
    "لا يوجد اتصال بالإنترنت، وهذه الآية غير محفوظة": "No internet connection, and this verse isn't saved on the phone", "تعذّر تشغيل التلاوة": "Couldn't play the recitation",
    "بدون تكرار": "No repeat", "تكرار كل آية # مرات": "Repeat each verse # times", "تكرار الآية بلا توقف": "Repeat the verse non-stop", "تكرار الآية": "Repeat verse",
    "البسملة": "Basmala", "إيقاف مؤقت": "Pause", "جارٍ الحفظ…": "Saving…", "كُشفت كل الآيات": "All verses shown", "اكشف التالية": "Show next", "الكل": "All", "إخفاء": "Hide",
    // bookmarks and khatma
    "حسنًا": "OK", "أوافق": "I agree", "اسم العلامة": "Bookmark name", "حفظ": "Save", "إلغاء": "Cancel", "حُذفت العلامة": "Bookmark deleted", "اضغط مرة أخرى للتأكيد": "Tap again to confirm",
    "الختمة": "Khatma", "خطة الختمة": "Khatma plan", "العلامات": "Bookmarks", "ابدأ الختمة": "Start the khatma", "# يومًا": "# days",
    "اختر في كم يوم تريد أن تختم القرآن، ويحسب لك التطبيق ورد كل يوم ويتابع تقدمك وأنت تقلب الصفحات.": "Choose how many days you want to complete the Quran in. The app works out each day's portion and follows your progress as you turn the pages.",
    "أو عدد آخر من الأيام:": "Or another number of days:", "من أول المصحف": "From the beginning", "من آخر صفحة قرأتها (#)": "From the last page you read (#)",
    "لا توجد علامات بعد. اضغط على أي آية في المصحف واختر «علامة»، أو زر العلامة تحت الصفحة.": "No bookmarks yet. Tap any verse in the mushaf and choose “Bookmark”, or use the bookmark button under the page.",
    "اليوم # من #": "Day # of #", "#٪": "#%", "ورد اليوم": "Today's portion", "من صفحة # (سورة @)": "From page # (Surah @)", "إلى صفحة # (سورة @)": "To page # (Surah @)",
    "ورد اليوم حوالي # صفحة. قرأت # من # صفحة.": "Today's portion is about # pages. You have read # of # pages.",
    "اقرأ ورد اليوم": "Read today's portion", "تابع القراءة": "Continue reading", "قرأت ورد اليوم": "I read today's portion", "تعديل موضعي": "Set my place", "إلغاء الخطة": "Cancel the plan",
    "ورد اليوم: # صفحة، من صفحة # إلى #": "Today: # pages, from page # to #", "أنهيت ورد اليوم ✓": "Today's portion done ✓", "أنهيت ورد اليوم": "Today's portion done",
    "تمت الختمة، ما شاء الله": "Khatma complete, masha'Allah", "تمت الختمة، تقبّل الله منك": "Khatma complete, may Allah accept it from you", "ابدأ ختمة جديدة": "Start a new khatma",
    "آخر صفحة قرأتها في الختمة": "Last page you read in the khatma", "رقم صفحة غير صحيح": "Not a valid page number",
    "أنهيت ورد اليوم ✓ · #٪ من الختمة": "Today's portion done ✓ · #% of the khatma", "#٪ من الختمة": "#% of the khatma",
    // search
    "ابحث بالكلمات دون تشكيل، مثل: الصلاة، يؤمنون، الرحمن. أو اكتب رقم السورة والآية مثل #:#.": "Search with words without diacritics, e.g. الصلاة، يؤمنون، الرحمن, or type a surah and verse number such as #:#.",
    "ابحث بالكلمات دون تشكيل، مثل: الصلاة، يؤمنون، @. أو اكتب رقم السورة والآية مثل #:#.": "Search with words without diacritics, e.g. الصلاة، يؤمنون، الرحمن, or type a surah and verse number such as #:#.",
    "اكتب كلمة، أو رقم سورة وآية مثل #:#": "Type a word, or a surah and verse number such as #:#", "اكتب حرفين على الأقل.": "Type at least two letters.",
    "عدد النتائج: #": "Results: #", "عدد النتائج: # (تُعرض أول #)": "Results: # (showing the first #)", "لا توجد نتائج": "No results",
    "سورة @ · الآية # · الجزء # · صفحة #": "Surah @ · verse # · juz # · page #",
    // ayah screen
    "الآية السابقة": "Previous verse", "الآية التالية": "Next verse", "التفسير": "Tafsir", "التجويد": "Tajweed", "القراءات": "Qira'at", "أسباب النزول": "Reasons of revelation",
    "الإعراب": "Grammar (i'rab)", "معاني الكلمات": "Word meanings", "تفسير ابن كثير": "Ibn Kathir", "تفسير الطبري": "Al-Tabari", "التحرير والتنوير": "Al-Tahrir wal-Tanwir",
    "تفسير القرطبي": "Al-Qurtubi", "تفسير السعدي": "Al-Sa'di", "جارٍ التحميل…": "Loading…", "تعذّر التحميل.": "Couldn't load.", "الكتب غير موجودة في هذه النسخة.": "The books aren't included in this version.",
    "لم يذكر الواحدي سببًا لنزول هذه الآية.": "Al-Wahidi gives no reason of revelation for this verse.", "لا يوجد نص لهذه الآية في هذا الكتاب.": "This book has no text for this verse.",
    "لا توجد في هذه الآية أحكام ملوّنة غير المد الطبيعي.": "This verse has no coloured rules other than the natural madd.", "تعذّر تحميل كلمات الآية.": "Couldn't load the verse's words.",
    "لا توجد في هذه الآية كلمات لها جذر.": "No word in this verse has a root.", "الجذر:": "Root:",
    // azkar
    "أذكار الصباح": "Morning adhkar", "أذكار المساء": "Evening adhkar", "الصباح": "Morning", "المساء": "Evening", "عدّ": "Count",
    "أتممت # من # · اضغط على الذكر لتعدّه": "Done # of # · tap a dhikr to count it", "من #": "of #", "ابدأ العدّ من جديد": "Start counting again",
    "أتممت الأذكار، تقبّل الله منك.": "Adhkar complete, may Allah accept them from you.",
    "المصدر: «حصن المسلم» لسعيد بن وهف القحطاني. الآيات من نص المصحف نفسه المستخدم في التطبيق.": "Source: “Hisn al-Muslim” by Sa'id ibn Wahf al-Qahtani. The verses are from the same mushaf text used in the app.",
    // qibla
    "استخدم موقعي الحالي": "Use my current location", "اختر مدينة…": "Choose a city…", "جارٍ تحديد موقعك…": "Finding your location…",
    "لم يُسمح بالوصول إلى الموقع. اختر مدينتك من القائمة.": "Location access wasn't allowed. Choose your city from the list.",
    "تعذّر تحديد الموقع. شغّل الموقع (GPS) أو اختر مدينتك من القائمة.": "Couldn't find your location. Turn on location (GPS) or choose your city from the list.",
    "أنت متجه إلى القبلة": "You are facing the qibla", "استدر يمينًا": "Turn right", "استدر يسارًا": "Turn left", "(تعذّر تحديث الموقع الآن)": "(couldn't update the location now)",
    "البوصلة غير متاحة على هذا الجهاز: وجّه علامة ش إلى الشمال، والكعبة تشير إلى القبلة.": "No compass on this device: point the N mark north and the Kaaba shows the qibla.",
    "ش": "N", "ج": "S", "غ": "W", "ق": "E",
    // tajweed
    "رواية حفص عن عاصم من طريق الشاطبية": "Hafs from 'Asim, by way of al-Shatibiyyah", "ألوان التجويد في عرض النص": "Tajweed colours in the text view",
    "همزة الوصل": "Hamzat al-wasl", "لام شمسية": "Lam shamsiyyah", "حرف لا يُنطق": "Silent letter", "مد عارض أو لين (# أو # أو #)": "Madd 'arid or lin (# / # / #)",
    "مد منفصل (# أو #)": "Madd munfasil (# or #)", "مد متصل (# أو #)": "Madd muttasil (# or #)", "مد لازم (#)": "Madd lazim (#)", "غنة": "Ghunnah",
    "إخفاء شفوي": "Ikhfa' shafawi", "إقلاب": "Iqlab", "إدغام بغنة": "Idgham with ghunnah", "إدغام بغير غنة": "Idgham without ghunnah", "إدغام شفوي": "Idgham shafawi",
    "إدغام متجانسين": "Idgham mutajanisayn", "إدغام متقاربين": "Idgham mutaqaribayn", "قلقلة": "Qalqalah",
    "تظهر الألوان في عرض النص وفي صفحة الآية، ويمكن إيقافها من الإعدادات. صفحات المصحف المصوّرة تبقى كما طُبعت.": "The colours show in the text view, on the mushaf pages and on the verse screen, and can be turned off in Settings.",
    "المد الطبيعي (حركتان) غير ملوّن. ألوان التجويد مأخوذة من بيانات مشروع quran-tajweed المفتوحة.": "The natural madd (two counts) is not coloured. Tajweed colours come from the open quran-tajweed project data.",
    // qira'at
    "القراء العشرة ورواتهم": "The ten readers and their transmitters", "رموز يستعملها الكتاب": "Symbols the book uses", "أصول القراءات": "General principles",
    "كيف تقرأ الخلاف في آية؟": "How to read the differences in a verse", "المصحف في هذا التطبيق برواية حفص عن عاصم.": "The mushaf in this app follows the reading of Hafs from 'Asim.",
    "صور صفحات المصحف تحتاج تحديث «Android System WebView» من متجر Play. اضغط للإخفاء.": "The mushaf page images need an update of “Android System WebView” from the Play Store. Tap to hide.",
    // books
    "ابن كثير (ت #هـ)": "Ibn Kathir (d. # AH)", "تفسير ابن كثير": "Tafsir Ibn Kathir", "تفسير الطبري": "Tafsir al-Tabari", "ابن جرير الطبري (ت #هـ)": "Ibn Jarir al-Tabari (d. # AH)",
    "الطاهر ابن عاشور (ت #هـ)": "al-Tahir Ibn 'Ashur (d. # AH)", "القرطبي (ت #هـ)": "al-Qurtubi (d. # AH)", "عبد الرحمن السعدي (ت #هـ)": "Abd al-Rahman al-Sa'di (d. # AH)",
    "الجدول في إعراب القرآن": "Al-Jadwal fi I'rab al-Quran",
    "محمود صافي (ت #هـ)": "Mahmoud Safi (d. # AH)", "أسباب النزول": "Asbab al-Nuzul", "أبو الحسن الواحدي (ت #هـ)": "Abu al-Hasan al-Wahidi (d. # AH)",
    "تحبير التيسير في القراءات العشر": "Tahbir al-Taysir fi al-Qira'at al-'Ashr", "ابن الجزري (ت #هـ)": "Ibn al-Jazari (d. # AH)", "المفردات في غريب القرآن": "Al-Mufradat fi Gharib al-Quran",
    "الراغب الأصفهاني (ت #هـ)": "al-Raghib al-Isfahani (d. # AH)", "الصحاح": "Al-Sihah", "الجوهري (ت #هـ)": "al-Jawhari (d. # AH)", "مقاييس اللغة": "Maqayis al-Lughah",
    "ابن فارس (ت #هـ)": "Ibn Faris (d. # AH)", "لسان العرب": "Lisan al-'Arab", "ابن منظور (ت #هـ)": "Ibn Manzur (d. # AH)", "أساس البلاغة": "Asas al-Balaghah", "الزمخشري (ت #هـ)": "al-Zamakhshari (d. # AH)",
    "التحرير والتنوير · الطاهر ابن عاشور (ت #هـ)": "Al-Tahrir wal-Tanwir · al-Tahir Ibn 'Ashur (d. # AH)",
    "عن السورة كلها": "About the whole surah", "إعراب الآيات #–# معًا": "Grammar of verses #–# together", "تفسير الآيات #–# معًا": "Tafsir of verses #–# together", "سبب نزول الآيات #–# معًا": "Revelation of verses #–# together",
    "لم يذكر ابن الجزري في هذه الآية خلافًا خاصًا بكلماتها. أما الأصول العامة (كالمد والإمالة والهمز) فتجدها في صفحة القراءات العشر.": "Ibn al-Jazari mentions no difference in the words of this verse. The general principles (madd, imalah, hamz) are on the ten qira'at page.",
    "القراء العشرة ورواتهم، ومعاني الرموز، والأصول العامة ‹": "The ten readers, their symbols and general principles ›", "دروس أحكام التجويد لرواية حفص ‹": "Tajweed lessons for the reading of Hafs ›",
    // toasts and statuses
    "جارٍ حفظ سورة @…": "Saving Surah @…", "تعذّر حفظ # آية، حاول مرة أخرى": "Couldn't save # verses, try again", "# من #": "# of #", "# من # آية ظاهرة": "# of # verses shown",
    "أنهيت ورد اليوم.": "You finished today's portion.", "أنهيت ورد اليوم، وأنت متقدم # صفحة.": "You finished today's portion and are # pages ahead.",
    "عليك # صفحة متأخرة من الأيام السابقة، وهي داخلة في ورد اليوم.": "You are # pages behind from earlier days; they are included in today's portion.",
    "ورد اليوم حوالي # صفحة.": "Today's portion is about # pages.", "انتهت مدة الخطة، والباقي # صفحة.": "The plan's time is over, # pages remain.",
    "أنهيت ورد اليوم. قرأت # من # صفحة.": "You finished today's portion. You have read # of # pages.", "أنهيت ورد اليوم، وأنت متقدم # صفحة. قرأت # من # صفحة.": "You finished today's portion and are # pages ahead. You have read # of # pages.",
    "عليك # صفحة متأخرة من الأيام السابقة، وهي داخلة في ورد اليوم. قرأت # من # صفحة.": "You are # pages behind from earlier days; they are included in today's portion. You have read # of # pages.",
    "انتهت مدة الخطة، والباقي # صفحة. قرأت # من # صفحة.": "The plan's time is over, # pages remain. You have read # of # pages.",
    "بدأتها في # يومًا وقرأت # صفحة.": "Planned for # days, # pages read.",
    "القبلة على #° من الشمال · المسافة إلى الكعبة # كم": "Qibla at #° from north · # km to the Kaaba", "الموقع: #، #": "Location: #, #",
    " · حرّك الهاتف على شكل # لمعايرة البوصلة": " · move the phone in a figure 8 to calibrate the compass",
    // qira'at page
    "من «تحبير التيسير في القراءات العشر» لابن الجزري (ت #هـ)": "From “Tahbir al-Taysir fi al-Qira'at al-'Ashr” by Ibn al-Jazari (d. # AH)",
    "أصل الكتاب «التيسير» لأبي عمرو الداني في القراءات السبع، وزاد عليه ابن الجزري القراءات الثلاث (أبا جعفر ويعقوب وخلفًا) وما يبدأ بقوله «قلت».": "The book is based on “al-Taysir” by Abu 'Amr al-Dani on the seven readings; Ibn al-Jazari added the other three (Abu Ja'far, Ya'qub and Khalaf) and the passages that begin “I say”.",
    "افتح أي آية (اضغط عليها ثم «تفسير وإعراب ومعاني») واختر تبويب «القراءات»، فيظهر كلام ابن الجزري عن كلماتها.": "Open any verse (tap it, then “Tafsir, grammar & meanings”) and choose the “Qira'at” tab to see what Ibn al-Jazari says about its words.",
    "نافع المدني": "Nafi' al-Madani", "قالون · ورش": "Qalun · Warsh", "ابن كثير المكي": "Ibn Kathir al-Makki", "البزي · قنبل": "Al-Bazzi · Qunbul", "أبو عمرو البصري": "Abu 'Amr al-Basri",
    "الدوري · السوسي": "Al-Duri · Al-Susi", "ابن عامر الشامي": "Ibn 'Amir al-Shami", "هشام · ابن ذكوان": "Hisham · Ibn Dhakwan", "عاصم الكوفي": "'Asim al-Kufi", "شعبة (أبو بكر) · حفص": "Shu'bah (Abu Bakr) · Hafs",
    "حمزة الكوفي": "Hamzah al-Kufi", "خلف · خلاد": "Khalaf · Khallad", "الكسائي الكوفي": "Al-Kisa'i al-Kufi", "أبو الحارث · الدوري": "Abu al-Harith · Al-Duri", "أبو جعفر المدني": "Abu Ja'far al-Madani",
    "ابن وردان · ابن جماز": "Ibn Wardan · Ibn Jammaz", "يعقوب الحضرمي": "Ya'qub al-Hadrami", "رويس · روح": "Ruways · Rawh", "خلف العاشر": "Khalaf al-'Ashir", "إسحاق · إدريس": "Ishaq · Idris",
    "الحرميان": "Al-Haramiyyan", "نافع وابن كثير": "Nafi' and Ibn Kathir", "المدنيان": "Al-Madaniyyan", "نافع وأبو جعفر": "Nafi' and Abu Ja'far", "البصريان": "Al-Basriyyan", "أبو عمرو ويعقوب": "Abu 'Amr and Ya'qub",
    "الكوفيون": "Al-Kufiyyun", "عاصم وحمزة والكسائي": "'Asim, Hamzah and al-Kisa'i", "الأخوان": "Al-Akhawan", "حمزة والكسائي": "Hamzah and al-Kisa'i", "الابنان": "Al-Ibnan", "ابن كثير وابن عامر": "Ibn Kathir and Ibn 'Amir",
    "أبو بكر": "Abu Bakr", "شعبة راوي عاصم": "Shu'bah, transmitter of 'Asim", "الباقون": "Al-Baqun", "بقية القراء العشرة غير من ذُكر": "The rest of the ten readers not named",
    // tajweed lessons (titles; the lessons themselves stay Arabic)
    "مقدمة": "Introduction", "النون الساكنة والتنوين": "Noon sakinah and tanween", "الإظهار الحلقي": "Izhar halqi", "الإدغام بغنة": "Idgham with ghunnah", "الإدغام بغير غنة": "Idgham without ghunnah",
    "الإقلاب": "Iqlab", "الإخفاء الحقيقي": "Ikhfa' haqiqi", "الميم الساكنة": "Meem sakinah", "الإخفاء الشفوي": "Ikhfa' shafawi", "الإدغام الشفوي": "Idgham shafawi", "الغنة": "Ghunnah", "المدود": "Madd (prolongation)",
    "المد المتصل (الواجب)": "Madd muttasil (obligatory)", "المد المنفصل (الجائز)": "Madd munfasil (permitted)", "المد العارض للسكون ومد اللين": "Madd 'arid and madd lin", "المد اللازم": "Madd lazim", "القلقلة": "Qalqalah",
    "همزة الوصل واللام الشمسية": "Hamzat al-wasl and lam shamsiyyah", "إدغام المتجانسين والمتقاربين": "Idgham of similar and close letters", "التفخيم والترقيق": "Heavy and light letters",
    "مواضع خاصة برواية حفص": "Special cases in Hafs", "علامات الوقف في المصحف": "Stopping signs in the mushaf",
    "رواه #": "Narrated by #",
    "الترجمة الإنجليزية": "English translation", "إخفاء الترجمة الإنجليزية": "Hide English translation",
    "استمع للكل": "Listen to all", "عدد مرات الذكر": "Times to say it", "الأصلي": "Original", "عدد آخر": "Other number", "تخصيص العدد": "Set the count", "إيقاف الاستماع": "Stop listening",
    "ثني الورقة": "Paper curl", "ملاحظتي": "My note", "مواقيت الصلاة": "Prayer times", "الصلاة القادمة": "Next prayer", "الفجر": "Fajr", "الشروق": "Sunrise", "الظهر": "Dhuhr", "العصر": "Asr", "المغرب": "Maghrib", "العشاء": "Isha", "طريقة الحساب": "Calculation method", "الجمهور": "Standard", "الحنفي": "Hanafi", "التذكيرات": "Reminders", "ورد الختمة اليومي": "Daily khatma portion", "اتجاه القبلة": "Qibla direction", "مواقيت الصلاة لهذا الموقع": "Prayer times for this location", "الترجمة": "Translation", "ملاحظة": "Note", "أضف ملاحظة": "Add a note", "تعديل ملاحظتي": "Edit my note", "مشاركة": "Share", "نص بالتشكيل": "Text with diacritics", "نص بدون تشكيل": "Text without diacritics", "صورة بخط المصحف": "Image in mushaf script", "حذف": "Delete", "اكتب ملاحظتك…": "Write your note…", "حُفظت الملاحظة": "Note saved", "حُذفت الملاحظة": "Note deleted", "إخفاء الترجمة": "Hide translation", "السبحة": "Tasbih counter", "الهدف": "Target", "بلا حد": "No limit", "تصفير": "Reset", "سبّح": "Count", "أفقي بدون تأثير": "Sideways, no effect", "لون الصفحة": "Page colour", "اهتزاز عند الضغط على الأزرار والآيات": "Vibration on button and verse taps", "خفيف": "Light", "متوسط": "Medium", "قوي": "Strong", "انزلاق أفقي": "Sideways slide", "بدون": "None", "تكرار مقطع": "Repeat passage", "سرعة التلاوة": "Recitation speed",
    "تكرار مجموعة آيات · سورة @": "Repeat a group of verses · Surah @", "من الآية": "From verse", "إلى الآية": "To verse",
    "عدد مرات تكرار المجموعة": "Times to repeat the group", "رقم آية غير صحيح": "Not a valid verse number",
    "الترتيب": "Order", "كما في الكتاب": "As in the book", "الأقل تكرارًا": "Fewest repeats first", "الأكثر تكرارًا": "Most repeats first",
    "لا يوجد صوت عربي على الهاتف. ثبّت «الصوت العربي» من إعدادات تحويل النص إلى كلام": "The phone has no Arabic voice. Install the Arabic voice in the text-to-speech settings",
    "تعذّر تشغيل الصوت": "Couldn't play the audio",
    "البحث بالشروط": "Search with conditions", "الآيات التي فيها الكلمتان معًا": "verses that have both words",
    "أيٌّ منهما، ويصلح": "either one; you can also write", "مكان OR": "instead of OR", "فيها الجنة وليس فيها الأنهار": "has الجنة but not الأنهار", "الكلمات متتالية بنفس الترتيب": "the words together, in this order",
    "الأقواس لتجميع الشروط": "brackets group conditions", "أو": "or",
    "المكافآت": "Rewards", "أيام قراءة متتالية": "Reading days in a row", "أيام ورد متتالية": "Wird days in a row", "تُحتسب أيام الورد حين تُتمّ ورد اليوم.": "Wird days count when you finish the day's wird.", "تُحتسب الأيام والمكافآت مع خطة الختمة: ابدأ خطة من «الختمة والعلامات».": "Days and rewards count with a khatma plan: start one from «Khatma & bookmarks».", "مكافأة جديدة": "New reward", "أيام متتالية": "Days in a row", "أيام التزام": "Days kept", "ختمات": "Khatmas",
    "أول ورد": "First portion", "أتممت ورد اليوم لأول مرة": "You finished a day's portion for the first time",
    "ثلاثة أيام": "Three days", "التزمت بالورد # أيام متتالية": "Kept the portion # days in a row", "أسبوع كامل": "A full week",
    "أسبوعان": "Two weeks", "التزمت بالورد # يومًا متتالية": "Kept the portion # days in a row", "شهر من الالتزام": "A month of commitment",
    "أول ختمة": "First khatma", "أتممت ختمة كاملة": "You completed a khatma", "ثلاث ختمات": "Three khatmas", "أتممت # ختمات": "You completed # khatmas",
    "خمس ختمات": "Five khatmas", "عشر ختمات": "Ten khatmas",
    "المتشابهات": "Similar verses", 
    
    "آيات يكثر الالتباس بينها وبين هذه الآية في الحفظ. الكلمات المختلفة مظللة.": "Verses often confused with this one when reciting from memory. The words that differ are highlighted.",
    "لا توجد في هذه القائمة آيات متشابهة مع هذه الآية.": "This list has no verses similar to this one.",
    "سورة @ · الآيات #–#": "Surah @ · verses #–#",
    "المصدر: بيانات Quran_Mutashabihat_Data (رخصة CC0) المبنية على عمل القارئ إدريس العاصم، وتشمل أكثر المتشابهات التي يخطئ فيها الحفاظ وليست حصرًا لكل المتشابهات. نص الآيات من المصحف نفسه.": "Source: Quran_Mutashabihat_Data (CC0), based on the work of Qari Idrees al-Asim. It covers the similar verses huffaz most often confuse, not every one. The verse text is the app's own mushaf text.",
    "طبعة الحرمين: صفحات نسخة دار مصر للطباعة (سعيد جودة السحار) المرفوعة. البحث ينقل إلى صفحة الآية نفسها ويظللها بالأصفر فوق الصورة.": "Haramain print: page scans of the Dar Misr edition (Sa'id Gouda al-Sahhar). Search opens the verse's own page and highlights it in yellow over the image."
  };
  var CITY = { "القاهرة": "Cairo", "الجيزة": "Giza", "الإسكندرية": "Alexandria", "المنصورة": "Mansoura", "طنطا": "Tanta", "الزقازيق": "Zagazig", "بنها": "Banha", "شبين الكوم": "Shebin El-Kom",
    "دمنهور": "Damanhur", "كفر الشيخ": "Kafr El-Sheikh", "دمياط": "Damietta", "بورسعيد": "Port Said", "الإسماعيلية": "Ismailia", "السويس": "Suez", "الفيوم": "Faiyum", "بني سويف": "Beni Suef",
    "المنيا": "Minya", "أسيوط": "Asyut", "سوهاج": "Sohag", "قنا": "Qena", "الأقصر": "Luxor", "أسوان": "Aswan", "الغردقة": "Hurghada", "شرم الشيخ": "Sharm El-Sheikh", "مرسى مطروح": "Marsa Matruh",
    "العريش": "Arish", "مكة المكرمة": "Makkah", "المدينة المنورة": "Madinah", "الرياض": "Riyadh", "جدة": "Jeddah", "الدمام": "Dammam", "دبي": "Dubai", "أبوظبي": "Abu Dhabi", "الدوحة": "Doha",
    "الكويت": "Kuwait", "المنامة": "Manama", "مسقط": "Muscat", "صنعاء": "Sana'a", "عمّان": "Amman", "القدس": "Jerusalem", "دمشق": "Damascus", "بيروت": "Beirut", "بغداد": "Baghdad",
    "الخرطوم": "Khartoum", "طرابلس": "Tripoli", "تونس": "Tunis", "الجزائر": "Algiers", "الرباط": "Rabat", "الدار البيضاء": "Casablanca", "نواكشوط": "Nouakchott", "إسطنبول": "Istanbul",
    "لندن": "London", "باريس": "Paris", "برلين": "Berlin", "روما": "Rome", "نيويورك": "New York", "تورنتو": "Toronto", "كوالالمبور": "Kuala Lumpur", "جاكرتا": "Jakarta", "كراتشي": "Karachi" };
  var D38 = { "مواضيع القرآن": "Quran topics", "خريطة الحفظ": "Memorisation map", "ختمة العائلة": "Family khatma", "الختمة الجماعية": "Group khatma",
    "# صفحة محفوظة": "# pages memorised", "من # صفحة": "of # pages", "محفوظة ومراجَعة (#)": "Memorised and revised (#)", "محتاجة مراجعة (#)": "Needs revision (#)",
    "محفوظة جزئيًا (#)": "Partly memorised (#)", "لم يبدأ بعد (#)": "Not yet (#)", "سجّل السور التي حفظتها": "Log the surahs you memorised",
    "كل مربع صفحة، اضغط عليه لتفتحها. «محتاجة مراجعة» إذا كانت آخر مراجعة قبل أكثر من # يوم أو نتيجة الاختبار أقل من #٪.": "Each square is a page; tap to open it. \u201cNeeds revision\u201d means last revised over # days ago or a test score under #%.",
    "#/#": "#/#", "# فرد · اضغط على الجزء عند إتمامه": "# members · tap a juz when it is done", "# من #": "# of #", "أضف": "Add", "اسم فرد من العائلة": "Family member's name",
    "وزّع الأجزاء بالتساوي": "Split the juz evenly", "شارك التقدم": "Share progress", "استيراد تحديث": "Import update", "ختمة جديدة": "New khatma",
    "التطبيق لا يرسل شيئًا عبر الإنترنت. عندما يُنهي أحدهم جزءًا يضغط عليه ويشارك التقدم في مجموعة العائلة، ويستورد الباقون الكود.": "The app sends nothing online. When someone finishes a juz they tap it and share progress in the family group; the others import the code.",
    "اكتب الاسم الأول": "Type the name first", "أضف أفراد العائلة أولًا": "Add family members first", "تم تحديث الختمة": "Khatma updated", "هذا الكود غير مفهوم": "That code isn't recognised",
    "الصق رسالة التحديث أو الكود هنا": "Paste the update message or code here", "نبدأ ختمة جديدة بنفس الأفراد؟": "Start a new khatma with the same members?", "ختمتوا القرآن، تقبّل الله منكم": "You completed the Quran, may Allah accept it from you",
    "الإيمان": "Faith", "العبادات": "Worship", "الأخلاق": "Character", "الأسرة والمعاملات": "Family & dealings", "الكون والآيات": "Creation & signs",
    "التوحيد": "Oneness of Allah", "الملائكة": "Angels", "الرسل والأنبياء": "Messengers & prophets", "القرآن": "The Quran", "اليوم الآخر والقيامة": "The Last Day", "الجنة": "Paradise", "النار وجهنم": "Hellfire", "القدر والمشيئة": "Decree & will",
    "الصلاة": "Prayer", "الزكاة": "Zakat", "الصيام": "Fasting", "الحج والعمرة": "Hajj & Umrah", "الدعاء": "Supplication", "ذكر الله": "Remembering Allah", "الإنفاق والصدقة": "Spending & charity", "الجهاد": "Striving (jihad)", "التوبة": "Repentance", "الاستغفار": "Seeking forgiveness",
    "الصبر": "Patience", "الشكر": "Gratitude", "التقوى": "God-consciousness", "التوكل على الله": "Trust in Allah", "الصدق": "Truthfulness", "العدل": "Justice", "الوفاء بالعهد": "Keeping promises", "العفو والإحسان": "Pardon & kindness", "الوالدين": "Parents", "الكبر والتكبر": "Arrogance", "الكذب والتكذيب": "Lying & denial", "الظلم": "Injustice",
    "الزواج": "Marriage", "الطلاق": "Divorce", "اليتامى": "Orphans", "الربا": "Usury (riba)", "البيع والتجارة": "Trade", "الوفاء بالكيل والميزان": "Fair measure & weight",
    "السماء": "The sky", "الشمس والقمر": "Sun & moon", "الليل والنهار": "Night & day", "المطر والماء": "Rain & water", "البحار": "Seas", "الجبال": "Mountains", "خلق الإنسان": "Creation of man",
    "الفهرس مولَّد من جذور الكلمات ونص المصحف الموجود في التطبيق نفسه، فقد تفوته آية تتحدث عن الموضوع دون أن تذكر لفظه.": "The index is generated from the word roots and mushaf text inside the app, so it may miss a verse that speaks of a topic without using its word." };
  var D39 = { "اختبار الحفظ": "Memorisation test", "افتكرتها": "I remembered", "انتهيت": "Done", "جارٍ الاستماع…": "Listening…", "تذكّرت # · نسيت #": "Remembered # · forgot #",
    "✗ #": "✗ #", "· ✓ #": "· ✓ #", "· ؟ #": "· ? #","نتيجة التسميع": "Recitation result", "آية": "verses", "كلمة صح": "correct words", "كلمة خاطئة": "wrong words",
    "الكلمات التي قيلت خطأً أو نُسيت:": "Words said wrong or forgotten:", "ما شاء الله، لا توجد أي كلمة خاطئة.": "Masha'Allah, not a single wrong word.",
    "قد يخطئ التعرّف على الكلام في التلاوة المجوّدة، فإن كانت كلمة معلّمة وأنت متأكد منها فلا تقلق.": "Speech recognition can mishear tajweed recitation, so don't worry about a marked word you are sure of.",
    "تم": "Done", "إحصائية التسميع بالصوت": "Voice recitation stats", "# مرة · # كلمة · الدقة #٪": "# sessions · # words · #% accurate", "# آية · # خطأ": "# verses · # wrong",
    "اختبرني على صفحات طبعة الملك فهد": "Test me on the King Fahd pages", "اختبرني على صفحات طبعة الشمرلي": "Test me on the Shamarly pages", "اختبرني على صفحات طبعة الحرمين": "Test me on the Haramain pages", "اختبرني على صفحات المصحف": "Test me on the mushaf pages",
    "يلزم إذن الميكروفون للتسميع": "Microphone permission is needed to recite", "لا تتوفر في الهاتف خدمة التعرّف على الكلام": "This phone has no speech recognition service",
    "التسميع بالصوت يعمل في تطبيق الهاتف فقط": "Voice recitation works only in the phone app", "اكشف آية واحدة على الأقل أولًا": "Reveal at least one verse first" };
  var D49 = { "ساعد في تحسين التعرّف على التلاوة": "Help improve recitation recognition", "موافق": "I agree",
    "الخصوصية وتسجيلات الصوت": "Privacy and voice recordings", "✓ جاهز على الهاتف": "✓ On the phone", "جاري التحميل…": "Downloading…", "غير منزّل · # ميجا": "Not downloaded · # MB",
    "تنزيل النموذج يعمل في تطبيق الهاتف فقط.": "The model downloads in the phone app only.", "امسح كل تسجيلاتي التي أُرسلت": "Delete all my sent recordings", "ليس الآن": "Not now", "ليس الآن": "Not now", "حمّل النموذج": "Download the model", "جاري التحميل": "Downloading", "التحميل فشل. تأكّد من الإنترنت وحاول مرة أخرى": "The download failed. Check the internet and try again", "إعادة المحاولة": "Try again",
    "موافق على شروط استخدام النموذج وسياسة الخصوصية": "I agree to the model's terms of use and the privacy policy",
    "ساعد في تحسين التعرّف على التلاوة بتسجيلات صوتك أثناء التسميع والقراءة بالمايك (اختياري)": "Help improve recitation recognition with your voice recordings while reciting and reading with the mic (optional)",
    "يعمل على الهاتف بدون إنترنت، وصوتك لا يخرج من الجهاز أثناء التعرّف. هو أداة مساعدة للمراجعة والحفظ وقد يخطئ، خصوصًا مع الضوضاء. التفاصيل في الإعدادات › حول التطبيق › الخصوصية.":
      "It runs on the phone without internet, and your voice does not leave the device during recognition. It is a helper for review and memorisation and can make mistakes, especially in noise. Details in Settings › About › Privacy.",
    "حسنًا، اضغط على الميكروفون وابدأ": "Done. Tap the mic to start",
    "عند موافقتك يحفظ التطبيق مقاطع قصيرة من تسميعك وقراءتك بالمايك ويرسلها بدون اسم أو حساب، لنحسّن التعرّف على التلاوة لكل القرّاء. تُرفع على wifi فقط إلا إذا سمحت بباقة البيانات، ويمكنك الإلغاء ومسح تسجيلاتك في أي وقت.":
      "With your consent, the app keeps short clips of your recitation and mic reading and sends them with no name or account, to improve recognition for all reciters. They upload on Wi-Fi only unless you allow mobile data, and you can withdraw and delete your recordings at any time.",
    "بانتظار الرفع: # مقطع · رُفض: #": "Waiting to upload: # clips · refused: #", "رفع التسجيلات على باقة البيانات": "Upload recordings on mobile data",
    "تحميل نموذج التعرّف على التلاوة": "Download the recitation recognition model", "✓ نموذج التعرّف على التلاوة جاهز": "✓ Recitation recognition model ready",
    "جاري تحميل نموذج التعرّف على التلاوة…": "Downloading the recitation recognition model…", "نموذج التعرّف على التلاوة": "Recitation recognition model",
    "الألوان والمظهر": "Colours & look", "الصوت والتلاوة": "Audio & recitation", "التطبيق": "App",
    "wifi فقط": "Wi-Fi only", "مسموح": "Allowed", "امسح كل تسجيلاتي": "Delete all my recordings", "قرأت بشكل صحيح": "I read it right",
    "أوافق على أن يحفظ التطبيق مقاطع من صوتي أثناء التسميع والقراءة بالمايك ويرسلها دون أي بيانات شخصية لتحسين التعرّف على التلاوة.": "I agree that the app keeps clips of my voice while I recite and read with the mic, and sends them with no personal data, to improve recitation recognition.",
    "نسعى لتحسين تجربة التلاوة بمساعدتك: هل توافق على حفظ مقاطع قصيرة من قراءتك بالمايك وإرسالها دون أي بيانات شخصية؟": "Help us improve recitation: may we save short clips of your mic reading and send them without any personal data?", "لا، شكرًا": "No, thanks",
    "تمسح كل المقاطع التي أُرسلت من هذا الجهاز والتي لم تُرسل بعد؟ وسيتوقف التبرّع أيضًا.": "Delete every clip sent from this phone and those still waiting? This also stops sharing.",
    "المسح متاح في تطبيق الهاتف فقط": "Deleting works only in the phone app", "جارٍ المسح…": "Deleting…", "تم مسح كل تسجيلاتك": "All your recordings were deleted",
    "فشل المسح، جرّب مرة أخرى": "Deleting failed, try again", "فشل المسح، تأكّد من الإنترنت وجرّب مرة أخرى": "Deleting failed, check the connection and try again" };
  // 5.13 P2.6 «المراجعة» and P2.10
  var D513 = { "المراجعة": "Review", "المراجعة واختبار الحفظ": "Review and memorisation test", "سورة": "Surah", "جزء": "Juz", "آيات من سورة": "Verses of a surah",
    "ربع جزء": "Quarter of a juz", "نصف جزء": "Half a juz", "ربع المصحف": "Quarter of the Quran", "نصف المصحف": "Half of the Quran", "القرآن كله": "The whole Quran",
    "الربع الأول": "First quarter", "الربع الثاني": "Second quarter", "الربع الثالث": "Third quarter", "الربع الرابع": "Fourth quarter", "النصف الأول": "First half", "النصف الثاني": "Second half",
    "المدى": "Range", "الجزء من المدى": "Part", "إلى الآية": "To verse", "من": "From", "إلى": "to", "@ #": "@ #", "#. @ ✓": "#. @ ✓",
    "بالسرد": "In order", "عشوائي": "Random", "القراءة: # من # صفحة": "Reading: # of # pages", "آيات أخطأت فيها سابقًا (#)": "Verses I got wrong before (#)", "عشوائي (#–# آية)": "Random (#–# verses)",  "عشوائي (#–# آية، حتى نص صفحة)": "Random (#–# verses, up to half a page)", "على المصحف": "On the mushaf", "بالكلمات": "With words",
    "عليك مراجعة": "Due for review", "السور المراجعة": "Reviewed surahs", "السور المحفوظة": "Memorised surahs", "تدخل السورة هذه القائمة عندما تحصل على #٪ أو أكثر في اختبار عليها من هنا («المراجعة»)، بالسرد أو عشوائي. وإذا حصلت على أقل من #٪ تبقى فيها وتعود إليك في المراجعة غدًا.": "A surah joins this list when you score #% or more in a test on it from here («Review»), in order or at random. Below #% it stays on the list and comes back for review tomorrow.", "تدخل السورة هذه القائمة عندما تسمّعها كلها هنا في «اختبار الحفظ» (أو من «خريطة الحفظ») بنتيجة #٪ أو أكثر. وإذا حصلت على أقل من #٪ تخرج منها.": "A surah joins this list when you recite all of it here in «Hifz test» (or from «Hifz map») with #% or more. Below #% it leaves the list.", "السورة بتتعلّم ✓ لوحدها لما تجيب #٪ أو أكثر في اختبار عليها هنا في «المراجعة»، أو لما تسمّعها كلها في «اختبار الحفظ» بنتيجة #٪ أو أكثر.": "A surah gets ✓ by itself when you score #% or more in a test on it here in «Review», or recite all of it in «Hifz test» with #% or more.", "ورد المراجعة اليومي": "Daily review ward", "كل المستحق": "All that is due", "آخر مراجعة من # يوم · كل # يوم": "Last review # days ago · every # days", "آخر مراجعة من # يوم · كل # يوم · مستحقة": "Last review # days ago · every # days · due", "آخر مراجعة من # يوم · كل # يوم · آخر نتيجة #٪": "Last review # days ago · every # days · last score #%", "صفحة واحدة": "1 page", "صفحتين": "2 pages", "# صفحات": "# pages", "# صفحة": "# pages",
    "ورد اليوم: # سورة · # صفحة": "Today's ward: # surahs · # pages", " · وفيه # سورة تانية مستنية": " · # more surahs waiting",
    "اختبرني في ورد اليوم": "Test me on today's ward", "أخطائي فقط (#)": "My mistakes only (#)",
    "يكون الاختبار على الآيات التي أخطأت فيها سابقًا، مع آية قبلها وآية بعدها.": "The test covers the ayat you got wrong before, with one ayah before and after each.",
    "لا توجد آيات خاطئة في هذا المدى بعد.": "No wrong ayat in this range yet.", "لا توجد آيات خاطئة في هذا المدى. جرّب «عشوائي» أو مدى آخر.": "No wrong ayat in this range. Try «Random» or another range.",
    "لا توجد مراجعة مستحقة اليوم": "Nothing due today", "لا توجد مراجعة مستحقة ✓": "Nothing due ✓", "اليوم": "Today",
    "ورد الختمة: # صفحة": "Khatma ward: # pages", "اكتمل ورد الختمة ✓": "Khatma ward done ✓", "مراجعة: # سورة (# صفحة)": "Review: # surahs (# pages)",
    "لا توجد مراجعة مستحقة اليوم. لكل سورة موعد: أول مرة بعد # أيام. وإذا حصلت على #٪ أو أكثر، تتضاعف المدة حتى # يوم. وإذا حصلت على أقل من #٪، تعيدها إليك في اليوم التالي.": "Nothing due today. Each surah has its own date: first after # days. Score #% or more and the gap doubles, up to # days; under #% and it comes back the next day.", "السور التي حفظتها": "Surahs you memorised",
    "لا توجد مراجعة متأخرة. تظهر السورة هنا عندما يمضي على آخر مراجعة لها أكثر من # يوم، أو إذا كانت آخر نتيجة لها أقل من #٪.": "Nothing overdue. A surah shows here when its last review was more than # days ago, or its last score was under #%.",
    "التطبيق بيعلّم السورة ✓ لوحده لما تسمّع #٪ من آياتها صح في الاختبارات.": "The app ticks a surah ✓ by itself once you recite #% of its verses right in tests.",
    "آخر مراجعة من # يوم": "Last review # days ago", "آخر مراجعة من # يوم · آخر نتيجة #٪": "Last review # days ago · last score #%",
    "#٪ · آخر مراجعة من # يوم": "#% · last review # days ago", "# آية · آخر مراجعة من # يوم": "# verses · last review # days ago",
    // Sprint 4 (#51): the review ward by rub' al-hizb
    "ورد اليوم: # ربع/سورة · # صفحة": "Today's ward: # quarter/surah · # pages", "مراجعة: # ربع/سورة (# صفحة)": "Review: # quarter/surah (# pages)",
    "متأخر: # ربع/سورة (يزيد الورد من الإعدادات)": "Late: # quarter/surah (raise the daily ward in the settings)",
    "الربع # من الحزب #": "Quarter # of hizb #", "سورة @ آية #": "Surah @, ayah #",
    // 5.31: units (a short surah is one unit, a long surah goes by rub') and the juz grid of the map
    "جزء #": "Juz #",
    "راجع اليوم سورة @": "Revise today: Surah @", "و# ربع/سورة أخرى": "and # more quarter/surah",
    "كل مربع ربع، والسورة مربع وحدها في الأجزاء #–#. اضغط على المربع ليظهر اسمه، ومنه «افتح في المصحف» لتفتح آياته مظلّلة، أو «اختبرني» لتختبر نفسك فيه. اضغط في أي مكان خارج البطاقة لإغلاقها. واضغط على الجزء لترى وحداته وتختبر أي واحدة منها. «محتاجة مراجعة» إذا كان المربع مستحقًا في ورد المراجعة أو كانت آخر نتيجة له أقل من #٪. ويتلون المربع بما تلوته من كلماته وحدها، ويعد محفوظا إذا تلوت #٪ منها من حفظك ونجحت في اختباره بنسبة #٪.": "Each square is a quarter (rub'), and in juz #–# a surah is a square of its own. Tap a square to see its name, with «Open in the mushaf» (its ayat highlighted) or «Test me». Tap anywhere outside the card to close it. Tap a juz to see its units and test any of them. «Needs review» if the square is due in the review ward or its last score is under #%. A square is coloured only by the words you have recited from it, and counts as memorised once #% of them are recited from memory and you pass its test at #%.",
    "افتح في المصحف": "Open in the mushaf", "معلومات": "Information", "أنهيت مراجعة اليوم ✓": "Today's review is done ✓", "# سورة": "# surahs", "لم يبدأ بعد": "Not yet",
    "سورة @ · من آية # · آخر مراجعة من # يوم · كل # يوم": "Surah @ · from ayah # · last review # days ago · every # days",
    "سورة @ · من آية # · آخر مراجعة من # يوم · كل # يوم · آخر نتيجة #٪": "Surah @ · from ayah # · last review # days ago · every # days · last score #%",
    "لا توجد مراجعة مستحقة اليوم. لكل ربع موعد: # ثم # ثم # ثم # ثم # يوم. #٪ أو أكثر تُطيل الفاصل، ويكفي #٪ لما كان موعده كل يوم، وأقل من #٪ تعيدها إليك في اليوم التالي.": "Nothing due today. Each quarter has its own gap: # then # then # then # then # days. #% or more lengthens the gap (#% is enough for a daily one); under #% it comes back the next day.",
    "كل مربع صفحة، وللصفحة التي فيها أكثر من سورة مربع لكل سورة. اضغط على المربع لتفتح آياته في المصحف مظلّلة، وبعدها اضغط «اختبرني» بجانب الميكروفون لتختبر نفسك فيها. «محتاجة مراجعة» إذا كان الربع مستحقًا في ورد المراجعة أو كانت آخر نتيجة له أقل من #٪.": "Each box is a page; a page with more than one surah has a box per surah. Tap a box to open its ayat in the mushaf, highlighted, then tap «Test me» next to the mic to test yourself on them. «Needs review» if the quarter is due in the review ward or its last score is under #%.",
    "الاختبار حتى": "Test up to", "الموضع # من #": "Place # of #", "الموضع التالي": "Next place", "نتيجة الاختبار كله:": "Whole test score:", "(تذكّرت # من # كلمة)": "(remembered # of # words)" };
  // 5.17 Sprint C: S3 mutashabihat test, S5 talqin, S8 offline audio + sleep timer
  var D517 = { "تخصيص": "Custom", "نطاق متصل": "Continuous range", "اختيار متفرق": "Scattered picks", "لا توجد سور محفوظة أو قيد المراجعة بعد، فلا أسئلة هنا. سجّل محفوظك من «خريطة الحفظ»، أو اختر «كل القرآن» أو «تخصيص».": "Nothing memorised or under review yet, so there are no questions here. Record what you know in the Memorisation map, or choose Whole Quran or Custom.", "اختر سورة أو جزءًا واحدًا على الأقل لتبدأ الأسئلة.": "Pick at least one surah or juz to start the questions.", "اختبار المتشابهات": "Similar-verses test", "التلقين": "Talqin (listen and repeat)", "من محفوظي": "From what I memorised", "كل القرآن": "Whole Quran",
    "لا توجد سور محفوظة بعد، فالأسئلة من القرآن كله.": "No memorised surahs yet, so the questions come from the whole Quran.",
    "أكمل هذه الآية: اختر التكملة، أو سمّعها بالصوت.": "Continue this ayah correctly: pick its continuation, or recite it.",
    "انتقال تلقائي": "Auto next", "المس الشاشة لتبقى في هذا السؤال.": "Tap the screen to stay on this question.", "توقف الانتقال التلقائي هنا. اضغط «السؤال التالي» حين تريد.": "Auto next has stopped here. Tap “Next question” when you like.",
    "ينتقل إلى السؤال التالي تلقائيًا": "Moves to the next question by itself", "يبقى السؤال حتى تضغط «السؤال التالي»": "Stays until you tap Next question",
    "ما الآية التالية؟": "Which ayah comes next?", "اختر الآية التالية، أو سمّعها بالصوت.": "Pick the next ayah, or recite it.", "اختر الآية التالية.": "Pick the next ayah.", "هذه الآية من سورة @ · الآية #": "That one is from Surah @ · ayah #",
    "أكمل هذه الآية: اختر التكملة.": "Continue this ayah correctly: pick its continuation.",
    "يصعب التمييز بالصوت بين اختيارين هنا، فأجب باللمس.": "Two choices here are hard to tell apart by voice, so tap your answer.",
    "صح # من #": "# of # right", "السؤال التالي": "Next question", "افتح الآية": "Open the ayah", "صح": "Right", "خطأ": "Wrong", "ما شاء الله": "Masha'Allah",
    "هذه تكملة سورة @ · الآية #": "That is how Surah @ · ayah # goes on", "سمّع التكملة": "Recite the continuation", "غير واضح، أكمل التكملة": "Not clear yet, go on reciting",
    "لا توجد أسئلة هنا.": "No questions here.", "الآية #": "Ayah #", "القارئ يقرأ": "Reciter reads", "# مرة": "# time", "# مرات": "# times",
    "اسمع": "Listen", "اقرأ": "Read", "سمّع": "Recite", "اقرأها": "Read it", "اسمع مرة أخرى": "Listen again", "أخفِها وسمّع": "Hide and recite", "من البداية": "From the start",
    "استمع إلى القارئ وهو يقرأ الآية # مرة، وتابعها على الصفحة.": "Listen to the reciter read the ayah # time, and follow along on the page.",
    "استمع إلى القارئ وهو يقرأ الآية # مرات، وتابعها على الصفحة.": "Listen to the reciter read the ayah # times, and follow along on the page.",
    "استمع إلى القارئ وهو يقرأ الآيات # مرة، وتابعها على الصفحة.": "Listen to the reciter read the ayat # time, and follow along on the page.",
    "استمع إلى القارئ وهو يقرأ الآيات # مرات، وتابعها على الصفحة.": "Listen to the reciter read the ayat # times, and follow along on the page.",
    "استمع إلى القارئ وهو يقرأ الآية # مرة، والآية مخفية.": "Listen to the reciter read the ayah # time, with the ayah hidden.",
    "استمع إلى القارئ وهو يقرأ الآية # مرات، والآية مخفية.": "Listen to the reciter read the ayah # times, with the ayah hidden.",
    "اقرأ الآية وأنت تراها، وعندما تصبح جاهزًا أخفِها وسمّعها.": "Read the ayah while you see it; when you are ready, hide it and recite it.",
    "سمّع الآية من حفظك. إذا نسيت كلمة اضغط عليها لتظهر، وفي النهاية اضغط «انتهيت».": "Recite the ayah from memory. If you forget a word, tap it to show it; at the end tap «Done».",
    "نسيت # من # كلمة": "Forgot # of # words", "ما شاء الله، كلها صحيحة": "Masha'Allah, all right", "الآية اللي بعدها": "Next ayah", "أعد الآية": "Repeat the ayah",
    "ختمت القرآن، ما شاء الله": "You reached the end of the Quran, masha'Allah", "سمّع بالصوت": "Recite by voice", "قرأت بشكل صحيح": "I read it right",
    "الاستماع بدون إنترنت": "Listen offline", "الاستماع بدون إنترنت ومؤقت النوم": "Offline listening and sleep timer", "حمّل": "Download", "إلغاء التحميل": "Cancel download",
    "# من #": "# of #", "فشل #": "# failed", "أُلغي": "cancelled", "اكتمل": "done", "يوجد تحميل جارٍ": "A download is already running", "أُلغي التحميل": "Download cancelled",
    "حُفظت سورة @ للاستماع بدون إنترنت": "Surah @ saved for offline listening", "حُفظت الجزء % للاستماع بدون إنترنت": "Juz % saved for offline listening",
    "مؤقت النوم": "Sleep timer", "# دقيقة": "# min", "ساعة": "1 hour", "آخر السورة": "End of the surah", "إلغاء المؤقت": "Cancel the timer", "قفل": "Close",
    "النوم بعد # د": "Sleep in # min", "المقطع #–#": "Section #–#", "مسح": "Clear", "النوم آخر السورة": "Sleep at surah end", "ستتوقف التلاوة بعد # دقيقة": "Recitation stops in # min",
    "ستتوقف التلاوة في آخر السورة": "Recitation stops at the end of the surah", "أُلغي مؤقت النوم": "Sleep timer cancelled", "أُوقفت التلاوة، تصبح على خير": "Recitation stopped, good night",
    "@ · آية #": "@ · ayah #", "الآية": "Ayah", "حتى الآية #": "To ayah #", "حتى الآية": "To ayah", "من الآية": "From ayah", "الآيات التالية": "Next ayat", "أعد الآيات": "Repeat the ayat",
    "استمع إلى القارئ وهو يقرأ الآيات # مرة، والآيات مخفية.": "Listen to the reciter read the ayat # time, with the ayat hidden.",
    "استمع إلى القارئ وهو يقرأ الآيات # مرات، والآيات مخفية.": "Listen to the reciter read the ayat # times, with the ayat hidden.", "غير واضح، جرّب مرة أخرى": "Not clear, try again", "هذه الآية مكررة بنصها، فما الآية التالية هنا؟": "This ayah is repeated word for word: which ayah comes after it here?" };
  var D518 = {"تشغيل الأذان في الوضع الصامت": "Play the adhan in silent mode", "معنى الكلمة · سورة @ #":"Word meaning · Surah @ #", "التفسير والإعراب": "Tafsir and grammar", "لم تُنشئ نسخة احتياطية بعد": "No backup yet", "آخر نسخة اليوم": "Last backup: today", "آخر نسخة من # يوم": "Last backup # days ago", "ذكّرني بإنشاء نسخة كل شهر": "Remind me to back up every month", "نسخة احتياطية": "Backup", "مضى شهر دون نسخة احتياطية. اضغط واحفظها على Drive حتى لا تضيع علاماتك وحفظك.": "A month without a backup. Tap to save one to Drive so your bookmarks and hifz are not lost.", "طلابي": "My students", "أرسل للمحفّظ": "Send to teacher", "آخر اختبار: سورة @ · #٪": "Last test: Surah @ · #%", "آخر اختبار: سورة @ #–# · #٪": "Last test: Surah @ #–# · #%", "# آية نسيتها": "# ayat forgotten", "اسمك (ليعرفك المحفّظ)": "Your name (so your teacher knows you)", "يجري الطالب اختبار الحفظ، ثم من «المراجعة» يضغط «أرسل للمحفّظ». الصق رسالته هنا (يمكن أكثر من رسالة دفعة واحدة).": "The student takes a hifz test, then taps «Send to teacher» in Review. Paste the message here (several at once is fine).", "الصق رسالة الطالب أو الكود": "Paste the student's message or code", "أضف النتيجة": "Add result", "لا يوجد طلاب بعد.": "No students yet.", "# اختبار · آخر نتيجة #٪ · المتوسط #٪": "# tests · last #% · average #%", "بالكلمات": "By words", "على المصحف": "On the mushaf", "احذف الطالب": "Remove student", "لا يوجد كود QK2 في هذه الرسالة": "No QK2 code in this message", "أُضيفت # نتيجة": "# result(s) added", "هذه النتيجة موجودة سابقًا": "This result is already there"};
  for (var c518 in D518) if (D[c518] === undefined) D[c518] = D518[c518];
  // 5.58: the review ward is chosen once a day; the 30-day limit; the word is the unit of judgement
  var D558 = {
    "الاختبار العشوائي يسأل عن مواضع متفرقة. ولا يخرج الربع أو السورة من ورد اليوم حتى تُسمّع الآيات كلها، والأقرب لذلك «بالسرد».": "The random test asks about scattered places. A quarter or surah leaves today's ward only when all its ayat have been recited; «In order» is the direct way.", "تلقائي (يوزّع محفوظك على الشهر)": "Automatic (spreads what you memorised over the month)", "أتممتَ منه: # ربع/سورة": "Done so far: # quarter/surah",
    "ينتظر الأيام القادمة: # ربع/سورة": "Waiting for the coming days: # quarter/surah", "منها متأخر عن موعده: #": "of which past their date: #",
    "أتممتَ ورد اليوم ✓": "Today's ward is complete ✓", "أريد المزيد": "I want more",
    "لتراجع محفوظك كله (# صفحة) خلال # يومًا تحتاج إلى نحو # صفحة في اليوم، أو اختر «تلقائي».": "To review everything you memorised (# pages) within # days you need about # pages a day, or choose «Automatic».",
    "لم تبلغ نسبة الإتقان هنا في # أيام مراجعة متتالية أو أكثر. أيبقى في المراجعة، أم تعود إلى حفظه أولًا؟": "You have been below your mastery mark here on # review days in a row or more. Keep it in the review, or memorise it again first?",
    "يبقى في المراجعة": "Keep it in the review", "أعود إلى حفظه": "Memorise it again", "خرج من المراجعة، ويرجع إليها حين تبلغ نسبة الإتقان في اختباره": "It left the review and returns when you reach your mastery mark in a test on it",
    "تدخل السورة هذه القائمة بكلماتها كلها لا بربع منها: عندما تراجع #٪ من كلماتها على الأقل، وتكون نسبة الصواب #٪ أو أكثر.": "A surah joins this list by all of its words, not by one quarter of it: when you have reviewed at least #% of its words with #% or more of them right." };
  // 5.58: the review page as a card (lines with numbers are written in app.js, hzEn)
  var D558c = {
    "إعدادات الورد": "Review settings", "اختبار حر": "Free test", "سورة أو جزء أو آيات تختارها": "A surah, a juz' or ayat you choose", "كيف يعمل الورد؟": "How does the daily review work?",
    "طريقة الاختبار": "Test method", "لا مراجعة اليوم": "No review today", "لم يحن موعد شيء من محفوظك.": "Nothing you have memorised is due yet.",
    "اختبر ما تحفظه من «اختبار حر». يدخل الربع في وردك إذا بلغت ٨٠٪.": "Test what you know from “Free test”. A quarter joins your review once you score 80%.",
    "اخترت «اختبار عشوائي»: لا يخرج الربع من الورد حتى تُسمَّع آياته كلها.": "You chose “Random test”: a quarter leaves the review only when all its ayat have been recited.",
    "وردك أقل مما يكفي لمراجعة محفوظك كله في ٣٠ يومًا.": "Your daily amount is too small to review all you have memorised within 30 days.", "اجعله تلقائيًا": "Make it automatic",
    "لا يُقطع الربع، فقد يزيد الورد قليلًا على ما اخترت.": "Quarters are never split, so a day can run slightly over the amount you chose.",
    "إذا بلغتها انتقل الربع إلى موعده التالي، وإلا بقي في وردك وعاد إليك غدًا.": "When you reach it, the quarter moves to its next date; otherwise it stays in your review and comes back tomorrow." };
  for (var c558c in D558c) if (D[c558c] === undefined) D[c558c] = D558c[c558c];
  for (var c558 in D558) if (D[c558] === undefined) D[c558] = D558[c558];
  for (var c517 in D517) if (D[c517] === undefined) D[c517] = D517[c517];
  // Sprint 2 #40 #50 #43 #1/#35
  var DS2 = { "إلى الآية #": "To ayah #", "إلى الآية": "To ayah", "اختبار عشوائي": "Random test", "اختبار عشوائي (#–# آية، حتى نص صفحة)": "Random test (#–# verses, up to half a page)",
    "جرّب «اختبار عشوائي» أو مدى آخر.": "Try «Random test» or another range.", "لا توجد آيات خاطئة في هذا المدى. جرّب «اختبار عشوائي» أو مدى آخر.": "No wrong ayat in this range. Try «Random test» or another range.",
    "استئناف من المرة الماضية": "Resume from last time", "سورة @ · الآية #": "Surah @ · ayah #",
    "ذكِّرني": "Remind me","الكلمات التي تخطّيتها معلّمة بلون بنفسجي، ارجع واقرأها": "The words you skipped are marked in purple, go back and read them",
    "اقرأ من حفظك. إذا نسيت كلمة اضغط عليها لتظهر، وينتهي الاختبار تلقائيًا عندما تظهر كل الكلمات. الآيات #–# من #.": "Recite from memory. If you forget a word, tap it to show it; the test ends by itself once every word is shown. Ayat #–# of #." };
  var D527 = { "شكل إخفاء الكلمات في الحفظ والمراجعة": "Look of hidden words in memorisation and review", "رمادي (الأصلي)": "Grey (original)", "ضباب بحواف ناعمة": "Haze with soft edges", "نقط بدل الكلمات": "Dots instead of words", "ذهبي بإطار": "Gold with a border", "وردي بنفسجي": "Mauve pink", "أخضر مزرق": "Teal green" };
  for (var c527 in D527) if (D[c527] === undefined) D[c527] = D527[c527];
  for (var cS2 in DS2) if (D[cS2] === undefined) D[cS2] = DS2[cS2];
  for (var c513 in D513) if (D[c513] === undefined) D[c513] = D513[c513];
  for (var c49 in D49) if (D[c49] === undefined) D[c49] = D49[c49];
  for (var c39 in D39) if (D[c39] === undefined) D[c39] = D39[c39];
  for (var c38 in D38) if (D[c38] === undefined) D[c38] = D38[c38];
  var D30 = { "متابعة الصلوات": "Prayer tracker", "متابعة الصلوات ←": "Prayer tracker →", "الأسبوع السابق": "Previous week", "الأسبوع التالي": "Next week", "هذا الأسبوع": "This week",
    "السبت": "Sat", "الأحد": "Sun", "الاثنين": "Mon", "الثلاثاء": "Tue", "الأربعاء": "Wed", "الخميس": "Thu", "الجمعة": "Fri",
    "اضغط على الصلاة التي أدّيتها. تُفتح الخانة عند دخول وقتها.": "Tap each prayer you have prayed. A box opens when its time arrives.", "مؤدّاة": "prayed", "غير مؤدّاة": "not prayed" };
  for (var c30 in D30) if (D[c30] === undefined) D[c30] = D30[c30];
  var D34 = { "إذاعة القرآن الكريم": "Quran Karim radio", "الدولة": "Country", "مصر": "Egypt", "قطر": "Qatar", "دولة أخرى": "Another country",
    "لا تتوفر إذاعة رسمية لدولتك في التطبيق بعد، وهذه الإذاعات المتاحة.": "No official radio for your country is in the app yet; these are the stations available.",
    "الإذاعة متاحة في تطبيق أندرويد فقط.": "The radio is available in the Android app only.", "جارٍ الاتصال…": "Connecting…",
    "لا يوجد اتصال بالإنترنت.": "No internet connection.", "تعذّر الاتصال بالإذاعة الآن، حاول لاحقًا.": "Could not connect to the radio now, try again later.",
    "تشغيل الإذاعة": "Play radio", "إيقاف الإذاعة": "Stop radio", "المصدر:": "Source:", "الصفحة الرسمية": "Official page",
    "إذاعة الزيتونة للقرآن الكريم": "Zaitouna Radio for the Holy Quran", "الإذاعة التونسية": "Radio Tunisienne",
    "إذاعة القرآن الكريم من القاهرة": "Quran Karim Radio from Cairo", "الهيئة الوطنية للإعلام (ماسبيرو)": "National Media Authority (Maspero)", "مؤسسة قطر للإعلام": "Qatar Media Corporation (QMC)",
    "إذاعة القرآن الكريم – القناة الثانية": "Quran Karim Radio - Channel 2",
    "إذاعة القرآن الكريم من السعودية": "Quran Karim Radio from Saudi Arabia", "هيئة الإذاعة والتلفزيون": "Saudi Broadcasting Authority",
    "إذاعة القرآن الكريم الأردنية": "Jordan Quran Karim Radio", "مؤسسة الإذاعة والتلفزيون الأردنية": "Jordan Radio and Television Corporation",
    "إذاعة القرآن الكريم من الجزائر": "Quran Karim Radio from Algeria", "الإذاعة الجزائرية": "Algerian Radio",
    "إذاعة القرآن الكريم من سلطنة عُمان": "Quran Karim Radio from Oman", "وزارة الإعلام العُمانية": "Oman Ministry of Information",
    "إذاعة القرآن الكريم من البحرين": "Quran Karim Radio from Bahrain", "هيئة شؤون الإعلام": "Information Affairs Authority (Bahrain)" };
  for (var c34 in D34) if (D[c34] === undefined) D[c34] = D34[c34];
  var DUPD = { "يتوفر إصدار جديد من لوْح": "A new version of Lawh is available", "تحديث الآن": "Update now", "لاحقًا": "Later", "التحقق من التحديثات": "Check for updates", "تحقّق": "Check",
    "جارٍ التحقق…": "Checking…", "لديك أحدث إصدار (#)": "You have the latest version (#)", "يتوفر إصدار جديد (#)": "A new version is available (#)", "تعذّر الاتصال، حاول لاحقًا": "Couldn't connect, try again later" };
  for (var cUpd in DUPD) if (D[cUpd] === undefined) D[cUpd] = DUPD[cUpd];
  // Tajweed rule names, in app.js TJ_NAMES order. Their own list: «إخفاء» is also the «Hide» button (Settings), and one
  // key can't say both; it read «Ikhfa'» on the status-bar switch (5.43).
  window.TJ_EN = ["Hamzat al-wasl", "Lam shamsiyyah", "Silent letter", "Madd 'arid or lin (2 / 4 / 6)", "Madd munfasil (4 or 5)", "Madd muttasil (4 or 5)",
    "Madd lazim (6)", "Ghunnah", "Ikhfa'", "Ikhfa' shafawi", "Iqlab", "Idgham with ghunnah", "Idgham without ghunnah", "Idgham shafawi",
    "Idgham mutajanisayn", "Idgham mutaqaribayn", "Qalqalah"];
  // 5.42: lines built from parts that the phone pass found still in Arabic. Generated, so every combination matches.
  (function () {
    function put(k, v) { if (D[k] === undefined) D[k] = v; }
    // C14a: the memorisation hub (#/hifz). The hub itself renders its English with hzEn() (its titles collide with older entries); these cover the same strings elsewhere.
    // C14b: the home question and its setting (the p21 prototype's approved English)
    put("كيف تريد أن يساعدك التطبيق؟", "How would you like the app to help you?"); put("سنرتّب لك الشاشة الرئيسية على ذلك، ويمكنك تغييره من الإعدادات.", "We will arrange your home screen around it; you can change it in Settings.");
    put("القراءة والأذكار", "Reading and adhkar"); put("الحفظ والمراجعة", "Memorisation and review"); put("ترتيب الشاشة الرئيسية", "Home screen order");
    put("مجلسك اليوم", "Today's session"); put("ادخل المجلس", "Enter the session"); put("ابدأ برنامج الحفظ", "Start the memorisation programme");
    put("مجلسك: خطة يومية يتابعك فيها الشيخ", "Your session: a daily plan the shaykh follows with you"); put("مراجعة اليوم", "Today's review"); put("راجع", "Review");
    put("أدوات", "Tools"); put("اسمع وردّد", "Listen and repeat"); put("اختبر أي موضع", "Test any passage"); put("فرّق المتشابه", "Tell similar verses apart");
    put("أين وصلت", "Where you are"); put("سجل المراجعة", "Review log"); put("كل المواعيد", "All due dates");
    // Prayer names (the home tile «العشاء ٦:١٧ م», the bell / muezzin labels).
    var PR = [["الفجر", "Fajr"], ["الشروق", "Sunrise"], ["الظهر", "Dhuhr"], ["العصر", "Asr"], ["المغرب", "Maghrib"], ["العشاء", "Isha"]];
    PR.forEach(function (p) {
      put(p[0] + " #:# ص", p[1] + " #:# AM"); put(p[0] + " #:# م", p[1] + " #:# PM"); put(p[0] + " #:#", p[1] + " #:#");
      put("تنبيه " + p[0], p[1] + " alert"); put("مؤذن " + p[0], "Muezzin for " + p[1]);
    });
    // Adhan voices: the full names in the picker and the short name under each prayer, with or without the reminder.
    var VO = [["الحرم المكي", "Makkah Haram", "السعودية"], ["حمدان المالكي", "Hamdan Al-Malki", "السعودية"], ["منصور الزهراني", "Mansour Al-Zahrani", "السعودية"],
      ["ناصر القطامي", "Nasser Al-Qatami", "السعودية"], ["عبد الباسط عبد الصمد", "Abdul Basit Abdul Samad", "مصر"], ["محمد صديق المنشاوي", "Muhammad Siddiq Al-Minshawi", "مصر"],
      ["محمد رفعت", "Muhammad Refaat", "مصر"], ["مشاري العفاسي", "Mishary Alafasy", "الكويت"], ["أذان الفجر", "Fajr adhan", ""],
      ["نغمة المنبّه في الهاتف", "Phone alarm tone", ""], ["إشعار بدون صوت", "Silent notification", ""], ["الأذان معطّل", "Adhan off", ""]];
    var CO = { "السعودية": "Saudi Arabia", "مصر": "Egypt", "الكويت": "Kuwait" };
    VO.forEach(function (v) {
      put(v[0], v[1]); if (v[2]) put(v[0] + " (" + v[2] + ")", v[1] + " (" + CO[v[2]] + ")");
      put(v[0] + " · تذكير قبله # د", v[1] + " · reminder # min before");
      // «محمد» is also a surah name: tr() has already turned it into @ when it looks the line up.
      if (v[0].indexOf("محمد ") === 0) put("@ " + v[0].slice(5) + " · تذكير قبله # د", v[1] + " · reminder # min before");
    });
    put("أذان الفجر، مالك شيبة (المغرب)", "Fajr adhan, Malik Chebae (Morocco)");
    // Why today is a sunnah fast: any of these, in the order app.js (fastOf) lists them, joined with « و».
    var FA = [["يوم عرفة", "the Day of Arafah"], ["يوم عاشوراء", "the Day of Ashura"], ["تاسوعاء", "Tasu'a"], ["الأيام البيض", "the White Days"], ["الاثنين", "Monday"], ["الخميس", "Thursday"]];
    for (var m = 1; m < 1 << FA.length; m++) {
      var a = [], e = []; FA.forEach(function (f, i) { if (m & 1 << i) { a.push(f[0]); e.push(f[1]); } });
      put("يُستحب صيامه: " + a.join(" و"), "Sunnah to fast today: " + e.join(" and "));
    }
    put("#/#/# · # آية نسيتها", "#/#/# · # verses forgotten");
    // The next prayer's time and how long until it (prayer screen).
    [["ص", "AM"], ["م", "PM"]].forEach(function (x) { put("#:# " + x[0] + " · بعد # س # د", "#:# " + x[1] + " · in # h # min"); put("#:# " + x[0] + " · بعد # د", "#:# " + x[1] + " · in # min"); });
    put("استمع", "Listen");
    // Notifications and widgets (app.js translates them with T() before handing them to Android).
    PR.forEach(function (p) {
      put("صلاة " + p[0], p[1] + " prayer");
      [["ص", "AM"], ["م", "PM"]].forEach(function (x) { put("أذان " + p[0] + " الساعة #:# " + x[0] + "، استعد للصلاة.", p[1] + " adhan at #:# " + x[1] + ", get ready for the prayer."); });
      put("باقي # دقيقة على " + p[0], "# min until " + p[1]);
    });
    put("حان وقت أذكار الصباح، اضغط لتبدأ.", "Time for the morning adhkar, tap to start.");
    put("حان وقت أذكار المساء، اضغط لتبدأ.", "Time for the evening adhkar, tap to start.");
    put("من قرأ سورة @ يوم الجمعة أضاء له من النور ما بين الجمعتين. اضغط لتقرأها.", "Whoever reads Surah Al-Kahf on Friday, light will shine for him from one Friday to the next. Tap to read it.");
    put("صيام الغد", "Tomorrow's fast");
    for (var m2 = 1; m2 < 1 << FA.length; m2++) {
      var a2 = [], e2 = []; FA.forEach(function (f, i) { if (m2 & 1 << i) { a2.push(f[0]); e2.push(f[1]); } });
      put("غدًا يُستحب صيامه: " + a2.join(" و") + ". لا تنسَ السحور.", "Tomorrow is a sunnah fast: " + e2.join(" and ") + ". Don't forget suhoor.");
    }
    put("راجع اليوم سورة @.", "Review Surah @ today."); put("راجع اليوم ربعًا من سورة @.", "Review a quarter of Surah @ today.");
    put("راجع اليوم سورة @ و# ربع/سورة أخرى.", "Review Surah @ and # more quarter/surah today."); put("راجع اليوم ربعًا من سورة @ و# ربع/سورة أخرى.", "Review a quarter of Surah @ and # more quarter/surah today.");
    put("قراءتك اليوم", "Your reading today");
    put("قرأت # صفحة (# كلمة و# حرف). بكل حرف حسنة، والحسنة بعشر أمثالها.", "You read # pages (# words and # letters). Every letter is a good deed, and a good deed is rewarded tenfold.");
    put("لم تقرأ اليوم بعد. صفحة واحدة قبل النوم؟", "You haven't read today yet. One page before sleep?");
    put("هدف القراءة", "Reading goal"); put("بقي لك # صفحة وتحقق هدف اليوم.", "# more pages and you reach today's goal."); put("هدفك اليوم # صفحة، هيا نبدأ؟", "Your goal today is # pages. Shall we start?");
    put("ورد اليوم في انتظارك، اضغط لتكمل من حيث توقفت.", "Today's ward is waiting, tap to continue where you stopped.");
    put("مضى شهر دون نسخة احتياطية. اضغط واحفظها على Drive حتى لا تضيع علاماتك وحفظك.", "A month without a backup. Tap to save one to Drive so your bookmarks and memorisation are safe.");
    put("يتوفر إصدار جديد", "A new version is available");
    // 5.57: the automatic copy
    put("يحفظ التطبيق تلقائيًا بيانات الحفظ والمراجعة والقراءة والختمة والعلامات والملاحظات. إن كان النسخ الاحتياطي مفعّلًا في إعدادات هاتفك، رفع Android نسخة منها مرة في اليوم تقريبًا، وتعود وحدها عند إعادة التثبيت أو على هاتف جديد. قد يضيع آخر يوم.",
      "The app automatically saves your memorisation, review, reading, khatma, bookmarks and notes. If backup is turned on in your phone's settings, Android uploads a copy about once a day, and it comes back by itself after a reinstall or on a new phone. The last day may be lost.");
    put("أكمل القراءة · صفحة #", "Continue reading · page #"); put("أكمل القراءة · سورة @", "Continue reading · Surah @");
    // #32 the memorisation programme (screens in app.js "#32 برنامج الحفظ"; the lines with counts and dates are written in both languages there)
    put("وضع التلقين", "Talqin mode"); put("التلقين البسيط", "Simple talqin"); put("برنامج الحفظ", "Memorisation programme"); put("المجلس", "Session");
    put("تعذّر تحميل البرنامج، تحقّق من الاتصال وحاول مرة أخرى.", "The programme could not be loaded. Check the connection and try again.");
    put("السلام عليكم ورحمة الله وبركاته، كيف حالك؟", "Peace be upon you, and God's mercy and blessings. How are you?"); put("بخير، والحمد لله", "Well, praise be to God");
    put("بارك الله فيك، سأطرح عليك بضعة أسئلة لنضع خطة حفظك.", "May God bless you. I will ask you a few questions to set your memorisation plan."); put("ملخص خطتك", "Your plan");
    put("كم تريد أن تحفظ؟", "How much do you want to memorise?"); put("جزء أو سورة أو مدى", "A juz', a surah, or a range");
    put("كم يومًا في الأسبوع يلزمك للحفظ؟", "How many days a week do you need for memorisation?"); put("اختر يومًا واحدًا على الأقل", "Choose at least one day");
    put("ما مقدار حفظك اليومي؟", "What is your daily memorisation portion?"); put("أو حدّد المدة وسأحسب لك الورد.", "Or set the plan length and I will work out the daily portion.");
    put("كم ستراجع في كل مجلس؟", "How much will you review each session?"); put("ستُراجع ما حان موعد مراجعته فقط، والباقي وفق جدوله الزمني.", "You will review only what is due; the rest follows its schedule.");
    put("متى أذكّرك؟ وما نسبة الإتقان؟", "When should I remind you, and what mastery level?"); put("التذكير ونسبة الإتقان", "Reminder and mastery level");
    put("السؤال # من #", "Question # of #");
    // C22 (Q2/Q3): the goal question and the declared juz' of the placement test (composed lines are written in both languages in app.js)
    put("ما الذي تريده من المجلس؟", "What do you want from the session?"); put("اختر ما يناسبك، ويمكنك تغييره لاحقًا.", "Choose what suits you; you can change it later.");
    put("ما الأجزاء التي حفظتَها من قبل؟", "Which juz' did you memorise before?"); put("اختر كل جزء حفظتَه سابقًا، وسنقيس محفوظك فيها باختبار تشخيص قصير.", "Tick every juz' you memorised before, and I will measure it with a short diagnostic test.");
    put("أحفظ جديدًا", "I want to memorise something new"); put("أثبّت حفظًا قديمًا", "I want to consolidate what I memorised"); put("الاثنان معًا", "Both together");
    put("تثبيت المحفوظ", "Consolidating what you memorised"); put("ابدأ الآن: اختبار التشخيص", "Start now: the diagnostic test"); put("ابدأ حفظًا جديدًا", "Start new memorisation");
    put("أتممنا اختبار محفوظك، والحمد لله. أنبدأ الآن حفظًا جديدًا؟", "We have finished testing what you memorised, praise be to God. Shall we start new memorisation?");
    put("اليوم: مراجعتك. ولا جديد حتى ينتهي اختبار التشخيص.", "Today: your review. Nothing new until the diagnostic test is done.");
    put("ورد الحفظ الجديد ربع وجه حتى ينتهي اختبار التشخيص.", "Your new portion stays at a quarter page until the diagnostic test ends.");
    put("حان موعد مجلس الحفظ: اختبار محفوظك ومراجعته في انتظارك.", "It is time for your memorisation session: your placement test and review are waiting.");
    put("اختر جزءًا واحدًا على الأقل.", "Choose at least one juz'.");
    put("مدى", "Range"); put("الجزء", "Juz"); put("السورة", "Surah"); put("من السورة", "From surah"); put("من الآية", "From ayah"); put("إلى السورة", "To surah"); put("إلى الآية", "To ayah"); put("الآية #", "Ayah #");
    put("المقترح: جزء عمّ", "Suggested: Juz' 'Amma"); put("كل هذا المقدار محفوظ عندك، اختر مقدارًا آخر.", "You have memorised all of this amount; choose another one."); put("ابدأ بالمقترح", "Start with the suggested plan");
    put("يوم واحد على الأقل.", "At least one day.");
    put("حدّد الورد اليومي", "Set the daily portion"); put("حدّد مدة الخطة", "Set the plan length"); put("أنقص", "Decrease"); put("زِد", "Increase");
    put("الورد الناتج أكثر من وجهين، وهو فوق الحدّ الأعلى. غيّر المدة.", "The resulting portion is above two pages, the maximum. Change the length.");
    put("الورد الناتج أقل من ربع وجه، وهو دون الحدّ الأدنى. غيّر المدة.", "The resulting portion is below a quarter of a page, the minimum. Change the length.");
    put("ربع جزء", "A quarter juz'"); put("نصف جزء", "Half a juz'"); put("جزء كامل", "A full juz'"); put("ستُراجع ما حان موعد مراجعته فقط، والباقي في موعده.", "You will review only what is due; the rest stays on its schedule.");
    put("التذكير", "Reminder"); put("بعد الفجر بساعة", "One hour after Fajr"); put("بلا تذكير", "No reminder"); put("نسبة الإتقان", "Mastery level");
    put("لن تنتقل إلى الورد التالي حتى تُسمّع هذا الورد بإتقان #٪ أو أكثر.", "You will not move to the next portion until you recite this one at #% or more.");
    put("أتُكمل لاحقًا أم تُنهي الآن؟", "Continue later or finish now?"); put("أكمل لاحقًا", "Continue later"); put("أنهِ الآن", "Finish now");
    put("«أكمل لاحقًا» يحفظ موضعك، و«أنهِ الآن» يسجّل نتيجة ما أتممتَه.", "“Continue later” keeps your place. “Finish now” records the result of what you completed.");
    put("حُفظ موضعك. تجد زر الاستئناف في «المراجعة».", "Your place is saved. You will find the resume button in “Review”.");
    put("تُركت كاملة", "Skipped in full"); put("كاملة", "In full"); put("اقرأ ما تركتَه", "Read what I left");
    put("«اقرأ ما تركتَه» يفتح أول آية تركتَها، و«أنهِ الآن» يُظهر نتيجتك.", "“Read what I left” opens the first ayah you left. “Finish now” shows your result.");
    put("لديك اختبار لم يكتمل", "You have an unfinished test"); put("أتُكمل هذا الاختبار؟", "Continue this test?");
    put("إن بدأتَ الجديد سُجِّلت الآيات التي أتممتَها من السابق.", "If you start the new one, the ayat you finished in the previous test are recorded.");
    put("إن بدأتَه من جديد سُجِّلت الآيات التي أتممتَها منه.", "If you start over, the ayat you finished in it are recorded.");
    put("أكمل السابق", "Continue previous"); put("ابدأ الجديد", "Start the new one"); put("بداية جديدة", "Start over"); put("أكمل", "Continue");
    put("جهدك محفوظ: ما أتقنتَه خرج من وردك، وما بقي ينتظرك، وأوّله ما تعثّرتَ فيه.", "Your effort is saved: what you mastered has left today's review, and the rest awaits you, starting with what you stumbled on.");
    put("جهدك محفوظ: ما أتقنتَه خرج من وردك، وما بقي ينتظرك.", "Your effort is saved: what you mastered has left today's review, and the rest awaits you.");
    put("جهدك محفوظ لا يضيع، وما تعثّرتَ فيه أوّل ما ينتظرك في وردك.", "Your effort is saved and never lost; what you stumbled on comes first in your review.");
    put("إذا بلغتَ #٪ أو أكثر انتقل الربع إلى موعده التالي، وما دونها يبقى في ورد اليوم ويعود إليك غدًا، فإن كثر المتعثّر وُزّع على أيام.", "At #% or more, a quarter moves to its next date; below that it stays in today's review and comes back tomorrow; if many fall below it, they are spread over several days.");
    put("التصحيح آلي وقد يخطئ، فلا ننصح بأكثر من #.", "The marking is automatic and may err, so we do not recommend more than #.");
    put("نصائح لتسميع أدق", "Tips for more accurate recitation"); put("اقرأ في مكان هادئ وابتعد عن الضوضاء.", "Recite in a quiet place and keep away from noise.");
    put("اجعل الهاتف على مسافة ٣٠ سم تقريبًا من فمك، ولا تغطِّ الميكروفون بيدك.", "Keep the phone about 30 cm from your mouth, and do not cover the microphone with your hand.");   // the digits stay literal in this key: the line has 3 vowel marks, so only an exact match translates it
    put("اقرأ بصوت واضح وسرعة معتدلة، ودون سكوت طويل في منتصف الآية.", "Recite clearly at a moderate pace, without long pauses in the middle of a verse.");
    put("إذا كان التصحيح خاطئًا في كلمة قرأتها صحيحة، فاضغط على «قرأت بشكل صحيح».", "If the correction is wrong for a word you read correctly, tap “I read it correctly”.");
    put("جرّب الميكروفون", "Test the microphone"); put("فهمت", "Got it");
    put("فحص التسميع بالصوت", "Voice check"); put("البرنامج يحتاج إلى الميكروفون", "The programme needs the microphone"); put("التلقين البسيط يبقى متاحًا.", "Simple talqin stays available.");
    put("افتح التلقين البسيط", "Open simple talqin"); put("حمّل نموذج التسميع أولًا؛ لا تبدأ الخطة قبله.", "Download the recitation model first; the plan cannot start before it.");
    put("تحميل النموذج", "Download the model"); put("النموذج جاهز والميكروفون متاح.", "The model is ready and the microphone is available.");
    put("ختمتَ المقدار كله. بارك الله لك فيه.", "You have completed the whole amount. May God bless it for you."); put("الورد # من # · الختم المتوقع", "Portion # of # · Expected completion");
    put("الخطة موقوفة حاليًا.", "The plan is paused."); put("الورد الجديد: تلقين", "New portion: talqin"); put("تسميع الورد", "Recite the portion");
    put("تُفتح بعد المحطة السابقة", "Opens after the previous step"); put("الخطة", "Plan"); put("نصائح الميكروفون", "Microphone tips");
    put("نسبة الإتقان #٪", "Mastery level #%"); put("إنهاء الخطة", "End the plan");
    put("إنهاء الخطة؟ ستبقى نتائجك في خريطة الحفظ والمراجعة.", "End the plan? Your results stay in the memorisation map and reviews.");
    // #32 C4: the stations
    put("ابدأ التلقين", "Start the talqin"); put("سمّع الورد", "Recite the portion"); put("اقرأ الورد نظرًا", "Read the portion by sight"); put("قرأته", "I have read it");
    put("العودة إلى المجلس", "Back to the session"); put("أُغلق لليوم", "Closed for today"); put("الجزء التالي", "Next part"); put("أتممت التلقين", "I have finished the talqin");
    put("اقرأ الورد من المصحف أولًا، ثم تُفتح المحاولة التالية.", "Read the portion from the mushaf first; then the next attempt opens.");
    put("حمّل نموذج التسميع أولًا.", "Download the recitation model first."); put("الجزء # من #", "Part # of #"); put("محاولة # من #", "Attempt # of #");
    put("تم: #٪", "Done: #%"); put("الاعتراضات المتبقية: #", "Objections left: #");
    put("سمّع الورد من حفظك بالميكروفون. ما لم يُسمَع منك يُحسب خطأً، وفي النهاية اضغط «انتهيت».", "Recite the portion from memory with the microphone. Anything not heard counts as a mistake; tap “Done” at the end.");
    // #32 C5: the review and the similar-verses stations, the end of the majlis (counts and dates are written in both languages in app.js)
    put("ابدأ المراجعة", "Start the review"); put("تابع المراجعة", "Continue the review"); put("ابدأ المتشابهات", "Start the similar verses"); put("تابع المتشابهات", "Continue the similar verses");
    put("لا مراجعة مستحقة اليوم، والباقي في موعده.", "Nothing is due for review today; the rest is on schedule.");
    put("تُتخطّى هذه المحطة: المتشابهات في محفوظك أقل من ثلاثة أزواج.", "This step is skipped: you have fewer than three similar-verse pairs among what you have memorised.");
    put("تعذّر تحميل المتشابهات، تحقّق من الاتصال وحاول مرة أخرى.", "The similar verses could not be loaded. Check the connection and try again.");
    put("إنهاء المجلس", "Finish the session"); put("أتممت مجلس اليوم.", "Today's session is complete."); put("تُخطّيت", "Skipped");
    // #32 C6: the gate, the pause, the plan edit (counts, percents and dates are written in both languages in app.js)
    put("البوابة", "The gate"); put("ابدأ البوابة", "Start the gate"); put("تابع البوابة", "Continue the gate"); put("تُفتح بعد اجتياز البوابة", "Opens after you pass the gate");
    put("غبتَ عن مجلس، فنبدأ بالبوابة.", "You missed a session, so we start with the gate."); put("نبدأ مجلس اليوم بالبوابة.", "We start today's session with the gate.");
    put("طال غيابك، فأوقفنا الخطة.", "You have been away a long time, so we paused the plan."); put("نكمل كما كنا", "Continue as we were"); put("نعدّل الخطة", "Adjust the plan");
    put("إنهاء الإجازة الآن", "End the break now"); put("إجازة", "Break"); put("تعديل الخطة", "Edit the plan"); put("حفظ التعديل", "Save the edit");
    put("تُطبَّق التعديلات من المجلس القادم.", "Edits apply from the next session."); put("الأيام", "Days"); put("الورد", "Portion"); put("نسبة الإتقان", "Mastery level");
    // #32 C7: the badges, the sheikh's sentences, the completion screen, the amount, the reminder (counts, percents and dates are written in both languages in app.js)
    put("أول ورد محفوظ", "First memorised portion"); put("اجتزت أول ورد في برنامج الحفظ", "You passed your first portion in the memorisation programme");
    put("سبعة مجالس متتالية", "Seven sessions in a row"); put("حضرت سبعة مجالس حفظ متتالية", "You attended seven memorisation sessions in a row");
    put("ثلاثون مجلسًا", "Thirty sessions"); put("حضرت ثلاثين مجلسًا من برنامج الحفظ", "You attended thirty sessions of the memorisation programme");
    put("عشرة أوراد من أول محاولة", "Ten portions on the first attempt"); put("عشرة أوراد من أول محاولة بإتقان #٪ أو أكثر", "Ten portions on the first attempt at #% or more");
    put("ختم المقدار", "Amount completed"); put("أتممت حفظ مقدار الخطة كله", "You completed the whole amount of the plan");
    put("رجعت بعد غياب واجتزت البوابة، بارك الله فيك.", "You came back after an absence and passed the gate. May God bless you.");
    put("أتممتَ المراجعة، وغدًا محاولة جديدة للبوابة.", "You finished the review, and tomorrow is a new try at the gate.");
    put("لا بأس، نعيده غدًا من الاستماع.", "That is fine, we will repeat it tomorrow, starting from listening."); put("المراجعة اليوم حفظٌ للغد.", "Today's review is memorisation for tomorrow.");
    put("وسّع المقدار", "Widen the amount"); put("خطة جديدة", "New plan"); put("تعديل المقدار", "Edit the amount"); put("حفظ المقدار", "Save the amount"); put("ضيّق المقدار", "Narrow the amount");
    put("آخر آية في المقدار", "Last ayah of the amount");
    put("اختر آخر آية في المقدار الجديد: بعد الحالية للتوسعة، أو قبلها للتضييق.", "Choose the last ayah of the new amount: after the current one to widen, before it to narrow.");
    put("لا يمكن أن تسبق آخر آية أول آية في المقدار.", "The last ayah cannot come before the first ayah of the amount.");
    put("ما حفظته خارج المقدار يبقى في سجل الحفظ والخريطة.", "What you have memorised outside the amount stays in the memorisation record and the map.");
    put("تضييق المقدار؟ ما حفظته خارج المقدار يبقى في سجل الحفظ والخريطة.", "Narrow the amount? What you have memorised outside it stays in the memorisation record and the map.");
    put("بدء خطة جديدة؟ يُحفظ سجل هذه الخطة في الجهاز نسخةً واحدةً فقط (آخر خطة مكتملة)، وتبدأ الخطة الجديدة بسجل فارغ. ستبقى نتائجك في خريطة الحفظ والمراجعة.",
      "Start a new plan? The record of this plan is kept on the device as a single copy (the last completed plan only), and the new plan starts with an empty record. Your results stay in the memorisation map and reviews.");
    put("سمّع الموضع من حفظك بالميكروفون. ما لم يُسمَع منك يُحسب خطأً، وفي النهاية اضغط «انتهيت».", "Recite the passage from memory with the microphone. Anything not heard counts as a mistake; tap “Done” at the end.");
    // #32 C12 (part A): the daily-time option of question 3, the instalment day (the review first, the quarter page after it); counts and sentences with numbers are written in both languages in app.js
    put("أو حدّد المدة أو الوقت المخصّص وسأحسب لك الورد.", "Or set the plan length or your daily time and I will work out the portion.");
    put("الورد اليومي", "Daily portion"); put("مدة الخطة", "Plan length"); put("الوقت المخصّص", "Daily time"); put("أيام", "Days"); put("أسابيع", "Weeks"); put("أشهر", "Months");
    put("الدقائق في اليوم", "Minutes a day"); put("مقترح", "Suggested"); put("مخصّص", "Custom");
    put("بهذا الخيار يُتخطّى السؤال ٤ (مقدار المراجعة)، فوقتك هو الذي يحدّده.", "With this option question 4 (review amount) is skipped; your time sets it.");
    put("أقل من ٢٠ دقيقة: تتبدّل الأيام، يوم جديد (ربع وجه) ثم يوم مراجعة بالوقت كله.", "Under 20 minutes: the days alternate, a new day (a quarter page) then a review day using all your time.");
    put("تُفتح بعد اجتياز المراجعة", "Opens after the review is passed");
    // #32 C12 (part B): the adoption card, the why lines, the request card, the opening cue, "Remind me", the gate's excuse, the menu, the fast switch; sentences with numbers are in app.js (hzEn)
    put("لا الآن، أبدأ بداية جديدة", "Not now, start fresh"); put("اختر أجزاء", "Choose ajza'"); put("نعم، كله", "Yes, all of it");
    put("اختر ما تريد مراجعته من أجزائك المحفوظة.", "Choose what to review from the ajza' you have memorised.");
    put("اختبار التشخيص", "Diagnostic test");
    put("الاختبار الدوري", "Periodic test"); put("ابدأ الاختبار", "Start the test"); put("تُفتح بعد اجتياز الاختبار الدوري", "Opens after you pass the periodic test"); put("تابع الاختبار", "Continue the test");
    put("قيد التثبيت", "Being consolidated"); put("(قيد التثبيت)", "(being consolidated)"); put("وحدات التثبيت تُختبر اليوم ولا تُحسب دَينًا عليك.", "Units being consolidated are tested today and never count as backlog.");
    put("لماذا؟", "Why?"); put("أتقن مراجعة اليوم فيُفتح لك ربع وجه جديد.", "Master today's review to unlock a new quarter page.");
    put("إن لم تجتز: مجلس اليوم سيكون مراجعة فقط، وغدًا ستكون محاولة جديدة.", "If you do not pass: today's session will be review only, and tomorrow there will be a new attempt.");
    put("أكمل", "Continue"); put("ذكِّرني", "Remind me"); put("المطلع لا يدخل في النتيجة", "The opening words are not scored");
    put("الكلمة المكشوفة محسوبة خطأً ولا رجوع فيها.", "The revealed word counts as a mistake and cannot be undone.");
    put("أعد قراءة الورد.", "Read the portion again."); put("اقرأ الورد", "Read the portion"); put("إلى المتشابهات", "To similar verses");
    put("شارك", "Share"); put("بارك الله فيك", "May Allah bless you"); put("كان عندي عذر", "I had an excuse"); put("قُبل عذرك: لا بوابة اليوم، وسلسلتك مجمّدة ولم تنقطع.", "Your excuse is accepted: no gate today, and your streak is frozen, not broken.");
    put("إيقاف البرنامج مؤقتًا", "Pause the programme"); put("أسرع: ضاعِف المراجعة حتى يُسدَّد", "Faster: double the review until it is cleared");
    put("تتوقف المضاعفة تلقائيًا عندما يصير الدين أقل من ٦.", "Doubling stops by itself once the backlog drops below six.");
    // #32 C12c: the station on the mushaf page (the toggle, the fixed bar, the talqin buttons); «Passage n of N» and «Continue passage n of N» are written in both languages in app.js (hzEn)
    put("في المجلس", "In the session"); put("على صفحة المصحف", "On the mushaf page"); put("رجوع", "Back"); put("انتهيت", "Done");
    // #32 C12c: the simple talqin (position line, ✎ sheet, «أضِفه»); the one-time tip and «أُضيفت…» are also written in both languages in app.js (hzEn)
    put("ابدأ", "Start"); put("تغيير الموضع", "Change the passage"); put("اختر الموضع", "Choose the passage"); put("تمّ", "Done");
    put("أضِفه إلى مراجعتي", "Add it to my review"); put("أُضيفت هذه الآيات إلى مراجعتك، وستأتيك في موعدها.", "These ayahs have been added to your review; they will come up when due.");
    put("أتريد أن يتابعك الشيخ كل يوم؟", "Would you like the shaykh to follow you every day?"); put("ابدأ برنامج الحفظ", "Start the memorisation programme");
    put("لقّنّي هذه الآية", "Teach me this ayah"); put("صار الموضع هنا، اضغط ✎ لتغييره", "The passage is now here; tap ✎ to change it");
    put("أكمل التلقين", "Continue talqin"); put("التلقين", "Talqin"); put("إغلاق", "Close");
    // 5.56: the hifz map by words (the why lines and the one-time note carry numbers: both languages in app.js)
    put("ما شاء الله، أحسنت. ثبَّت الله حفظك.", "Masha’Allah, beautifully done. May Allah keep it firm in your heart."); put("أحسنت، ولم يثبت خطأ في تلاوتك.", "Well done. No mistake was found in your recitation.");
    put("حفظٌ راسخ، ولم تبقَ إلا مواضع يسيرة.", "Firm memorisation, with only a little left to polish."); put("كلُّ إعادةٍ تُثبّت ما قبلها، فخذها موضعًا موضعًا.", "Each repetition makes it firmer. Take it one place at a time.");
    put("أحسنت! أعِد الكلمات الملوّنة وستحفظها.", "Well done! Say the coloured words again and you will have them."); put("أحسنت! حفظك جميل.", "Well done! Lovely memorising.");
    put("أعِد الخاطئ فقط", "Repeat mistakes"); put("إعادة الخاطئ", "Repeating mistakes"); put("أحسنت، ولم يبقَ إلا موضع واحد.", "Well done, only one place is left."); put("أحسنت، ولم يبقَ إلا موضعان.", "Well done, only two places are left."); put("أعِد الآية المخفية من حفظك، وما تصيبه يُصحَّح في تقريرك.", "Recite the hidden ayah from memory; what you get right is corrected in your report."); put("أسمعك… أعِد الآية المخفية من حفظك", "Listening… recite the hidden ayah from memory"); put("كل تقارير التسميع", "All recitation reports");
    put("لم يظهر خطأ", "No mistake found"); put("كل الأنواع", "All kinds"); put("الموضع السابق", "Previous place");
    put("«لم يتأكد» ليس خطأً، ولا يدخل في النتيجة.", "“Not sure” is not a mistake and is left out of the score.");
    put("التصحيح آلي وقد يخطئ، ولا يغني عن المعلّم.", "Marking is automatic and can be wrong. It does not replace a teacher.");
    put("تراجع عن الاعتراض", "Undo the objection"); put("لم يبقَ لك اعتراض", "none left");
    put("بدأ يوم جديد وحُفظت النتيجة، فلا يمكن تعديلها.", "A new day has begun and the result is saved, so it can no longer be changed.");
    put("سُجِّلت قبل الاستئناف، فلا يمكن تعديلها", "Recorded before you resumed, so it cannot be changed"); put("إنهاء الإعادة", "End the practice"); put("كان صوتك منخفضًا، فربما لم يلتقط التطبيق بعض كلماتك. قرّب الهاتف أو ارفع صوتك قليلًا.", "Your voice was low, so the app may have missed some of your words. Bring the phone closer or speak up a little.");
    put("كان في المكان ضجيج، فربما لم يلتقط التطبيق بعض كلماتك. اقرأ في مكان أهدأ إن أمكن.", "There was noise around you, so the app may have missed some of your words. Recite somewhere quieter if you can."); put("لم يلتقط التطبيق تلاوتك. قرّب الهاتف أو ارفع صوتك قليلًا.", "The app did not pick up your recitation. Bring the phone closer or speak up a little."); put("إنهاء الاختبار", "End the test"); put("أتمم آية واحدة على الأقل لتظهر النتيجة", "Finish at least one ayah to see a result");
    put("بقيت كلمات لم تُسمع. اقرأها، أو المس الكلمة لتظهر.", "Some words were not heard. Recite them, or tap a word to show it.");
    put("لم يتأكد", "not sure"); put("ما شاء الله، لا خطأ", "Masha'Allah, no mistakes"); put("النتيجة", "score"); put("لم يتأكد التطبيق من أي كلمة، فلم تُسجَّل نتيجة.", "The app was not sure of any word, so no result was recorded.");   // 5.59
    put("كلمات محفوظة", "Words memorised"); put("حفظتَ # كلمة", "# words memorised"); put("من # كلمة", "of # words"); put("#٪: تذكّرت # من # كلمة", "#%: remembered # of # words");
    put("تأكّد منها الآن", "Confirm them now"); put("مربعات تنتظر التأكيد", "Squares waiting to be confirmed");
    put("مجلس الحفظ", "Memorisation session"); put("حان موعد مجلس الحفظ: ورد اليوم في انتظارك.", "It is time for the memorisation session: today's portion is waiting for you.");
  })();
  for (var c in CITY) D[c] = CITY[c];

  var AR_DIGITS = /[٠-٩]/g;
  function latin(s) { return s.replace(AR_DIGITS, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); }); }
  var names = null, nameIdx = {};
  function surahNames() {
    if (names || !window.QURAN) return names;
    names = QURAN.s.map(function (x) { return x[0]; });
    names.forEach(function (n, i) { nameIdx[n] = i; });
    return names;
  }
  var juzRe = new RegExp("الجزء (" + JUZ_AR.slice().sort(function (a, b) { return b.length - a.length; }).join("|") + ")(?=$|[\\s·)،])", "g");
  var surahRe = null;
  // Quran or dua text (several vowel marks) is never translated.
  var HARAKAT = /[ً-ْٰۡ]/g;

  function tr(text) {
    var t = text.replace(/\s+/g, " ").trim();
    if (!t || !/[؀-ۿ]/.test(t)) return null;
    // An exact interface line wins first: UI text with a few shaddas (التعرّف، القرّاء) is not Quran text.
    if (D[t] !== undefined) return D[t];
    if ((t.match(HARAKAT) || []).length >= 3) return null;
    if (/^[٠-٩]+$/.test(t)) return latin(t);
    // Clock times and short dates written by the app (prayer times, the imsakiya).
    var tm = t.match(/^([٠-٩]{1,2}:[٠-٩]{2})(?: ([صم]))?$/); if (tm) return latin(tm[1]) + (tm[2] ? (tm[2] === "ص" ? " AM" : " PM") : "");
    var dm = t.replace(/\u200f/g, "").match(/^(الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت)، ([٠-٩]+)\/([٠-٩]+)$/);
    if (dm) return WD[dm[1]] + " " + latin(dm[2]) + "/" + latin(dm[3]);
    var vals = [];
    surahNames();
    if (names && !surahRe) surahRe = new RegExp("(^|سورة |: |\\(|^[٠-٩]+\\. )(" + names.slice().sort(function (a, b) { return b.length - a.length; }).join("|") + ")(?=$|[\\s)·،…»:.])", "g");
    // Placeholders in the order they appear in the text.
    var marks = [];
    var k = t.replace(juzRe, function (m, j, off) { marks.push([off, "%", JUZ_AR.indexOf(j) + 1]); return "الجزء \u0002"; });
    if (surahRe) k = k.replace(surahRe, function (m, pre, n, off) { marks.push([off + pre.length, "@", SURAH_EN[nameIdx[n]]]); return pre + "\u0003"; });
    k = k.replace(/[٠-٩0-9]+(?:[.,٫][٠-٩0-9]+)?/g, function (m, off) { marks.push([off, "#", latin(m).replace("٫", ".")]); return "\u0001"; });
    // Positions above are in shifting strings; the order of appearance is what matters, and each kind keeps its own order.
    var byKind = { "#": [], "@": [], "%": [] };
    marks.forEach(function (m) { byKind[m[1]].push(m[2]); });
    k = k.replace(/\u0001/g, "#").replace(/\u0002/g, "%").replace(/\u0003/g, "@");
    var v = D[k];
    // Text that already ends in English (a surah's English name) keeps that part.
    if (v === undefined) { var m = k.match(/^(.*?)( · [^\u0600-\u06FF]+)$/); if (m && D[m[1]] !== undefined) v = D[m[1]] + m[2]; }
    if (v === undefined) return null;
    var it = { "#": 0, "@": 0, "%": 0 };
    return v.replace(/[#@%]/g, function (p) { var x = byKind[p][it[p]++]; return x === undefined ? p : x; });
  }
  window.T = function (s) { var r = tr(s); return r === null ? s : r; };

  var SKIP = ".quran,.ayah,.basmala,.book-text,.z-text,.z-pre,.z-fadl,.z-note,.z-src,.ay-text,.result .txt,.page-cap .txt,.tr-en,.learn-card p,.tj-words,.tj-ex,.ayah-no";
  function fixText(n) {
    var el = n.parentElement;
    if (!el || el.closest(SKIP)) return;
    if (n.__tr === n.nodeValue) return;
    var r = tr(n.nodeValue);
    if (r !== null) { var lead = n.nodeValue.match(/^\s*/)[0], tail = n.nodeValue.match(/\s*$/)[0]; n.nodeValue = lead + r + tail; }
    n.__tr = n.nodeValue;
  }
  function fixAttrs(el) {
    ["aria-label", "placeholder", "title", "alt"].forEach(function (a) {
      var v = el.getAttribute && el.getAttribute(a); if (!v) return;
      var r = tr(v); if (r !== null) el.setAttribute(a, r);
    });
  }
  function walk(root) {
    if (root.nodeType === 3) { fixText(root); return; }
    if (root.nodeType !== 1) return;
    if (root.closest && root.closest(SKIP)) return;
    fixAttrs(root);
    root.querySelectorAll("[aria-label],[placeholder],[title],[alt]").forEach(fixAttrs);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) fixText(n);
  }
  function start() {
    walk(document.body);
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === "characterData") fixText(m.target);
        else if (m.type === "attributes") fixAttrs(m.target);
        else m.addedNodes.forEach(walk);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-label", "placeholder", "title"] });
    var t = document.getElementById("title");
    document.title = "Lawh";
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
