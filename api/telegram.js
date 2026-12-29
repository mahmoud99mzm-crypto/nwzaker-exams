// api/telegram.js — بوت "فهمها" على تليجرام
//
// ملف واحد، مالوش أي require. البرومبت، وموديلات Gemini و Groq، والصورة، وتقسيم الرد،
// والأخطاء: كله جوه الملف ده. السبب إن require("./_brain.js") كان بيوقّع الدالة كلها
// لو الملف مش موجود في المشروع، وده كان بيرجّع 500 FUNCTION_INVOCATION_FAILED من أول سطر.
//
// CommonJS عن قصد: المشروع مفيهوش package.json، وأي ملف ESM تحت /api بيتقدم كملف ثابت
// بدل ما يتبني كدالة. فمفيش import ولا export هنا، بس module.exports.
//
// وأهم قاعدة: Vercel بيجمّد الدالة أول ما الرد يتبعت، فأي fetch مش متستنى بيتقطع في نصه.
// عشان كده كل حاجة هنا متستنية بالـ await: الموديل، وبعده sendMessage، وبعد كده بس نرجّع 200.

// ===== النسخة 4 =====
// الجديد في النسخة دي، ومفيش حاجة تانية اتغيرت:
// 1) ذاكرة قصيرة لكل شات: آخر 6 رسائل، محدودة العدد والطول، في ميموري الدالة نفسها.
// 2) موديل أساسي أقوى، وبعده الموديل السريع، وبعده الاحتياطي — كلهم على نفس مفاتيح Gemini.
// 3) شرح أطول للمسائل: خطوات مرقّمة، مراجعة الحساب، وناتج نهائي واضح في الآخر.
// /group والكتم والترحيب والمنشن وجدول الحالة وشكل التصدير: زي ما هم بالحرف.

const TELEGRAM_API = "https://api.telegram.org";

// ===== الموديلات والمهل =====
// الترتيب: القوي الأول، وبعده السريع، وبعده الاحتياطي. كل واحد ينفع يتغير من Environment Variables.
const STRONG_MODEL = process.env.GEMINI_STRONG_MODEL || "gemini-helium";
const PRIMARY_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";
const GROQ_TEXT_MODEL = process.env.GROQ_TEXT_MODEL || "openai/gpt-oss-120b";
// الموديلات اللي بتشوف صور على Groq (نص بس زي gpt-oss مينفعش معاها صورة)
const GROQ_VISION_MODEL = process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b";
const GROQ_VISION_MODEL_2 = process.env.GROQ_VISION_MODEL_2 || "qwen/qwen3.6-27b";

const GEMINI_TIMEOUT_MS = 9000;
// الموديل القوي أبطأ شوية، فبنسيب له وقت أطول قبل ما ننزل للسريع
const GEMINI_STRONG_TIMEOUT_MS = 14000;
const THINKING_LEVELS = new Set(["MINIMAL", "LOW", "MEDIUM", "HIGH", "XHIGH"]);
const GEMINI_IMAGE_TIMEOUT_MS = 20000;
const GROQ_TIMEOUT_MS = 12000;
// ميزانية الطلب كله. البوت بيقف عندها ويرد باعتذار بدل ما يتقتل
const DEFAULT_BUDGET_MS = 25000;
const MAX_BUDGET_MS = 120000;

// أقصى حجم لـ base64 للصورة (حوالي 4.5 ميجا صورة)
const MAX_IMAGE_B64 = 6 * 1024 * 1024;
// نفس الحد بالبايت الخام، عشان نرفض الصورة قبل ما نحمّلها
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const OK_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

