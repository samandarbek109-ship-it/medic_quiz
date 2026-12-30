// AVTOMATIK: supabase/data/rule_questions.json dan yaratildi
export type RuleQ = { lesson: number; q: string; options: string[]; correct: number };

export const RULE_Q: RuleQ[] = [
  { lesson: 1, q: '«Bu nima?» so‘rog‘i qanday bo‘ladi?', options: ['مَا هَذَا؟', 'مَنْ هَذَا؟', 'أَيْنَ هَذَا؟'], correct: 0 },
  { lesson: 1, q: 'Jonsiz narsa haqida so‘raganda qaysi so‘roq ishlatiladi?', options: ['مَنْ', 'مَا', 'أَيْنَ'], correct: 1 },
  { lesson: 2, q: '«Bu kim?» ni arabchada ayting.', options: ['مَنْ هَذَا؟', 'مَا هَذَا؟', 'هَذَا كِتَابٌ'], correct: 0 },
  { lesson: 2, q: '«Bu — shifokor» gapining to‘g‘ri shakli:', options: ['هَذَا طَبِيبٌ', 'هَذَا طَبِيبًا', 'هَذِهِ طَبِيبٌ'], correct: 0 },
  { lesson: 3, q: 'Uzoqdagi muzakkar narsaga ishora qiluvchi so‘z qaysi?', options: ['ذَلِكَ', 'هَذَا', 'هَذِهِ'], correct: 0 },
  { lesson: 3, q: 'هَذَا بَيْتٌ … ذَلِكَ مَسْجِدٌ — bo‘sh joyga nima qo‘yiladi?', options: ['وَ', 'أَوْ', 'ثُمَّ'], correct: 0 },
  { lesson: 4, q: '«Mening otam» ni arabchada ayting.', options: ['أَبِي', 'أَبٌ', 'أَبُوكَ'], correct: 0 },
  { lesson: 4, q: '«Uning (ayolning) kitobi» qanday yoziladi?', options: ['كِتَابُهَا', 'كِتَابُهُ', 'كِتَابُكَ'], correct: 0 },
  { lesson: 5, q: '«Mening uyim» ni arabchada ayting.', options: ['بَيْتِي', 'بَيْتٌ', 'الْبَيْتُ'], correct: 0 },
  { lesson: 5, q: 'Egalik qo‘shimchasi qo‘shilganda ot qanday bo‘ladi?', options: ['Tanvinsiz va الْـ siz', 'Tanvinli', 'Doim kasrali'], correct: 0 },
  { lesson: 6, q: '«Uyda» (ichida) ni arabchada ayting.', options: ['فِي الْبَيْتِ', 'عَلَى الْبَيْتِ', 'مِنَ الْبَيْتِ'], correct: 0 },
  { lesson: 6, q: 'Ko‘makchidan keyin ot oxiri qanday harakat oladi?', options: ['Kasra', 'Damma', 'Fatha'], correct: 0 },
  { lesson: 7, q: '«Nonning rangi» birikmasi qanday bo‘ladi?', options: ['لَوْنُ الْخُبْزِ', 'لَوْنٌ خُبْزٌ', 'اللَّوْنُ خُبْزٌ'], correct: 0 },
  { lesson: 7, q: 'Izofada birinchi so‘z qanday keladi?', options: ['الْـ va tanvinsiz', 'Tanvinli', 'Doim kasrali'], correct: 0 },
  { lesson: 8, q: '«Yangi kitob» birikmasining to‘g‘ri shakli:', options: ['كِتَابٌ جَدِيدٌ', 'جَدِيدٌ كِتَابٌ', 'كِتَابُ الْجَدِيدُ'], correct: 0 },
  { lesson: 8, q: 'Sifat otdan keyin keladimi yoki oldinmi?', options: ['Keyin keladi', 'Oldin keladi', 'Farqi yo‘q'], correct: 0 },
  { lesson: 9, q: '«Uchta kitob» ni arabchada ayting.', options: ['ثَلَاثَةُ كُتُبٍ', 'ثَلَاثُ كِتَابٍ', 'ثَلَاثَةُ كِتَابٌ'], correct: 0 },
  { lesson: 9, q: '3–10 sonidan keyin ot qanday shaklda keladi?', options: ['Ko‘plik va kasrali', 'Birlik va damma', 'Ikkilik'], correct: 0 },
  { lesson: 10, q: '«Ular ustozlar» ni arabchada ayting.', options: ['هُمْ مُدَرِّسُونَ', 'هُوَ مُدَرِّسٌ', 'أَنْتُمْ مُدَرِّسٌ'], correct: 0 },
  { lesson: 10, q: 'Yaqindagi odamlar ko‘pligi uchun qaysi olmosh ishlatiladi?', options: ['هَؤُلَاءِ', 'أُولَئِكَ', 'هَذَا'], correct: 0 },
  { lesson: 11, q: '«Ikki shifokor» ni arabchada ayting.', options: ['طَبِيبَانِ', 'طَبِيبُونَ', 'طَبِيبٌ'], correct: 0 },
  { lesson: 11, q: 'Ikkilik sonning qo‘shimchasi qaysi?', options: ['ـَانِ', 'ـُونَ', 'ـَاتٌ'], correct: 0 },
];
