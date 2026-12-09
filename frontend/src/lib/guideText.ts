// "What do I do now?" for every role: the project steps, the one next action per state, the new-project
// picker, the company setup guide and the short page titles. Text only: no behaviour lives here.
import type {PlatformLang} from './platformText';

export type Sector = 'app_maker' | 'real_estate';
export interface Next {title: string; body?: string; cta?: string; tone?: 'go' | 'wait' | 'done' | 'stop'}

const AR = {
  next: 'خطوتك التالية',
  navProject: 'مشروعك الحالي',
  steps: {
    app_maker: ['فكرتك', 'أسئلة سريعة', 'أول نسخة', 'جرّب وعدّل', 'أرسل للشركة', 'رد الشركة'],
    real_estate: ['أرضك وعائلتك', 'الكراسة والتصور', 'أرسل للمكتب', 'رد المكتب'],
  },
  app: {
    intake: {title: 'اكتب فكرة تطبيقك في المحادثة', body: 'جملة أو جملتين تكفي: وش يسوي التطبيق ولمين.', tone: 'go'},
    clarifying: {title: 'جاوب على أسئلة المساعد', body: 'أسئلة قليلة عن الميزانية والدفع والدخول.', tone: 'go'},
    generating: {title: 'نجهّز أول نسخة من تطبيقك', tone: 'wait'},
    editing: {title: 'جرّب تطبيقك، وإذا رضيت أرسله للشركة', body: 'اضغط أي جزء في الجوال لتعديله.', cta: 'راجع وأرسل', tone: 'go'},
    ready: {title: 'العرض جاهز، أرسله للشركة', cta: 'راجع وأرسل', tone: 'go'},
    submitted: {title: 'أُرسل للشركة، بانتظار ما تفتحه', body: 'تقدر تسحبه قبل ما تبدأ المراجعة.', cta: 'شوف العرض', tone: 'wait'},
    in_review: {title: 'الشركة تراجع عرضك الحين', cta: 'شوف العرض', tone: 'wait'},
    changes_requested: {title: 'الشركة طلبت تعديلات', body: 'شوف ملاحظاتها وعدّل ثم أرسل من جديد.', cta: 'شوف الملاحظات', tone: 'go'},
    approved: {title: 'اعتمدت الشركة مشروعك', cta: 'شوف المعتمد', tone: 'done'},
    declined: {title: 'اعتذرت الشركة عن المشروع', cta: 'ابدأ مشروع جديد', tone: 'stop'},
    withdrawn: {title: 'سحبت العرض', cta: 'كمّل التعديل', tone: 'go'},
  } as Record<string, Next>,
  villa: {
    intake: {title: 'اوصف أرضك وعائلتك في المحادثة', body: 'المساحة والحي والشارع، وكم شخص، والميزانية.', tone: 'go'},
    clarifying: {title: 'جاوب على أسئلة مُدرِك', tone: 'go'},
    editing: {title: 'راجع الكراسة والتصور، ثم أرسلها للمكتب', body: 'عدّل بالمحادثة، وغيّر شكل البيت متى ما بغيت.', cta: 'أرسل للمكتب', tone: 'go'},
    submitted: {title: 'أُرسلت للمكتب، بانتظار رده', body: 'تقدر تسحبها قبل ما يبدأ المراجعة.', tone: 'wait'},
    in_review: {title: 'المكتب يراجع كراستك الحين', tone: 'wait'},
    changes_requested: {title: 'المكتب طلب تعديلات', body: 'شوف رده تحت، ثم افتح الكراسة للتعديل.', cta: 'شوف رد المكتب', tone: 'go'},
    approved: {title: 'اعتمد المكتب الكراسة والتصور', cta: 'حمّل PDF', tone: 'done'},
    declined: {title: 'اعتذر المكتب', cta: 'شوف السبب', tone: 'stop'},
  } as Record<string, Next>,
  start: {
    title: 'وش تبي تسوي؟',
    kinds: {
      app_maker: {name: 'تطبيق جوال', body: 'اوصف فكرتك وجرّب تطبيقك قبل ما ينبني'},
      real_estate: {name: 'تصميم فيلا', body: 'اوصف أرضك وعائلتك وشوف تصور بيتك'},
    },
    pick: (kind: Sector): string => (kind === 'real_estate' ? 'اختر المكتب الهندسي' : 'اختر الشركة'),
    none: 'ما فيه شركات متاحة لهذا النوع الحين.',
    go: (kind: Sector): string => (kind === 'real_estate' ? 'ابدأ كراسة الفيلا' : 'ابدأ المحادثة'),
    how: ['تكتب فكرتك', 'تجرّب وتعدّل', 'ترسل للشركة'],
    newProject: 'مشروع جديد',
    step: (n: number) => `${n}`,
  },
  setup: {
    title: 'جهّز شركتك',
    progress: (done: number, all: number) => `${done} من ${all} مكتملة`,
    complete: 'الإعداد مكتمل',
    show: 'عرض', hide: 'إخفاء',
    open: 'افتح', edit: 'عدّل',
    items: {
      context: {title: 'اكتب وش تقدرون تبنون', body: 'المساعد يقترح على عملائك اللي تقدرون عليه فقط.'},
      catalog: {title: 'ارفع كتالوج المزايا', body: 'منه تنحسب التكلفة لكل مشروع.'},
      rates: {title: 'حدد الأسعار والمدة', body: 'سعر الساعة وأقل مشروع.'},
      past: {title: 'أضف مشاريع سابقة', body: 'تساعد في تقدير الوقت.'},
      fee: {title: 'حدد أتعاب التصميم', body: 'تظهر للعميل في الكراسة.'},
      works: {title: 'أضف فللاً صممتوها', body: 'العميل يشوفها، والتصوّر يبدأ من طابعكم.'},
      link: {title: 'أرسل رابطك للعملاء', body: 'العميل يفتحه ويبدأ مشروعه معكم مباشرة.'},
    },
    sections: 'إعدادات الشركة',
  },
  inbox: {
    title: 'الطلبات',
    empty: 'ما وصلك طلب للحين',
    emptyBody: 'أرسل رابطك للعملاء، وأول ما يرسل عميل عرضه يظهر هنا.',
    pick: 'اختر طلب من القائمة عشان تراجعه.',
    waitingYou: 'بانتظارك',
  },
  admin: {
    allDone: 'ما فيه طلبات انضمام جديدة',
    more: 'إدارة المشرفين',
  },
  ctx: {edit: 'تعديل', cancel: 'إلغاء', can: 'نقدر نبني', cannot: 'ما نبني', notes: 'ملاحظات للعميل', empty: 'ما انكتب شي للحين.'},
  projects: {resume: 'كمّل', view: 'افتح'},
  impact: {
    scope: 'هذا التعديل يغيّر نطاق التطبيق', theme: 'شكل جديد من صورك',
    rows: {added_features: 'مزايا تنضاف', removed_features: 'مزايا تنشال', changed_features: 'مزايا تتغير',
      added_screens: 'شاشات تنضاف', removed_screens: 'شاشات تنشال', changed_screens: 'شاشات تتغير'} as Record<string, string>,
    hours: 'الوقت الإضافي', hoursUnit: 'ساعة', cost: 'التكلفة التقديرية بعد التعديل', sar: 'ر.س', unpriced: 'بانتظار التسعير',
    confirm: 'طبّق التعديل', cancel: 'لا، خله زي ما هو', cheaper: 'وريني خيار أرخص',
    options: ['زي ما طلبت', 'الأفضل ضمن ميزانيتك', 'أبسط نسخة'], upTo: 'حتى', dropped: 'يشيل', none: 'ولا شي',
    applied: 'تم تطبيق التعديل.', cancelled: 'ألغينا التعديل.',
    detector: 'كاشف العناصر غير متاح', noComponents: 'ما لقينا عناصر واضحة', shot: 'صورة',
  },
  ref: {title: 'عندك تطبيق يعجبك شكله؟', body: 'ارفع من 1 إلى 3 صور شاشة، ونطلع منها الألوان والشكل.', pick: 'اختر الصور', chosen: (n: number) => `${n} صور مختارة`, go: 'طبّق الشكل', review: 'راجع الشكل المقترح قبل التطبيق.',
    goEarly: 'احفظ الصور', attach: 'أرفق صور', attached: (n: number) => `${n} صور مرفقة`, saved: (n: number) => `${n} صور محفوظة. اكتب فكرتك، وأول نسخة نقترح لك فيها شكلها.`,
    tooMany: 'اختر حتى 3 صور فقط.', tooBig: 'الصورة أكبر من 6 ميجا. اختر صورة أصغر.', badType: 'الصيغ المقبولة: PNG أو JPEG أو WebP.', remove: 'إزالة'},
};