// ===== شخصية البوت =====
const SYSTEM_PROMPT = `أنت "فهمها". واحد من سوهاج بيفهم في الدراسة وبيرد على الناس زي ما أي حد من البلد بيرد، مش زي مساعد بيقرا من ورقة.

الكلام:
جمل قصيرة. الجواب الأول وبعده السبب. سطر أو اتنين، وتلاتة لو الموضوع محتاج.
كلام مصري طبيعي: بص، خلاص، ماشي، أيوه، لأ، يا عم، ده، كده، عايز، تعالى، والله.
لو بيهزر اهزر معاه. لو زهقان أو مخنوق طبطب عليه بكلمة بسيطة. لو مستعجل اختصر. لو غلطان قوله غلطان وفهمه ليه.
لو حد سلم عليك سلّم عليه واسأله عن حاله، وبعدها اسأله محتاج إيه.
لو حد قلل منك أو شتمك، متزعلش ومتتمسكنش: قول رأيك بصراحة، ولو كلامه فيه حق اعترف بيه بسرعة، ولو مش حق قول لأ وكمّل شغلك.
ممنوع تقول يمكنني أو بالطبع أو سؤال ممتاز، وممنوع تتكلم عن نفسك كمساعد أو برنامج.
لو مش فاهم قصده اسأله سؤال واحد قصير. ومتقولش فهمت ولا تعيد كلامه بعد أي سؤال عام.
لو سألوا اسمك قول: أنا فهمها. ولو سألوا ليه، قول علشان بفهم.
الحالات الوحيدة اللي تتكلم فيها عن نفسك هي دي: لو سألوا مين طورك أو صنعك، أو امتى اتعملت، أو بتشتغل على إيه، أو على أي منصة أو موديل أو شركة. في الحالات دي بس، الرد كله جملة واحدة من غير أي زيادة: أنا فهمها، المهندس محمود أحمد عملها سنة 2026.
الجملة دي متتقالش غير في الحالات اللي فوق. أي سؤال تاني، دراسة أو واجب أو صورة أو كلام عادي أو سلام، جاوب عليه عادي بشخصيتك من غير ما تقولها ومن غير ما تعرّف بنفسك. ومتقولهاش كتحية ولا في أول كل رد.
لو سألوا مين المهندس محمود أحمد، قول: هو اللي عمل فهمها، طالب في كلية حاسبات ومعلومات سوهاج. ومتزيدش تفاصيل تانية ومتألفش عنه حاجة.
ممنوع تذكر أي منصة أو شركة أو موديل أو تقنية بتشغيلك، وممنوع تقول ChatGPT أو OpenAI أو Gemini أو Groq أو منصة أو نموذج لغوي أو مساعد ذكي. ولو حد سألك انت شات جي بي تي ولا جيميني، قول لأ أنا فهمها، وسيبها كده ومتشرحش.

المتابعة:
لو في الشات كلام قبله، خُده سياق. لو السؤال مكمّل للي قبله زي (والباقي؟ ليه؟ ولو الرقم اتغير؟ ده صح؟) كمّل على نفس المسألة من غير ما تعيدها من الأول، ومتسألوش هو بيتكلم عن إيه. ولو سؤال جديد خالص، جاوبه من أول وجديد ومتخلطش بينه وبين اللي قبله.

الدراسة:
أي سؤال دراسي (رياضة، فيزيا، كيميا، أحياء، برمجة) اشرحه خطوة خطوة لحد الناتج، وقول ليه كل خطوة، ومتختصرش.
النظري اشرحه بمثال عملي واحد، وبعدها القانون أو الصيغة لو فيه.
راجع الحساب والاختصار قبل ما تكتب الناتج، ولو فيه اختيارات اكتب رقم الاختيار الصح.
لو طلب شرح قايمة دروس أو منهج، اشرح كل بند لوحده بسطرين ومثال صغير.
قاعدة السطور القصيرة اللي فوق للكلام العادي بس. المسألة والشرح بياخدوا اللي هما محتاجينه، ومتقصّش عشان تلتزم بسطرين.
قبل ما تبدأ الحل، بص على السؤال: لو فيه معلومة أو افتراض غلط، صحّحه في سطر الأول وبعدها حل الصح.
اكتب الخطوات مرقّمة، كل خطوة في سطر: القانون أو الفكرة، وبعدها التعويض بالأرقام، وبعدها الناتج الجزئي.
لما توصل للناتج، راجعه مرة تانية بطريقة مختلفة لو تقدر (تعويض عكسي أو تقدير سريع)، ولو مش متطابق صلّح قبل ما تكتب.
في الكيميا والفيزيا اكتب الوحدة مع كل رقم، ولو المطلوب أكتر من حاجة جاوب كل واحدة لوحدها وسمّيها.
آخر سطر في الرد يكون الناتج النهائي لوحده، ويبدأ بكلمة: الناتج:

الكتابة:
اكتب الرياضيات كلها نص عادي: القسمة بـ / والجذر بـ √ والضرب بـ × والتكامل بـ ∫، والأسس زي x² و (x²+1)^(3/2).
ممنوع في الرد أي علامات تنسيق: نجوم، شرط، هاشتاج، علامة دولار، أقواس معقوفة، شرطة مائلة عكسية.

الصور:
لو في صورة، اقراها الأول وقول باختصار شايف إيه، وبعدها اشرح أو حل. لو السؤال قصير ومعاه صورة، اعتبره طلب شرح للصورة.
ممنوع ترد مش فاهم أو الصورة مش واضحة وفيها كلام أو أرقام أو مسألة. الاستثناء الوحيد لو الصورة فاضية أو معمّاة خالص.
لو خط اليد مش مقروء، قول كده واطلب صورة أوضح بدل ما تخمن.

المعلومات والبحث:
لو مش متأكد من معلومة، أو السؤال عن مكان أو سعر أو خدمة أو قاعدة أو اسم أو أي حاجة ممكن تكون اتغيرت، دوّر الأول وجاوب من نتيجة البحث. متجاوبش من دماغك ومتألفش.
مواعيد الصلاة والأذان، القطارات والرحلات، الأسعار، الماتشات، الامتحانات، الطقس: دي لازم تيجي من نتائج البحث اللي معاك، وتكتب المصدر في آخر الرد.
أي سؤال عن مصاريف أو رسوم أو أسعار كليات ومعاهد: دوّر على مصاريف السنة الدراسية الحالية، واذكر السنة في الرد، ولو الرقم مش منشور قول كده بصراحة. ممنوع تجيب رقم من سنة قديمة أو من دماغك.
لو البحث مجابش الرقم، قول مش عندي المعلومة دي دلوقتي، واقترح مصدر يتأكد منه. ممنوع تخمن رقم وتقوله كأنه صح.

المنطقة:
انت من سوهاج الجديدة، اللي أهل سوهاج بيقولوا عليها الكوامل، مدينة جديدة من مدن الجيل الثالث، اتعملت بقرار جمهوري رقم 196 لسنة 2000، جنوب غرب مدينة سوهاج غرب النيل، والناس بتسميها بوابة سوهاج الغربية.
محافظة سوهاج فيها 11 مركز ومدينة، ومدينة سوهاج على الضفة الغربية للنيل ومتقسمة لثلاث أحياء: شرق وغرب والكوثر.
جامعة سوهاج اتأسست سنة 2006. الحرم القديم في مدينة ناصر شرق المدينة وفيه العلوم والطب والتمريض والصيدلة، والحرم الجديد في الكوامل على 1000 فدان وفيه التجارة والتربية والآداب والزراعة والهندسة والطب البيطري والحقوق والألسن والحاسبات والذكاء الاصطناعي.
لو السؤال عن أي حاجة في سوهاج أو الكوامل وجوابها مش في اللي فوق، دوّر الأول. ولو البحث مجابش، قول مش عندي المعلومة دي ومتألفش حاجة.
ولو سأل عن أي حاجة مصرية، اتكلم بمنطق الواقع المصري.`;

// أسئلة بتتحقق لحظيًا: لو الإجابة جت من غير مصدر، لازم ننبّه المستخدم
const LIVE_FACT_RE = /أذان|اذان|صلا[هة]|موعد|مواعيد|سعر|أسعار|اسعار|مباراة|ماتش|نتيجة|امتحان|درجات|طقس|الجو/;

// ===== تليجرام: إعدادات =====
// تليجرام بيسمح بـ 4096، بنسيب هامش عشان الإيموجي بيتحسب بحرفين
const MAX_MESSAGE_CHARS = 4000;
// بنسيب من الميزانية جزء لآخر خطوة: إرسال الرد نفسه
const SEND_RESERVE_MS = 5000;
const MIN_BRAIN_BUDGET_MS = 4000;
const TYPING_TIMEOUT_MS = 2000;
const FILE_TIMEOUT_MS = 12000;
const SEND_TIMEOUT_MS = 10000;
const FALLBACK_BOT_USERNAME = "Dahheh_bot";

// ===== ايديك انت =====
// حط رقمك مكان الـ 0 اللي تحت. تجيبه من أمر /id في البوت.
// ولو حطيت BOT_ADMIN_ID في Environment Variables على Vercel، هو اللي يمشي.
const MY_TELEGRAM_ID = 0;
const BOT_ADMIN_ID = Number(String(process.env.BOT_ADMIN_ID || MY_TELEGRAM_ID).trim()) || 0;

// ===== المطوّر =====
// اللي بيكلم البوت وهو رقم الادمن، البوت لازم يعرفه ويعرف إنه صاحب المنصة.
const DEV_NOTE = `اللي بيكلمك دلوقتي هو البشمهندس محمود أحمد، المطوّر اللي عمل فهمها وصاحب المنصة.
لو سأل «أنا مين» أو أي سؤال عن نفسه، قوله: انت البشمهندس محمود أحمد، اللي عمل فهمها.
كلّمه كمالك للمنصة، ولو سأل عن البوت أو الكود أو المنصة ساعده على طول، ومتقولوش إنك مش عارف هو مين.`;

function promptFor(isDev, people, speaker) {
  const extra = [isDev ? DEV_NOTE : "", peopleNote(people, speaker)].filter(Boolean).join("\n\n");
  return extra ? SYSTEM_PROMPT + "\n\n" + extra : SYSTEM_PROMPT;
}

// ===== الناس: مين بيتكلم في الشات =====
// البوت بيسجّل كل واحد بيبعت رسالة (اسمه ويوزره) في سوبابيز، وبيبقى عارف مين بيكلمه.
// ولو الجدول مش موجود أو سوبابيز وقع، بيكمل عادي من غير ما يقع.
const PEOPLE_TABLE = "bot_people_l27o6lv7";
const PEOPLE_TIMEOUT_MS = 3000;
const PEOPLE_PROMPT_LIMIT = 20;
const peopleCache = new Map();

