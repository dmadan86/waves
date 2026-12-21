/** The "Enjoying Waves?" ask shown after a second saved voice expense. en, ta, hi, ar. */

export interface ReviewPromptStrings {
  title: string;
  body: string;
  yes: string;
  notReally: string;
  notNow: string;
}

export const reviewPromptEn: ReviewPromptStrings = {
  title: 'Enjoying Waves?',
  body: 'Your voice expense is saved. How is Waves working for you?',
  yes: 'Yes, I like it',
  notReally: 'Not really',
  notNow: 'Not now',
};

export const reviewPromptTa: ReviewPromptStrings = {
  title: 'Waves பிடித்திருக்கிறதா?',
  body: 'உங்கள் குரல் செலவு சேமிக்கப்பட்டது. Waves உங்களுக்கு எப்படி உதவுகிறது?',
  yes: 'ஆம், பிடிக்கிறது',
  notReally: 'இல்லை',
  notNow: 'இப்போது வேண்டாம்',
};

export const reviewPromptHi: ReviewPromptStrings = {
  title: 'क्या आपको Waves पसंद है?',
  body: 'आपका वॉइस खर्च सेव हो गया। Waves आपके लिए कैसा काम कर रहा है?',
  yes: 'हाँ, पसंद है',
  notReally: 'ज़्यादा नहीं',
  notNow: 'अभी नहीं',
};

export const reviewPromptAr: ReviewPromptStrings = {
  title: 'هل يعجبك Waves؟',
  body: 'تم حفظ مصروفك الصوتي. كيف يعمل Waves معك؟',
  yes: 'نعم، يعجبني',
  notReally: 'ليس تمامًا',
  notNow: 'ليس الآن',
};
