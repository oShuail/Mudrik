// Text for the client "stage": the dark full-screen workspace where the preview is the hero and the
// chat is a bar under it. Arabic first (Najdi, like the rest of the client copy); English mirrors it.

const ar = {
  projects: 'مشاريعي', chat: 'المحادثة كاملة', closeChat: 'سكّر المحادثة', account: 'حسابي', signOut: 'تسجيل خروج',
  screens: 'شاشات تطبيقك', versions: 'النسخ', undo: 'تراجع', restore: 'رجّع', current: 'الحالية',
  tryIt: 'جرّبه مثل تطبيق حقيقي: اضغط واسحب واطلب', tapEdit: 'اضغط أي جزء لتعديله', editOn: 'وضع التعديل',
  latest: 'آخر تعديل', estimate: 'التكلفة التقديرية', weeks: 'أسابيع',
  review: 'راجع وأرسل', sendOffice: (name: string) => `أرسل لـ${name}`, reviewTitle: 'قبل ما ترسل',
  placeholderApp: 'قل وش تبي تغيّر…', placeholderVilla: 'قل وش تبي تغيّر في البيت…', send: 'أرسل',
  chipsApp: ['ما عجبني الشكل', 'أضف صفحة', 'كم صارت التكلفة؟'],
  chipsVilla: ['كبّر المجلس', 'زيد غرفة نوم', 'أبي ملحق علوي', 'غرفة لكبار السن تحت'],
  reference: 'عندك صورة تطبيق يعجبك؟', locked: 'المشروع مقفل للإرسال: تقدر تشوفه بس',
  open: {preview: 'كامل الشاشة', editor: 'المحرر', versions: 'كل النسخ', proposal: 'العرض'},
  // the start and the questions (one thing per screen)
  start: {
    kicker: 'مشروع جديد', what: 'وش تبي تسوي؟', who: 'مع مين؟', go: 'ابدأ', other: 'شركة ثانية',
    continueLabel: (name: string) => `كمّل ${name}`,
  },
  describe: {
    app: {kicker: 'فكرتك', title: 'اوصف تطبيقك', body: 'اكتب بكلامك: وش يسوي، ولمين، ووش أهم شي فيه. نجهز لك أول نسخة تجربها.',
      examples: ['تطبيق لمقهى: منيو وطلب واستلام من الفرع ونقاط ولاء', 'تطبيق حجز لصالون: خدمات ومواعيد ودفع عربون', 'تطبيق عقار: عروض شقق بالخريطة وتواصل مع المعلن']},
    villa: {kicker: 'أرضك وعائلتك', title: 'اوصف أرضك وعائلتك', body: 'الأرض ومساحتها والشارع، وكم شخص، والميزانية. اللي ناقص نسألك عنه سؤال سؤال.',
      quick: 'أو جاوب أسئلة سريعة', quickSeed: 'أبي أصمم فلة سكنية لعائلتي'},
  },
  question: {
    kicker: (i: number, n: number) => `سؤال ${i} من ${n}`, orType: 'أو اكتبها بكلامك…', next: 'التالي', back: 'السابق',
    finish: 'جهّز الكراسة', skip: 'تخطّ', after: 'بعد آخر سؤال نجهز لك الكراسة والتصور لحالها.', appAfter: 'بعد الأسئلة نجهز أول نسخة لحالها.', building: 'لحظات، نراجع إجابتك ونجهز اللي بعدها',
  },
  slots: {
    land_area: {q: 'كم مساحة الأرض؟', hint: 'وأطوالها إذا تعرفها', area: 'المساحة (م²)', w: 'الواجهة (م)', d: 'العمق (م)'},
    land_dims: {q: 'كم أطوال الأرض؟', hint: 'الواجهة على الشارع في العمق', area: '', w: 'الواجهة (م)', d: 'العمق (م)'},
    front_street: {q: 'كم عرض الشارع اللي قدام الأرض؟', hint: 'بالمتر'},
    side_street: {q: 'الأرض زاوية: كم عرض الشارع الثاني؟', hint: 'بالمتر'},
    people: {q: 'كم شخص في العائلة؟', hint: 'مع الوالدين والأولاد', elderly: 'فيه كبير سن ما يقدر يطلع الدرج'},
    majlis: {q: 'المجالس؟', hint: 'للضيوف', two: 'مجلس رجال ومجلس نساء', one: 'مجلس واحد'},
    budget: {q: 'كم ميزانية البناء تقريباً؟', hint: 'بالريال، بدون الأرض', other: 'رقم ثاني'},
  },
  hud: {area: 'المساحة', of: (n: string) => `من ${n} م² مسموح`, cost: 'تكلفة البناء', costSub: 'بدون الأرض', budget: 'ميزانيتك',
    details: 'تفاصيل الكراسة', works: (name: string) => `من أعمال ${name}`, files: 'ملفاتك للمكتب'},
  home: {hello: (n: string) => `أهلاً ${n}`, sub: 'كمّل من حيث وقفت', continue: 'كمّل', newTitle: 'ابدأ شي جديد', others: 'مشاريعك الثانية',
    app: {name: 'تطبيق جوال', body: 'اوصف فكرتك وجربها قبل ما تنبني'}, villa: {name: 'تصميم فيلا', body: 'اوصف أرضك وشوف تصور بيتك'}},
};