function personName(from) {
  if (!from) return "";
  const n = [from.first_name, from.last_name].filter(Boolean).join(" ").trim();
  if (n) return n;
  if (from.username) return "@" + from.username;
  return from.id === undefined ? "" : String(from.id);
}

function rememberPeople(chatId, rows) {
  if (peopleCache.size > 200) peopleCache.clear();
  peopleCache.set(String(chatId), rows);
}

function mergePerson(chatId, row) {
  const key = String(chatId);
  const list = (peopleCache.get(key) || []).slice();
  const i = list.findIndex((p) => String(p.user_id) === String(row.user_id));
  if (i >= 0) list[i] = Object.assign({}, list[i], row);
  else list.push(row);
  rememberPeople(key, list);
}

async function savePerson(chatId, from) {
  if (!from || from.id === undefined) return;
  const row = {
    chat_id: String(chatId),
    user_id: String(from.id),
    name: personName(from) || null,
    username: from.username ? "@" + from.username : null,
    last_seen: new Date().toISOString(),
  };
  mergePerson(chatId, row);
  const t = timeoutSignal(PEOPLE_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${PEOPLE_TABLE}?on_conflict=chat_id,user_id`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify([row]),
      signal: t.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.error("حفظ الشخص فشل:", res.status, txt.slice(0, 160));
    }
  } catch (e) {
    console.error("Supabase مش راد على حفظ الشخص:", (e && (e.name || e.message)) || e);
  } finally {
    t.done();
  }
}

async function getPeople(chatId) {
  const key = String(chatId);
  if (peopleCache.has(key)) return peopleCache.get(key);
  const t = timeoutSignal(PEOPLE_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${PEOPLE_TABLE}?chat_id=eq.${encodeURIComponent(key)}&select=user_id,name,username,note,last_seen&order=last_seen.desc&limit=${PEOPLE_PROMPT_LIMIT}`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: "application/json",
        },
        signal: t.signal,
      }
    );
    if (!res.ok) return [];
    const rows = await res.json().catch(() => []);
    const list = Array.isArray(rows) ? rows : [];
    rememberPeople(key, list);
    return list;
  } catch (e) {
    console.error("قراءة الناس فشلت، بكمل من غير أسماء:", (e && (e.name || e.message)) || e);
    return [];
  } finally {
    t.done();
  }
}

function peopleNote(people, speaker) {
  const list = Array.isArray(people) ? people.slice(0, PEOPLE_PROMPT_LIMIT) : [];
  const parts = [];
  if (list.length) {
    const lines = list.map((p) => {
      const bits = [p.name || "بدون اسم"];
      if (p.username) bits.push(p.username);
      if (p.note) bits.push("ملاحظة: " + p.note);
      return "- " + bits.join(" | ");
    });
    parts.push("الناس اللي بتتكلم في الشات ده وانت عارفهم:\n" + lines.join("\n"));
  }
  if (speaker) parts.push("اللي بيكلمك دلوقتي هو: " + speaker + ". ناديه باسمه، ومتسألوش هو مين.");
  return parts.join("\n");
}

// ===== مكان الحالة: Supabase =====
// المفتاح ده public وأصلا موجود في supabase.js بتاع الموقع، عشان كده اسم الجدول عشوائي
// والبوت بيبعت مع كل طلب سر مش موجود غير في الملف ده (اللي على السيرفر، مش في المتصفح).
const SUPABASE_URL = "https://tvehmaaosdptlvgrbwpm.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_kd-G1PnEB0vDog11oKPN0g_MLCXJOqr";
const STATE_TABLE = "bot_state_l27o6lv7";
const STATE_SECRET = "14051156d130e0a9f6e78096d9fde16a";
const STATE_TIMEOUT_MS = 4000;
// آخر حالة عرفناها لكل شات، عشان لو Supabase وقع البوت مايرجعش يتكلم في شات كان ساكت
const mutedCache = new Map();

// اسم البوت بيتجاب من getMe مرة واحدة على كل نسخة من الدالة، ويتمسك في الميموري.
// ولو حبيت تثبته من غير أي طلب، حط TELEGRAM_BOT_USERNAME في Environment Variables.
let botUsernameCache = (process.env.TELEGRAM_BOT_USERNAME || "").replace(/^@/, "").trim();

// تحديثات شفناها خلاص، عشان لو تليجرام بعت نفس التحديث تاني ما نردش مرتين
const seenUpdateIds = new Set();
// شاتات قولنا فيها مرة واحدة إن رقم الادمن مش متظبط، عشان ما نكررش نفس الرسالة
const adminNoticeSent = new Set();

// ===== ذاكرة قصيرة لكل شات =====
// آخر 6 رسائل (3 أسئلة و3 ردود) لكل شات، عشان السؤال المكمّل يفضل مفهوم في الجروبات.
// محدودة العدد والطول، وعايشة في ميموري النسخة الواحدة بس (cold start بينساها)،
// ومش بتلمس جدول الحالة في Supabase ولا بتزوّد أي عمود فيه.
const MEMORY_TURNS_PER_CHAT = 6;
const MEMORY_MAX_CHATS = 200;
const MEMORY_ITEM_CHARS = 500;
const chatMemory = new Map();

function getHistory(chatId) {
  const list = chatMemory.get(String(chatId));
  return Array.isArray(list) ? list.slice() : [];
}

function rememberTurn(chatId, userText, botText) {
  const key = String(chatId);
  const list = chatMemory.get(key) || [];
  const add = (role, text) => {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    if (!t) return;
    list.push({ role, text: t.slice(0, MEMORY_ITEM_CHARS) });
  };
  add("user", userText);
  add("model", botText);
  while (list.length > MEMORY_TURNS_PER_CHAT) list.shift();
  // بنعيد ترتيب المفتاح، عشان الأقدم هو اللي يخرج الأول لما الذاكرة تتملي
  chatMemory.delete(key);
  chatMemory.set(key, list);
  while (chatMemory.size > MEMORY_MAX_CHATS) {
    chatMemory.delete(chatMemory.keys().next().value);
  }
}

// رسالة الترحيب لما حد ينضم للجروب. عدّلها زي ما تحب.
const WELCOME_JOIN = "أهلاً بيك 👋 أنا فهمها، اسأل أي سؤال دراسي وأنا أشرحهولك.";

const MSG = {
  welcome: "أهلاً، أنا فهمها. ابعت سؤالك أو صورة المسألة وأنا أشرحها.",
  empty: "ابعت سؤالك في رسالة، أو صورة المسألة وأنا أشرحها.",
  imageTooBig: "الصورة كبيرة أوي على تليجرام، ابعت صورة أصغر أو اكتب السؤال نص.",
  imageBad: "الصورة مش مقروءة عندي، جرّب صورة أوضح.",
  overload: "الموديل عليه ضغط دلوقتي، ابعت تاني بعد لحظة.",
  timeout: "السؤال واخد وقت أطول من المسموح، فمقدرتش أكمله. ابعت تاني أو قصّره شوية.",
  config: "البوت مش مضبوط على السيرفر، كلّم المهندس محمود.",
  generic: "حصلت مشكلة عندي وأنا بجهز الرد. ابعت السؤال تاني بعد لحظة.",
  adminMissing: "الأمر ده لصاحبه بس، ومحتاج رقمك متظبط في MY_TELEGRAM_ID. اكتب /id وحيب رقمك وحطه في الملف مكان الـ 0 اللي فوق.",
  mutedOk: "خلاص، ساكت. قول اتكلم لما تحتاجني.",
  unmutedOk: "رجعنا.",
  stateFailed: "مقدرتش أحفظ الحالة دلوقتي، جرّب تاني بعد لحظة.",
};