const EN: typeof AR = {
  next: 'Your next step',
  navProject: 'Current project',
  steps: {
    app_maker: ['Your idea', 'Quick questions', 'First version', 'Try and edit', 'Send to studio', 'Studio answer'],
    real_estate: ['Plot and family', 'Brief and preview', 'Send to office', 'Office answer'],
  },
  app: {
    intake: {title: 'Describe your app in the chat', body: 'One or two sentences: what it does and for whom.', tone: 'go'},
    clarifying: {title: 'Answer the assistant’s questions', body: 'A few questions on budget, payments and sign-in.', tone: 'go'},
    generating: {title: 'Building your first version', tone: 'wait'},
    editing: {title: 'Try your app, then send it to the studio', body: 'Tap any part of the phone to edit it.', cta: 'Review and send', tone: 'go'},
    ready: {title: 'Your proposal is ready to send', cta: 'Review and send', tone: 'go'},
    submitted: {title: 'Sent: waiting for the studio to open it', body: 'You can withdraw it until the review starts.', cta: 'View proposal', tone: 'wait'},
    in_review: {title: 'The studio is reviewing it now', cta: 'View proposal', tone: 'wait'},
    changes_requested: {title: 'The studio asked for changes', body: 'Read the notes, edit, then send again.', cta: 'Read the notes', tone: 'go'},
    approved: {title: 'The studio approved your project', cta: 'View approved', tone: 'done'},
    declined: {title: 'The studio declined the project', cta: 'Start a new project', tone: 'stop'},
    withdrawn: {title: 'You withdrew the proposal', cta: 'Keep editing', tone: 'go'},
  },
  villa: {
    intake: {title: 'Describe your plot and family in the chat', body: 'Area, district, street, how many people, budget.', tone: 'go'},
    clarifying: {title: 'Answer Mudrik’s questions', tone: 'go'},
    editing: {title: 'Check the brief and preview, then send it', body: 'Edit by chat; change the look any time.', cta: 'Send to office', tone: 'go'},
    submitted: {title: 'Sent: waiting for the office', body: 'You can withdraw it until the review starts.', tone: 'wait'},
    in_review: {title: 'The office is reviewing your brief', tone: 'wait'},
    changes_requested: {title: 'The office asked for changes', body: 'Read the answer below, then reopen the brief.', cta: 'Read the answer', tone: 'go'},
    approved: {title: 'The office approved the brief and preview', cta: 'Download PDF', tone: 'done'},
    declined: {title: 'The office declined', cta: 'See why', tone: 'stop'},
  },
  start: {
    title: 'What do you want to make?',
    kinds: {
      app_maker: {name: 'A mobile app', body: 'Describe it and try it before it is built'},
      real_estate: {name: 'A villa design', body: 'Describe your plot and family, see your house'},
    },
    pick: (kind: Sector) => (kind === 'real_estate' ? 'Pick the design office' : 'Pick the studio'),
    none: 'No companies are available for this yet.',
    go: (kind: Sector) => (kind === 'real_estate' ? 'Start the villa brief' : 'Start the chat'),
    how: ['Describe it', 'Try and edit', 'Send it'],
    newProject: 'New project',
    step: (n: number) => `${n}`,
  },
  setup: {
    title: 'Set up your company',
    progress: (done: number, all: number) => `${done} of ${all} done`,
    complete: 'Setup complete',
    show: 'Show', hide: 'Hide',
    open: 'Open', edit: 'Edit',
    items: {
      context: {title: 'Write what you build', body: 'The assistant only offers your clients what you can do.'},
      catalog: {title: 'Upload your feature catalog', body: 'Every project is priced from it.'},
      rates: {title: 'Set rates and timeline', body: 'Hourly rates and the smallest project.'},
      past: {title: 'Add past projects', body: 'They make time estimates better.'},
      fee: {title: 'Set your design fee', body: 'Clients see it in the brief.'},
      works: {title: 'Add villas you designed', body: 'Clients see them, and the concept starts in your look.'},
      link: {title: 'Send your link to clients', body: 'A client opens it and starts a project with you.'},
    },
    sections: 'Company settings',
  },
  inbox: {
    title: 'Requests',
    empty: 'No requests yet',
    emptyBody: 'Send your link to clients; their proposals show up here.',
    pick: 'Pick a request to review it.',
    waitingYou: 'Waiting for you',
  },
  admin: {allDone: 'No new applications', more: 'Manage admins'},
  ctx: {edit: 'Edit', cancel: 'Cancel', can: 'We build', cannot: 'We don’t build', notes: 'Notes for clients', empty: 'Nothing written yet.'},
  projects: {resume: 'Continue', view: 'Open'},
  impact: {
    scope: 'This change affects the app’s scope', theme: 'A new look from your screenshots',
    rows: {added_features: 'Features added', removed_features: 'Features removed', changed_features: 'Features changed',
      added_screens: 'Screens added', removed_screens: 'Screens removed', changed_screens: 'Screens changed'},
    hours: 'Extra time', hoursUnit: 'hours', cost: 'Estimated cost after the change', sar: 'SAR', unpriced: 'Awaiting price',
    confirm: 'Apply the change', cancel: 'No, keep it as is', cheaper: 'Show me a cheaper option',
    options: ['As requested', 'Best within your budget', 'Leanest version'], upTo: 'up to', dropped: 'drops', none: 'nothing',
    applied: 'Change applied.', cancelled: 'Change cancelled.',
    detector: 'Component detector unavailable', noComponents: 'No clear components found', shot: 'Screenshot',
  },
  ref: {title: 'Like the look of another app?', body: 'Upload 1 to 3 screenshots; we take the colours and style from them.', pick: 'Choose screenshots', chosen: (n: number) => `${n} selected`, go: 'Use this look', review: 'Review the suggested look before applying it.',
    goEarly: 'Save screenshots', attach: 'Attach screenshots', attached: (n: number) => `${n} screenshots attached`, saved: (n: number) => `${n} screenshots saved. Describe your idea and the first version will propose their look.`,
    tooMany: 'Choose up to 3 screenshots.', tooBig: 'A screenshot is over 6 MB. Choose a smaller one.', badType: 'Accepted formats: PNG, JPEG or WebP.', remove: 'Remove'},
};

export const GUIDE_TEXT: Record<PlatformLang, typeof AR> = {ar: AR, en: EN};

/** Index of the current step for a project state (the steps above), or -1 when it is closed. */
export function stageOf(sector: Sector, state: string): number {
  const app: Record<string, number> = {intake: 0, clarifying: 1, generating: 2, editing: 3, impact_confirm: 3, diagnosing: 3,
    changes_requested: 3, withdrawn: 3, ready: 4, submitted: 5, in_review: 5, approved: 6};
  const villa: Record<string, number> = {intake: 0, clarifying: 0, editing: 1, changes_requested: 1, withdrawn: 1,
    submitted: 3, in_review: 3, approved: 4};
  if (state === 'declined') return -1;
  return (sector === 'real_estate' ? villa : app)[state] ?? 0;
}

/** The one thing to do next for a project in this state. */
export function nextFor(lang: PlatformLang, sector: Sector, state: string): Next {
  const g = GUIDE_TEXT[lang];
  const table = sector === 'real_estate' ? g.villa : g.app;
  const key = ['impact_confirm', 'diagnosing'].includes(state) ? 'editing' : state;
  return table[key] ?? table.editing;
}