type StageText = typeof ar;

const en: StageText = {
  projects: 'My projects', chat: 'Full chat', closeChat: 'Close chat', account: 'Account', signOut: 'Sign out',
  screens: 'Your app screens', versions: 'Versions', undo: 'Undo', restore: 'Restore', current: 'Current',
  tryIt: 'Try it like a real app: tap, swipe, order', tapEdit: 'Tap any part to edit it', editOn: 'Edit mode',
  latest: 'Latest change', estimate: 'Estimated cost', weeks: 'weeks',
  review: 'Review and send', sendOffice: (name: string) => `Send to ${name}`, reviewTitle: 'Before you send',
  placeholderApp: 'Say what to change…', placeholderVilla: 'Say what to change in the house…', send: 'Send',
  chipsApp: ['I don\'t like the look', 'Add a page', 'What does it cost now?'],
  chipsVilla: ['Bigger majlis', 'Add a bedroom', 'I want an upper annex', 'A downstairs room for the elderly'],
  reference: 'Have a screenshot of an app you like?', locked: 'The project is locked for sending: view only',
  open: {preview: 'Full screen', editor: 'Editor', versions: 'All versions', proposal: 'Proposal'},
  start: {
    kicker: 'New project', what: 'What do you want to make?', who: 'With whom?', go: 'Start', other: 'Another company',
    continueLabel: (name: string) => `Continue ${name}`,
  },
  describe: {
    app: {kicker: 'Your idea', title: 'Describe your app', body: 'In your words: what it does, who it is for, what matters most. We build a first version you can try.',
      examples: ['A coffee shop app: menu, order and pick up, loyalty points', 'A salon booking app: services, times and a deposit', 'A property app: apartment listings on a map and contacting the owner']},
    villa: {kicker: 'Plot and family', title: 'Describe your plot and family', body: 'The plot, its area and street, how many people, the budget. Anything missing, we ask one question at a time.',
      quick: 'Or answer quick questions', quickSeed: 'I want to design a family villa'},
  },
  question: {
    kicker: (i: number, n: number) => `Question ${i} of ${n}`, orType: 'Or type it in your words…', next: 'Next', back: 'Back',
    finish: 'Prepare the brief', skip: 'Skip', after: 'After the last question we prepare the brief and the preview.', appAfter: 'After the questions we build the first version.', building: 'One moment, reading your answer and preparing what is next',
  },
  slots: {
    land_area: {q: 'What is the plot area?', hint: 'And its dimensions if you know them', area: 'Area (m²)', w: 'Frontage (m)', d: 'Depth (m)'},
    land_dims: {q: 'What are the plot dimensions?', hint: 'Frontage on the street by depth', area: '', w: 'Frontage (m)', d: 'Depth (m)'},
    front_street: {q: 'How wide is the street in front?', hint: 'In metres'},
    side_street: {q: 'Corner plot: how wide is the second street?', hint: 'In metres'},
    people: {q: 'How many people in the family?', hint: 'Parents and children', elderly: 'Someone elderly who cannot use stairs'},
    majlis: {q: 'Majlis rooms?', hint: 'For guests', two: "Men's and women's majlis", one: 'One majlis'},
    budget: {q: 'Rough construction budget?', hint: 'In SAR, without the land', other: 'Another number'},
  },
  hud: {area: 'Area', of: (n: string) => `of ${n} m² allowed`, cost: 'Build cost', costSub: 'Without the land', budget: 'Your budget',
    details: 'Brief details', works: (name: string) => `From ${name}'s work`, files: 'Your files for the office'},
  home: {hello: (n: string) => `Hello ${n}`, sub: 'Continue where you left off', continue: 'Continue', newTitle: 'Start something new', others: 'Your other projects',
    app: {name: 'Mobile app', body: 'Describe your idea and try it before it is built'}, villa: {name: 'Villa design', body: 'Describe your plot and see your house'}},
};

export const STAGE_TEXT = {ar, en};