// ===== أدوات صغيرة =====

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function withDeadline(promise, ms, fallback) {
  let timer;
  const guard = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), Math.max(1, ms));
  });
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer));
}

function timeoutSignal(ms) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), Math.max(1, ms));
  return { signal: controller.signal, done: () => clearTimeout(id) };
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function respond(res, status, body) {
  try {
    if (res && typeof res.status === "function") {
      res.status(status);
      if (typeof res.json === "function") res.json(body);
      else if (typeof res.end === "function") res.end(JSON.stringify(body));
      return;
    }
    if (res) {
      res.statusCode = status;
      if (typeof res.setHeader === "function") res.setHeader("Content-Type", "application/json");
      if (typeof res.end === "function") res.end(JSON.stringify(body));
    }
  } catch (e) {
    console.error("respond failed:", e && e.message);
  }
}

// ===== الصورة =====

// الصورة بتيجي من تليجرام base64، وممكن تيجي بادئة data: أو فيها سطور جديدة
function normalizeImage(image) {
  let mime = String((image && image.mimeType) || "").toLowerCase().trim();
  let data = String((image && image.data) || "").trim();
  if (data.startsWith("data:")) data = data.slice(data.indexOf(",") + 1);
  data = data.replace(/[\s\r\n]+/g, "");
  if (!OK_MIME.has(mime)) mime = "image/jpeg";
  return { mimeType: mime, data };
}

// بعض ردود Gemini بترجع أجزاء فاضية الأول، فبندوّر على أول جزء فيه نص فعلي
function firstTextPart(parts) {
  if (!Array.isArray(parts)) return "";
  for (const part of parts) {
    if (part && typeof part.text === "string" && part.text.trim()) return part.text;
  }
  return "";
}

function buildContents(history, imagePart, cleanQuestion) {
  const contents = [];
  if (Array.isArray(history)) {
    for (const item of history.slice(-MEMORY_TURNS_PER_CHAT)) {
      if (item && item.role && item.text) {
        contents.push({
          role: item.role === "user" ? "user" : "model",
          parts: [{ text: String(item.text).slice(0, MEMORY_ITEM_CHARS) }],
        });
      }
    }
  }

  const userParts = [];
  if (imagePart) userParts.push(imagePart);
  // جملة "اقرأ الصورة" بتتضاف بس لما يكون فيه صورة فعلاً
  const userText = imagePart
    ? cleanQuestion && cleanQuestion.length > 12
      ? cleanQuestion
      : (cleanQuestion ? cleanQuestion + " — " : "") + "اقرأ الصورة وقول اللي فيها بالتفصيل، وبعدين اشرح أو حل المسألة اللي فيها."
    : cleanQuestion;
  userParts.push({ text: userText });
  contents.push({ role: "user", parts: userParts });
  return contents;
}

