/** Copy for "Offline voice", the language packs the phone can listen with: en, ta, hi, ar. */

export interface VoicePacksStrings {
  title: string;
  /** Under the Settings row while no pack is on the phone. */
  rowHint: string;
  body: string;
  /** Where the file comes from, and that the voice stays here. */
  footnote: string;
  /** {size}. */
  notHere: string;
  /** {percent}, already formatted. */
  downloading: string;
  /** {size}. */
  ready: string;
  download: string;
  /** The link on the mic page. {language}. */
  offer: string;
  mobileDataTitle: string;
  /** {size}. */
  mobileDataBody: string;
  /** {language}. */
  deleteTitle: string;
  deleteBody: string;
  failed: string;
  noSpace: string;
}

export const voicePacksEn: VoicePacksStrings = {
  title: 'Offline voice',
  rowHint: 'Speak in your language with no connection',
  body: 'Download your language once, and Waves can hear it on this phone, even with no connection.',
  footnote:
    'The language comes from GitHub. When you speak, your voice stays on this phone. With advanced voice on and a connection, the cloud is used instead.',
  notHere: 'Not on this phone · {size}',
  downloading: 'Downloading {percent}',
  ready: 'Ready · {size}',
  download: 'Download',
  offer: 'Speak {language} offline',
  mobileDataTitle: 'Download without Wi-Fi?',
  mobileDataBody: 'This is {size} and may use your mobile data.',
  deleteTitle: 'Delete {language}?',
  deleteBody:
    "The phone's own voice typing is used instead. You can download the language again at any time.",
  failed: "That didn't download. Check your connection and try again.",
  noSpace: 'There is not enough free space on this phone.',
};

export const voicePacksTa: VoicePacksStrings = {
  title: 'ஆஃப்லைன் குரல்',
  rowHint: 'இணைப்பு இல்லாமல் உங்கள் மொழியில் பேசுங்கள்',
  body: 'உங்கள் மொழியை ஒருமுறை பதிவிறக்குங்கள். இணைப்பு இல்லாதபோதும் Waves இந்த ஃபோனிலேயே அதைக் கேட்டுப் புரிந்துகொள்ளும்.',
  footnote:
    'மொழிக் கோப்பு GitHub இலிருந்து வருகிறது. நீங்கள் பேசும்போது உங்கள் குரல் இந்த ஃபோனிலேயே இருக்கும். மேம்பட்ட குரல் இயக்கத்தில் இருந்து இணைப்பும் இருந்தால், கிளவுட் பயன்படுத்தப்படும்.',
  notHere: 'இந்த ஃபோனில் இல்லை · {size}',
  downloading: 'பதிவிறக்குகிறது {percent}',
  ready: 'தயார் · {size}',
  download: 'பதிவிறக்கு',
  offer: 'இணைப்பு இல்லாமல் {language} பேசுங்கள்',
  mobileDataTitle: 'Wi-Fi இல்லாமல் பதிவிறக்கவா?',
  mobileDataBody: 'இதன் அளவு {size}. உங்கள் மொபைல் டேட்டா பயன்படலாம்.',
  deleteTitle: '{language} நீக்கவா?',
  deleteBody:
    'அதற்குப் பதிலாக ஃபோனின் சொந்தக் குரல் தட்டச்சு பயன்படுத்தப்படும். மொழியை எப்போது வேண்டுமானாலும் மீண்டும் பதிவிறக்கலாம்.',
  failed: 'பதிவிறக்க முடியவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயலுங்கள்.',
  noSpace: 'இந்த ஃபோனில் போதுமான இடம் இல்லை.',
};

export const voicePacksHi: VoicePacksStrings = {
  title: 'ऑफ़लाइन आवाज़',
  rowHint: 'बिना कनेक्शन के अपनी भाषा में बोलें',
  body: 'अपनी भाषा एक बार डाउनलोड करें। फिर कनेक्शन न होने पर भी Waves इसी फ़ोन पर उसे सुन सकेगा।',
  footnote:
    'भाषा की फ़ाइल GitHub से आती है। बोलते समय आपकी आवाज़ इसी फ़ोन पर रहती है। एडवांस्ड आवाज़ चालू हो और कनेक्शन हो, तो क्लाउड इस्तेमाल होता है।',
  notHere: 'इस फ़ोन पर नहीं है · {size}',
  downloading: 'डाउनलोड हो रहा है {percent}',
  ready: 'तैयार · {size}',
  download: 'डाउनलोड करें',
  offer: 'बिना कनेक्शन {language} में बोलें',
  mobileDataTitle: 'Wi-Fi के बिना डाउनलोड करें?',
  mobileDataBody: 'यह {size} है और आपका मोबाइल डेटा खर्च हो सकता है।',
  deleteTitle: '{language} हटाएँ?',
  deleteBody:
    'इसकी जगह फ़ोन की अपनी वॉइस टाइपिंग इस्तेमाल होगी। भाषा को कभी भी दोबारा डाउनलोड कर सकते हैं।',
  failed: 'डाउनलोड नहीं हो सका। कनेक्शन जाँचें और फिर कोशिश करें।',
  noSpace: 'इस फ़ोन पर पर्याप्त खाली जगह नहीं है।',
};

export const voicePacksAr: VoicePacksStrings = {
  title: 'الصوت دون اتصال',
  rowHint: 'تحدّث بلغتك دون اتصال',
  body: 'نزّل لغتك مرة واحدة، وسيتمكن Waves من فهمها على هذا الهاتف حتى دون اتصال.',
  footnote:
    'يأتي ملف اللغة من GitHub. عندما تتحدث يبقى صوتك على هذا الهاتف. إذا كان الصوت المتقدم مفعّلًا وكان هناك اتصال، تُستخدم السحابة بدلًا من ذلك.',
  notHere: 'غير موجودة على هذا الهاتف · {size}',
  downloading: 'جارٍ التنزيل {percent}',
  ready: 'جاهزة · {size}',
  download: 'تنزيل',
  offer: 'تحدّث {language} دون اتصال',
  mobileDataTitle: 'التنزيل دون Wi-Fi؟',
  mobileDataBody: 'الحجم {size} وقد يستهلك بيانات هاتفك.',
  deleteTitle: 'حذف {language}؟',
  deleteBody:
    'ستُستخدم الكتابة الصوتية الخاصة بالهاتف بدلًا منها. يمكنك تنزيل اللغة مرة أخرى في أي وقت.',
  failed: 'تعذّر التنزيل. تحقق من الاتصال وحاول مرة أخرى.',
  noSpace: 'لا توجد مساحة كافية على هذا الهاتف.',
};