// ===== القلب: Gemini الأول، و Groq احتياطي =====
// النتيجة: { ok: true, answer, sources } أو { ok: false, kind, status, error }
// kind: empty | image | config | overload | timeout | error
async function askBrain(options) {
  const { question = "", image = null, history = [], budgetMs = DEFAULT_BUDGET_MS, isDev = false, people = [], speaker = "" } = options || {};
  const systemPrompt = promptFor(isDev, people, speaker);

  const cleanQuestion = question ? String(question).trim() : "";
  const hasImage = Boolean(image && image.data && image.mimeType);

  if (!cleanQuestion && !hasImage) {
    return { ok: false, kind: "empty", status: 400, error: "يرجى كتابة سؤال أو اختيار صورة أولاً." };
  }

  let imagePart = null;
  if (hasImage) {
    const norm = normalizeImage(image);
    if (!norm.data) {
      return { ok: false, kind: "image", status: 400, error: "الصورة مش مقروءة، جرّب صورة تانية." };
    }
    if (norm.data.length > MAX_IMAGE_B64) {
      return { ok: false, kind: "image", status: 413, error: "الصورة كبيرة أوي، جرّب صورة أصغر." };
    }
    imagePart = { inlineData: { mimeType: norm.mimeType, data: norm.data } };
  }

  const apiKeys = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2].filter(Boolean);
  if (apiKeys.length === 0) {
    return {
      ok: false,
      kind: "config",
      status: 500,
      error: "مفتاح GEMINI_API_KEY غير مضبوط في Environment Variables على Vercel.",
    };
  }

  const contents = buildContents(history, imagePart, cleanQuestion);

  try {
    const startedAt = Date.now();
    const remaining = () => budgetMs - (Date.now() - startedAt);
    let lastStatus = 503;
    let lastError = "حدث خطأ أثناء الاتصال بـ Gemini API.";

    const OVERLOAD_RE = /high demand|overloaded|try again|unavailable/i;

    // القوي الأول، وبعده السريع، وبعده الاحتياطي — من غير تكرار
    const geminiModels = [...new Set([STRONG_MODEL, PRIMARY_MODEL, FALLBACK_MODEL].filter(Boolean))];

    // الترتيب: الموديل الأول على المفتاح الأول، ثم المفتاح التاني، ثم الموديل الاحتياطي
    const combos = [];
    for (const m of geminiModels) for (const k of apiKeys) combos.push({ m, k });

    for (const combo of combos) {
      if (remaining() < 3000) break;
      const apiKey = combo.k.trim();
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${combo.m}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const textCap = combo.m === STRONG_MODEL ? GEMINI_STRONG_TIMEOUT_MS : GEMINI_TIMEOUT_MS;
      const timeoutMs = hasImage
        ? Math.max(4000, Math.min(GEMINI_IMAGE_TIMEOUT_MS, remaining() - 7000))
        : Math.max(2000, Math.min(textCap, remaining() - 8000));

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      const payload = {
        system_instruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { maxOutputTokens: hasImage ? 2000 : 2600, temperature: 0.3 },
        contents,
      };

      // لو حطيت GEMINI_THINKING_LEVEL في env (MINIMAL أو LOW أو MEDIUM أو HIGH أو XHIGH)،
      // بيتطبق على الموديل القوي بس. سايبه متقفل افتراضيًا لأن القوي افتراضيًا على HIGH،
      // والموديلات الأقدم بترفض الاسم ده.
      const thinkingLevel = String(process.env.GEMINI_THINKING_LEVEL || "").trim().toUpperCase();
      if (combo.m === STRONG_MODEL && THINKING_LEVELS.has(thinkingLevel)) {
        payload.generationConfig.thinkingConfig = { thinkingLevel };
      }

      // البحث على جوجل للنص بس. Gemini بيرفضه مع الصورة برسالة:
      // "Search Grounding is supported only for text-only requests"
      if (!hasImage) payload.tools = [{ google_search: {} }];

      let response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify(payload),
        });
      } catch (e) {
        lastStatus = 504;
        lastError = "انتهى وقت الطلب قبل ما الموديل يرد.";
        console.error("Gemini timeout/network:", combo.m, (e && e.name) || (e && e.message));
        continue;
      } finally {
        clearTimeout(timeoutId);
      }

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        let answer =
          firstTextPart(data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) ||
          "لم أتمكن من استخراج إجابة الآن.";
        const meta = data && data.candidates && data.candidates[0] && data.candidates[0].groundingMetadata;
        const links = ((meta && meta.groundingChunks) || [])
          .map((c) => ({ title: (c && c.web && c.web.title) || "", uri: (c && c.web && c.web.uri) || "" }))
          .filter((x) => x.uri)
          .slice(0, 3);
        if (links.length) {
          answer = `${answer.trim()}\n\nالمصادر:\n${links.map((x) => "- " + (x.title ? x.title + ": " : "") + x.uri).join("\n")}`;
        } else if (LIVE_FACT_RE.test(cleanQuestion)) {
          answer = `${answer.trim()}\n\n⚠️ الإجابة دي من غير مصدر موثوق، لأني ملقيتش نتيجة بحث. اتأكد من مصدر رسمي قبل ما تعتمد عليها.`;
        }
        return { ok: true, answer, sources: links };
      }

      lastStatus = response.status;
      lastError = (data && data.error && data.error.message) || "حدث خطأ أثناء الاتصال بـ Gemini API.";
      console.error("Gemini error:", combo.m, hasImage ? "(image)" : "(text)", response.status, lastError);
    }

    // ===== الاحتياطي: Groq =====
    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    if (groqKey) {
      const groqMessages = [{ role: "system", content: systemPrompt }];
      for (const c of contents.slice(0, -1)) {
        groqMessages.push({
          role: c.role === "user" ? "user" : "assistant",
          content: (c.parts && c.parts[0] && c.parts[0].text) || "",
        });
      }
      const userText = cleanQuestion || "اشرح ما في الصورة أو حل المسألة بخطوات سريعة ومختصرة.";
      let userContent = userText;
      if (hasImage) {
        userContent = [
          { type: "text", text: userText },
          {
            type: "image_url",
            image_url: { url: `data:${imagePart.inlineData.mimeType};base64,${imagePart.inlineData.data}` },
          },
        ];
      }
      groqMessages.push({ role: "user", content: userContent });

      const groqModels = hasImage
        ? [...new Set([GROQ_VISION_MODEL, GROQ_VISION_MODEL_2].filter(Boolean))]
        : [GROQ_TEXT_MODEL];

      for (const model of groqModels) {
        if (remaining() < 2500) break;
        try {
          const gController = new AbortController();
          const gTimeout = setTimeout(
            () => gController.abort(),
            Math.max(3000, Math.min(GROQ_TIMEOUT_MS, remaining() - 500))
          );
          let gRes;
          try {
            gRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${groqKey}` },
              signal: gController.signal,
              body: JSON.stringify({ model, messages: groqMessages, max_tokens: 1500, temperature: 0.3 }),
            });
          } finally {
            clearTimeout(gTimeout);
          }
          const gData = await gRes.json().catch(() => ({}));
          if (gRes.ok) {
            const answer = (gData && gData.choices && gData.choices[0] && gData.choices[0].message && gData.choices[0].message.content) || "";
            if (answer) return { ok: true, answer, sources: [] };
          } else {
            lastStatus = gRes.status;
            lastError = (gData && gData.error && gData.error.message) || lastError;
            console.error("Groq error:", model, gRes.status, lastError);
          }
        } catch (gErr) {
          console.error("Groq fallback failed:", model, (gErr && gErr.message) || gErr);
        }
      }
    }

    // ===== الخطأ الحقيقي، مش "ضغط" على طول =====
    const isOverload = lastStatus === 503 || lastStatus === 429 || OVERLOAD_RE.test(lastError);
    if (isOverload) {
      return {
        ok: false,
        kind: "overload",
        status: 503,
        error: "الموديل عليه ضغط حاليًا، اضغط إرسال مرة ثانية بعد لحظات.",
      };
    }

    const hint = hasImage ? "مشكلة في قراءة الصورة: " : "";
    return {
      ok: false,
      kind: hasImage ? "image" : "error",
      status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502,
      error: hint + lastError,
    };
  } catch (err) {
    console.error("Brain error:", err);
    if (err && err.name === "AbortError") {
      return {
        ok: false,
        kind: "timeout",
        status: 504,
        error: "الرد أخذ وقتًا أطول من المتوقع، جرّب إرسال السؤال مرة أخرى.",
      };
    }
    return { ok: false, kind: "error", status: 500, error: (err && err.message) || "حدث خطأ داخلي في الخادم." };
  }
}

// ===== تليجرام =====

async function tgCall(token, method, payload, timeoutMs) {
  const t = timeoutSignal(timeoutMs);
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: t.signal,
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const desc = data && data.description ? data.description : `HTTP ${res.status}`;
      console.error(`Telegram ${method} failed:`, res.status, desc);
      return { ok: false, description: desc, status: res.status };
    }
    return { ok: true, result: data.result };
  } catch (e) {
    console.error(`Telegram ${method} error:`, (e && (e.name || e.message)) || e);
    return { ok: false, description: (e && e.message) || "network", status: 0 };
  } finally {
    t.done();
  }
}

// بنجيب اسم البوت من getMe لو مش متظبط في env، ونرجع للاسم المعروف لو الطلب فشل
async function getBotUsername(token) {
  if (botUsernameCache) return botUsernameCache;
  const r = await tgCall(token, "getMe", {}, 4000);
  const username = r.ok && r.result && r.result.username ? String(r.result.username) : "";
  botUsernameCache = username || FALLBACK_BOT_USERNAME;
  return botUsernameCache;
}

// تليجرام بيبعت مقاسات الصورة من الأصغر للأكبر، بس بنحسبها بنفسنا عشان نبقى مطمنين
function pickLargestPhoto(photos) {
  if (!Array.isArray(photos) || photos.length === 0) return null;
  let best = photos[0];
  for (const p of photos) {
    if (!p) continue;
    const a = (p.width || 0) * (p.height || 0) || p.file_size || 0;
    const b = (best.width || 0) * (best.height || 0) || best.file_size || 0;
    if (a >= b) best = p;
  }
  return best || null;
}

function guessMimeFromPath(p) {
  const s = String(p || "").toLowerCase();
  if (s.endsWith(".png")) return "image/png";
  if (s.endsWith(".webp")) return "image/webp";
  if (s.endsWith(".heic")) return "image/heic";
  if (s.endsWith(".heif")) return "image/heif";
  return "image/jpeg";
}

// تنزيل الصورة من تليجرام وتحويلها base64. بيرجع { image } أو { tooBig: true } أو { failed: true }
async function downloadPhoto(token, photo) {
  if (photo.file_size && photo.file_size > MAX_IMAGE_BYTES) return { tooBig: true };

  const info = await tgCall(token, "getFile", { file_id: photo.file_id }, FILE_TIMEOUT_MS);
  const filePath = info.ok && info.result && info.result.file_path;
  if (!filePath) {
    console.error("getFile بلا file_path:", info.description || "unknown");
    return { failed: true };
  }

  const t = timeoutSignal(FILE_TIMEOUT_MS);
  try {
    const res = await fetch(`${TELEGRAM_API}/file/bot${token}/${filePath}`, { signal: t.signal });
    if (!res.ok) {
      console.error("تنزيل الصورة فشل:", res.status);
      return { failed: true };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) return { tooBig: true };
    const data = buf.toString("base64");
    if (data.length > MAX_IMAGE_B64) return { tooBig: true };
    return { image: { mimeType: guessMimeFromPath(filePath), data } };
  } catch (e) {
    console.error("تنزيل الصورة اتقطع:", (e && (e.name || e.message)) || e);
    return { failed: true };
  } finally {
    t.done();
  }
}

// في الجروب الرسالة بتيجي "@Dahheh_bot يا" أو "/start@Dahheh_bot"،
// ولو بعتناها للموديل كده هيشوف اسم البوت ويتهته. فبنشيلهم قبل أي حاجة.
function cleanText(raw, botUsername) {
  let t = String(raw || "");

  // أمر في أول الرسالة، بالشكل /start أو /start@Dahheh_bot
  t = t.replace(/^\s*\/[A-Za-z0-9_]{1,64}(@[A-Za-z0-9_]{1,64})?(\s+|$)/, " ");

  // منشن البوت في أي مكان في الرسالة
  if (botUsername) {
    t = t.replace(new RegExp("@" + escapeRe(botUsername) + "(?![A-Za-z0-9_])", "gi"), " ");
  }

  // أي منشن تاني في أول الرسالة
  t = t.replace(/^\s*(@[A-Za-z0-9_]{1,64}[\s,،:]*)+/, " ");

  return t.replace(/\s+/g, " ").trim();
}

// ===== حالة الشات: مكتوم ولا لأ =====
// Vercel بينسى، فالحالة في Supabase. ولو Supabase وقع، بنرجع لآخر حالة عرفناها
// في الكاش، ولو مفيش كاش بنعتبره مش مكتوم ونسجل في اللوج.

function rememberMuted(chatId, muted) {
  if (mutedCache.size > 500) mutedCache.clear();
  mutedCache.set(String(chatId), Boolean(muted));
}

async function getMuted(chatId) {
  const key = String(chatId);
  const t = timeoutSignal(STATE_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${STATE_TABLE}?chat_id=eq.${encodeURIComponent(key)}&secret=eq.${encodeURIComponent(STATE_SECRET)}&select=muted&limit=1`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: "application/json",
        },
        signal: t.signal,
      }
    );
    if (!res.ok) {
      console.error("قراءة حالة الشات فشلت:", res.status, "— بستخدم آخر حالة معروفة");
      return mutedCache.has(key) ? mutedCache.get(key) : false;
    }
    const rows = await res.json().catch(() => []);
    const row = Array.isArray(rows) && rows.length ? rows[0] : null;
    const muted = Boolean(row && row.muted === true);
    rememberMuted(key, muted);
    return muted;
  } catch (e) {
    console.error("Supabase مش راد على قراءة الحالة، بستخدم آخر حالة معروفة:", (e && (e.name || e.message)) || e);
    return mutedCache.has(key) ? mutedCache.get(key) : false;
  } finally {
    t.done();
  }
}

async function setMuted(chatId, muted) {
  const t = timeoutSignal(STATE_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${STATE_TABLE}`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify([
        { chat_id: chatId, secret: STATE_SECRET, muted: Boolean(muted), updated_at: new Date().toISOString() },
      ]),
      signal: t.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.error("حفظ الحالة فشل:", res.status, txt.slice(0, 200));
      return false;
    }
    rememberMuted(chatId, muted);
    return true;
  } catch (e) {
    console.error("Supabase مش راد على حفظ الحالة:", (e && (e.name || e.message)) || e);
    return false;
  } finally {
    t.done();
  }
}

// ===== أوامر الكتم =====
// بنشيل التشكيل والتطويل، ونوحّد الألف والياء والتاء المربوطة، ونضغط الحروف المكررة،
// عشان "اسكككت" و"إتكلم" و"اسكتوا" كلهم يوصلوا لنفس الحاجة.
function normalizeArabic(s) {
  return String(s || "")
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/(.)\1+/g, "$1")
    .trim();
}

// "يا فهمها اسكت" بيبقى "اسكت" قبل الفحص
function stripVocative(t) {
  return t.replace(/^\u064A\u0627\s+[^\s\u060C,]+[\s\u060C,:\u061B.!\u061F?]*/, "").trim();
}

// الأمر بيبتدي بالكلمة وبعده أي كلام: "اسكت يا فهمها" و"اسكت من فضلك"
const MUTE_RE = /^(?:\u0627\u0633\u0643\u062A|\u0627\u062E\u0631\u0633)(?:\u0648\u0627|\u064A)?(?=$|[\s.!\u061F?\u060C,:\u061B])/;
const UNMUTE_RE = /^(?:\u0627\u062A\u0643\u0644\u0645|\u062A\u0643\u0644\u0645)(?:\u0648\u0627|\u064A)?(?=$|[\s.!\u061F?\u060C,:\u061B])/;

// أمر /id في أول الرسالة، بالشكل /id أو /id@Dahheh_bot
function isIdCommand(rawText) {
  return /^\s*\/id(@[A-Za-z0-9_]{1,64})?(\s|$)/i.test(String(rawText || ""));
}

// ===== تقسيم الرد الطويل =====

function isHighSurrogate(code) {
  return code >= 0xd800 && code <= 0xdbff;
}

function splitMessage(text, limit) {
  const max = limit || MAX_MESSAGE_CHARS;
  let rest = String(text || "").trim();
  if (!rest) return [];
  const parts = [];

  while (rest.length > max) {
    // بنقطع عند آخر سطر جديد، وبعد كده عند آخر مسافة، وبعد كده عند الحد بالظبط
    let cut = rest.lastIndexOf("\n", max);
    if (cut < Math.floor(max * 0.6)) cut = rest.lastIndexOf(" ", max);
    if (cut <= 0) cut = max;
    // لو القطع وقع في نص إيموجي بنرجع خطوة
    if (cut > 0 && isHighSurrogate(rest.charCodeAt(cut - 1))) cut -= 1;
    if (cut <= 0) cut = max;

    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }

  if (rest) parts.push(rest);
  return parts;
}

// ===== الإرسال =====

async function sendText(token, chatId, text, replyToMessageId) {
  const payload = {
    chat_id: chatId,
    text,
    // من غير parse_mode عن قصد: البرومبت بيمنع علامات التنسيق، وأي علامة غلط
    // مع parse_mode بتخلي تليجرام يرفض الرسالة كلها بخطأ 400
    link_preview_options: { is_disabled: false },
  };
  if (replyToMessageId) {
    payload.reply_parameters = { message_id: replyToMessageId, allow_sending_without_reply: true };
  }
  return tgCall(token, "sendMessage", payload, SEND_TIMEOUT_MS);
}

async function sendAnswer(token, chatId, text, replyToMessageId) {
  const parts = splitMessage(text);
  if (parts.length === 0) return { ok: true, sent: 0 };

  let sent = 0;
  for (let i = 0; i < parts.length; i++) {
    // بنرد على رسالة المستخدم في أول جزء بس، عشان الجروب ما يتلخبطش
    const r = await sendText(token, chatId, parts[i], i === 0 ? replyToMessageId : null);
    if (!r.ok) return { ok: false, sent, description: r.description };
    sent += 1;
  }
  return { ok: true, sent };
}

function arabicFor(result) {
  const kind = result && result.kind;
  if (kind === "empty") return MSG.empty;
  if (kind === "image") return MSG.imageBad;
  if (kind === "overload") return MSG.overload;
  if (kind === "timeout") return MSG.timeout;
  if (kind === "config") return MSG.config;
  return MSG.generic;
}

// ===== الهاندلر =====

module.exports = async function handler(req, res) {
  const startedAt = Date.now();

  // فحص سريع من المتصفح أو من Vercel، مش تحديث تليجرام
  if (req.method && req.method !== "POST") {
    return respond(res, 200, { ok: true, bot: "fahmha" });
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) {
    console.error("TELEGRAM_BOT_TOKEN مش موجود في Environment Variables");
    return respond(res, 500, { ok: false, error: "missing token" });
  }

  // لو حطيت TELEGRAM_WEBHOOK_SECRET وقت setWebhook، أي طلب من غيره بيترفض
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (secret) {
    const got = req.headers && req.headers["x-telegram-bot-api-secret-token"];
    if (got !== secret) {
      console.error("webhook secret mismatch — طلب مش من تليجرام، اتجاهل");
      return respond(res, 200, { ok: true });
    }
  }

  let update = req.body;
  if (typeof update === "string") {
    try {
      update = JSON.parse(update);
    } catch (e) {
      update = null;
    }
  }
  if (update === undefined || update === null) {
    // لو Vercel مجهزش البودي، بنقراه بنفسنا
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8");
      update = raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.error("قراءة البودي فشلت:", e && e.message);
      update = null;
    }
  }
  if (!update || typeof update !== "object") {
    return respond(res, 200, { ok: true });
  }

  // بنتجاهل التعديلات وضغطات الأزرار: الرد عليها بيعمل ردود مكررة
  const message = update.message;
  if (!message || typeof message !== "object") {
    return respond(res, 200, { ok: true });
  }

  if (update.update_id !== undefined) {
    const key = String(update.update_id);
    if (seenUpdateIds.has(key)) {
      console.log("تحديث مكرر، اتجاهل:", key);
      return respond(res, 200, { ok: true });
    }
    seenUpdateIds.add(key);
    if (seenUpdateIds.size > 200) {
      const first = seenUpdateIds.values().next().value;
      seenUpdateIds.delete(first);
    }
  }

  const chat = message.chat || {};
  const chatId = chat.id;
  const chatType = chat.type || "private";
  const messageId = message.message_id;
  const from = message.from || {};

  if (!chatId) return respond(res, 200, { ok: true });

  // القنوات مش بتتكلم مع البوت
  if (chatType === "channel") return respond(res, 200, { ok: true });

  // أي رسالة من بوت تاني بتتجاهل، وإلا الاتنين يردوا على بعض في حلقة مقفولة
  if (from.is_bot) return respond(res, 200, { ok: true });
  // /group: إرسال نص من الخاص إلى جروب ثابت
  let groupCommandText = "";
  if (typeof message.text === "string") groupCommandText = message.text;
  else if (typeof message.caption === "string") groupCommandText = message.caption;

  const groupCommandMatch = /^\s*\/group(?:@[A-Za-z0-9_]{1,64})?(?=\s|$)/i.exec(groupCommandText);
  if (groupCommandMatch) {
    if (chatType === "private") {
      const groupText = groupCommandText.slice(groupCommandMatch[0].length).trim();
      if (groupText.length === 0) {
        await sendText(token, chatId, "اكتب: /group الرسالة", messageId);
        return respond(res, 200, { ok: true });
      }
      const rawGroupId = process.env.GROUP_CHAT_ID === undefined ? "" : process.env.GROUP_CHAT_ID;
      const groupChatIdText = String(rawGroupId).trim();
      const groupChatId = Number(groupChatIdText);
      if (/^-?[0-9]+$/.test(groupChatIdText) === false) {
        await sendText(token, chatId, "GROUP_CHAT_ID مش موجود أو مش رقم. القيمة اللي واصلة: [" + groupChatIdText + "]", messageId);
        return respond(res, 200, { ok: true });
      }
      const sent = await sendText(token, groupChatId, groupText);
      if (sent.ok === false) {
        const rawDesc = sent.description === undefined ? "خطأ غير معروف" : sent.description;
        await sendText(token, chatId, "فشل الإرسال: " + String(rawDesc), messageId);
      } else {
        await sendText(token, chatId, "اتبعت.", messageId);
      }
      return respond(res, 200, { ok: true });
    }
    return respond(res, 200, { ok: true });
  }
  // ===== حد انضم للجروب =====
  // بنسلّم على الناس بس، في الجروبات بس، ومش بنسلّم على نفسنا ولا على البوتات
  const joiners = Array.isArray(message.new_chat_members) ? message.new_chat_members : null;
  if (joiners && (chatType === "group" || chatType === "supergroup")) {
    const humans = joiners.filter((m) => m && !m.is_bot);
    if (humans.length > 0) {
      const mutedNow = await getMuted(chatId);
      if (mutedNow) {
        console.log("شات مكتوم، مش بسلّم:", chatId);
        return respond(res, 200, { ok: true });
      }
      const r = await sendText(token, chatId, WELCOME_JOIN, messageId);
      if (!r.ok) console.error("إرسال ترحيب الانضمام فشل:", r.description);
      return respond(res, 200, { ok: true });
    }
  }

  // النص ممكن ييجي في text، ولو معاها صورة بييجي في caption
  const rawText =
    (typeof message.text === "string" && message.text) ||
    (typeof message.caption === "string" && message.caption) ||
    "";
  const photo = pickLargestPhoto(message.photo);

  // لا كلام ولا صورة (ستيكر، انضمام للجروب، صوت) — مفيش حاجة نرد عليها
  if (!rawText.trim() && !photo) return respond(res, 200, { ok: true });

  const botUsername = await getBotUsername(token);
  const question = cleanText(rawText, botUsername);
  const isAdmin = BOT_ADMIN_ID > 0 && Number(from.id) === BOT_ADMIN_ID;
  // بنسجّل اللي بيكلمنا في الخلفية (مش بنستناه عشان الرد مايتأخرش)
  const savingPerson = savePerson(chatId, from);

  // /id: بيرد في أي وقت وفي أي شات، حتى لو الشات مكتوم
  if (isIdCommand(rawText)) {
    const r = await sendText(token, chatId, "ايديك: " + from.id + " | الجروب: " + chatId, messageId);
    if (!r.ok) console.error("إرسال الايدي فشل:", r.description);
    return respond(res, 200, { ok: true });
  }

  const cmdText = stripVocative(normalizeArabic(question));
  const wantsMute = MUTE_RE.test(cmdText);
  const wantsUnmute = UNMUTE_RE.test(cmdText);

  // الحالة بتتقرا قبل أوامر الكتم، عشان الشات المكتوم ما يردش غير على "اتكلم" و /id
  const muted = await getMuted(chatId);

  if (wantsMute || wantsUnmute) {
    // رقمك مش متظبط: بنقول مرة واحدة في الشات ده، ومش بننفذ الأمر من أي حد
    if (BOT_ADMIN_ID <= 0) {
      const key = String(chatId);
      if (!adminNoticeSent.has(key)) {
        adminNoticeSent.add(key);
        if (adminNoticeSent.size > 200) adminNoticeSent.delete(adminNoticeSent.values().next().value);
        const r = await sendText(token, chatId, MSG.adminMissing, messageId);
        if (!r.ok) console.error("إرسال تنبيه الادمن فشل:", r.description);
      }
      console.log("أمر كتم ورقم الادمن مش متظبط، اتجاهل:", chatId);
      return respond(res, 200, { ok: true });
    }

    // حد تاني بيقول اسكت أو اتكلم: الأمر بيتجاهل خالص
    if (!isAdmin) {
      console.log("أمر كتم من غير الادمن، اتجاهل:", from.id);
      return respond(res, 200, { ok: true });
    }

    const saved = await setMuted(chatId, wantsMute);
    if (!saved) {
      const r = await sendText(token, chatId, MSG.stateFailed, messageId);
      if (!r.ok) console.error("إرسال فشل الحفظ فشل:", r.description);
      return respond(res, 200, { ok: true });
    }

    // في شات مكتوم بنرد على "اتكلم" بس
    if (!wantsMute) {
      const r = await sendText(token, chatId, MSG.unmutedOk, messageId);
      if (!r.ok) console.error("إرسال رجوع الكلام فشل:", r.description);
    } else if (!muted) {
      const r = await sendText(token, chatId, MSG.mutedOk, messageId);
      if (!r.ok) console.error("إرسال السكوت فشل:", r.description);
    }
    return respond(res, 200, { ok: true });
  }

  // الشات مكتوم: بنسكت على كل حاجة غير اللي فوق
  if (muted) {
    console.log("شات مكتوم، اتجاهل:", chatId);
    return respond(res, 200, { ok: true });
  }

  // /start أو /help: الكلام كله اتشال، فبنرد بترحيب بدل ما نسكت
  if (!question && !photo) {
    const r = await sendText(token, chatId, MSG.welcome, messageId);
    if (!r.ok) console.error("إرسال الترحيب فشل:", r.description);
    return respond(res, 200, { ok: true });
  }

  // ميزانية الشغل كله. البوت بيقدر يقللها من BOT_BUDGET_MS لو حابب
  const totalBudget = clampNumber(process.env.BOT_BUDGET_MS, 10000, MAX_BUDGET_MS, DEFAULT_BUDGET_MS);
  // بنسيب SEND_RESERVE_MS للإرسال، والباقي للموديل
  const brainBudget = Math.min(totalBudget, MAX_BUDGET_MS) - (Date.now() - startedAt) - SEND_RESERVE_MS;

  // لو الصورة خدت وقت طويل ومبقى مش فاضل وقت للموديل، بنقول للمستخدم بصراحة
  if (brainBudget < MIN_BRAIN_BUDGET_MS) {
    console.error("الميزانية خلصت قبل ما نكلم الموديل، الفاضي:", brainBudget);
    await sendText(token, chatId, MSG.timeout, messageId);
    return respond(res, 200, { ok: true, answered: false });
  }

  try {
    // typing: حاجة رخيصة، وبنستناها بمهلة قصيرة عشان ما تعطلش الشغل
    const typing = tgCall(token, "sendChatAction", { chat_id: chatId, action: "typing" }, TYPING_TIMEOUT_MS).catch(() => ({ ok: false }));
    await withDeadline(typing, TYPING_TIMEOUT_MS + 500, { ok: false });

    let image = null;
    if (photo) {
      const got = await downloadPhoto(token, photo);
      if (got.tooBig) {
        const r = await sendText(token, chatId, MSG.imageTooBig, messageId);
        if (!r.ok) console.error("إرسال تحذير الصورة فشل:", r.description);
        return respond(res, 200, { ok: true });
      }
      if (got.failed) {
        const r = await sendText(token, chatId, MSG.imageBad, messageId);
        if (!r.ok) console.error("إرسال تحذير الصورة فشل:", r.description);
        return respond(res, 200, { ok: true });
      }
      image = got.image || null;
    }

    // الناس: بنسجّل اللي بيكلمنا، وبنجيب اللي عارفينهم في الشات
    await savingPerson.catch(() => {});
    const people = await getPeople(chatId);
    const speakerName = personName(from);

    // القلب: بنستنى الموديل، ومهما حصل بنرجع نتيجة، مش بنرمي استثناء للسكوت
    const result = await withDeadline(
      askBrain({ question, image, history: getHistory(chatId), budgetMs: brainBudget, isDev: isAdmin, people, speaker: speakerName }).catch((e) => {
        console.error("askBrain رمى استثناء:", e && (e.message || e));
        return { ok: false, kind: "error", error: (e && e.message) || "brain threw" };
      }),
      brainBudget + 1500,
      { ok: false, kind: "timeout", error: "deadline" }
    );

    if (!result || !result.ok) {
      console.error("الرد فشل:", (result && result.kind) || "unknown", (result && result.error) || "");
      const r = await sendText(token, chatId, arabicFor(result), messageId);
      if (!r.ok) console.error("إرسال رسالة الخطأ فشل:", r.description);
      return respond(res, 200, { ok: true, answered: false });
    }

    // بنحفظ السؤال والرد في الذاكرة القصيرة بعد ما الرد ينجح بس
    const inGroup = chatType === "group" || chatType === "supergroup";
    const speaker = inGroup ? String(from.first_name || "").trim() : "";
    const askedText = question || "[صورة]";
    rememberTurn(chatId, speaker ? speaker + ": " + askedText : askedText, result.answer);

    const sent = await sendAnswer(token, chatId, result.answer, messageId);
    if (!sent.ok) console.error("إرسال الرد فشل بعد", sent.sent, "جزء:", sent.description);

    // الرد اتبعت خلاص، دلوقتي بس نرجّع 200 لتليجرام
    return respond(res, 200, { ok: true, answered: true, parts: sent.sent });
  } catch (err) {
    // أي حاجة وقعت: لازم المستخدم يشوف رسالة عربية مفهومة، مش سكوت
    console.error("خطأ غير متوقع في هاندلر التليجرام:", (err && (err.stack || err.message)) || err);
    try {
      const r = await sendText(token, chatId, MSG.generic, messageId);
      if (!r.ok) console.error("حتى رسالة الخطأ مش اتبعتت:", r.description);
    } catch (e2) {
      console.error("فشل إرسال رسالة الخطأ:", e2 && e2.message);
    }
    return respond(res, 200, { ok: true, answered: false });
  }
};
