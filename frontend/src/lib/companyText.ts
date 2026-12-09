// Text for the company pages: clients, our work, AI assistant, pricing and the client link.
// Arabic first; the English mirrors it. Sector-specific lines are keyed app_maker / real_estate.
import type {Sector} from './studio';

const ar = {
  pages: {
    clients: {title: 'العملاء', body: {
      app_maker: 'كل من بدأ مشروع تطبيق معكم. بعد التسليم، أنهِ وصول العميل حتى ما يتغير المشروع، وأرجعه متى احتجت.',
      real_estate: 'كل من بدأ كراسة فلة معكم. بعد اعتماد الكراسة وتوقيع العقد، أنهِ وصول العميل حتى تبقى الكراسة كما اعتمدتوها.',
    } as Record<Sector, string>},
    works: {title: 'أعمالنا', body: {
      app_maker: 'التطبيقات اللي سلمتوها. مُدرك يقارن كل طلب جديد فيها ليقدّر الوقت، والعميل يشوفها في صفحة رابطكم.',
      real_estate: 'الفلل اللي صممتوها. العميل يشوفها في صفحة رابطكم، والتصوّر الأول لفلته يبدأ من الطابع اللي تصممونه أكثر.',
    } as Record<Sector, string>},
    ai: {title: 'المساعد الذكي', body: 'وش تبنون ووش ما تبنون. المساعد يقرأ هذا الوصف في كل محادثة مع عملائكم.'},
    pricing: {title: {app_maker: 'الكتالوج والأسعار', real_estate: 'الأتعاب والخدمات'} as Record<Sector, string>, body: {
      app_maker: 'المزايا اللي تبنونها وسعر الساعة: منها تنحسب تكلفة كل مشروع.',
      real_estate: 'أتعاب التصميم وخدمات المكتب كما تظهر للعميل في الكراسة.',
    } as Record<Sector, string>},
    link: {title: 'رابط العملاء', body: 'أرسل الرابط لعميلك: يفتحه، يسجل، ويبدأ مشروعه معكم مباشرة.'},
  },
  clients: {
    all: 'الكل', active: 'نشط', ended: 'انتهى الوصول', search: 'ابحث بالاسم أو البريد',
    stats: {clients: 'العملاء', active: 'نشطون', ended: 'انتهى وصولهم', approved: 'مشاريع معتمدة'},
    since: 'عميل منذ', last: 'آخر نشاط', projects: (n: number) => (n === 1 ? 'مشروع واحد' : n === 2 ? 'مشروعان' : `${n} مشاريع`),
    end: 'إنهاء الوصول', restore: 'إرجاع الوصول', confirmEnd: 'تأكيد الإنهاء', cancel: 'إلغاء',
    notePh: 'سبب اختياري، مثل: سلّمنا المشروع ووقعنا العقد',
    endHelp: 'العميل يقدر يشوف مشاريعه، لكن ما يقدر يعدّلها أو يرسلها أو يبدأ مشروعاً جديداً معكم.',
    endedOn: 'انتهى الوصول في', ready: 'جاهز للإغلاق', readyHint: 'كل مشاريعه معتمدة',
    empty: 'ما عندكم عملاء للحين', emptyBody: 'أرسل رابطكم لعميل، وأول ما يبدأ مشروعه يظهر هنا.',
    none: 'ما فيه عملاء بهذا البحث.', adminOnly: 'مدير الشركة فقط يقدر ينهي الوصول.',
    kind: {app_maker: 'تطبيق', real_estate: 'كراسة فلة'} as Record<Sector, string>,
    unnamed: {app_maker: 'تطبيق بلا اسم', real_estate: 'فلة بلا عنوان'} as Record<Sector, string>,
    state: {draft: 'مسودة', submitted: 'وصلكم', in_review: 'قيد المراجعة', approved: 'معتمد', changes_requested: 'مطلوب تعديل',
      declined: 'مرفوض', withdrawn: 'سحبه العميل'} as Record<string, string>,
    saved: {ended: 'انتهى وصول العميل', active: 'رجع وصول العميل'},
  },
  works: {
    add: 'أضف عملاً', edit: 'تعديل', remove: 'حذف', save: 'حفظ', cancel: 'إلغاء', photo: 'صورة', changePhoto: 'غيّر الصورة',
    addPhoto: 'أضف صورة', saved: 'تم الحفظ', removed: 'تم الحذف',
    empty: {app_maker: 'ما أضفتم تطبيقات سابقة', real_estate: 'ما أضفتم فللاً سابقة'} as Record<Sector, string>,
    emptyBody: {app_maker: 'أضف أول تطبيق سلمتوه: مزاياه ومدته.', real_estate: 'أضف أول فلة صممتوها: طابعها ومساحتها وصورتها.'} as Record<Sector, string>,
    how: 'كيف يستخدمها مُدرك',
    howItems: {
      app_maker: ['العميل يشوف أعمالكم في صفحة رابطكم', 'كل طلب جديد يُقارن بأقرب أعمالكم لتقدير الساعات', 'المساعد يذكر أعمالكم المشابهة في المحادثة'],
      real_estate: ['العميل يشوف فللكم في صفحة رابطكم', 'التصوّر الأول يبدأ بالطابع اللي تصممونه أكثر', 'الكراسة تعرض للعميل أقرب ثلاث فلل من أعمالكم'],
    } as Record<Sector, string[]>,
    mainStyle: 'طابعكم الأكثر', sample: 'بيانات تجريبية',
    f: {
      title: 'العنوان', district: 'الحي', city: 'المدينة', year: 'السنة', status: 'الحالة', style: 'الطابع', floors: 'الأدوار',
      plot: 'مساحة الأرض (م²)', built: 'مسطح البناء (م²)', bedrooms: 'غرف النوم', extras: 'إضافات (كل واحدة في سطر)',
      cost: 'تكلفة البناء (ريال)', description: 'وصف قصير', category: 'النوع', platforms: 'المنصات', weeks: 'المدة (أسابيع)',
      hours: 'الساعات الفعلية', features: 'المزايا', pick: 'اختر من الكتالوج', picked: (n: number) => `${n} ميزة`,
    },
    styles: {modern: 'حديث', najdi: 'نجدي', classic: 'كلاسيك'} as Record<string, string>,
    statuses: {completed: 'منفّذة', under_construction: 'تحت الإنشاء', design: 'تصميم فقط'} as Record<string, string>,
    floorsN: (n: number) => (n === 1 ? 'دور واحد' : n === 2 ? 'دوران' : `${n} أدوار`),
    rooms: (n: number) => `${n} غرف نوم`, m2: 'م²', weeksN: (n: number) => `${n} أسبوع`, featuresN: (n: number) => `${n} ميزة`,
  },
  link: {
    open: 'افتح الصفحة كما يراها العميل', steps: ['انسخ الرابط', 'أرسله لعميلك بالواتساب أو الإيميل', 'العميل يسجل ويبدأ مشروعه معكم'],
    whatsapp: 'أرسل بالواتساب', message: (name: string, url: string) => `أهلاً، هذا رابط ${name} على مُدرك. ابدأ منه مشروعك وشوف تصوّره قبل التنفيذ: ${url}`,
  },
  ai: {
    tips: 'نصائح', tipItems: ['اكتب البنود بلغة عميلكم', 'وضّح وش ما تبنونه حتى ما يوعد المساعد فيه', 'حدّث الوصف كل ما تغيرت خدماتكم'],
  },
  dash: {clients: 'العملاء النشطون', works: 'أعمالكم', open: 'عرض'},
};

type Text = typeof ar;

const en: Text = {
  pages: {
    clients: {title: 'Clients', body: {
      app_maker: 'Everyone who started an app project with you. After delivery, end the client\'s access so the project stays as delivered; give it back any time.',
      real_estate: 'Everyone who started a villa brief with you. After the brief is approved and the contract signed, end the client\'s access so the brief stays as approved.',
    }},
    works: {title: 'Our work', body: {
      app_maker: 'Apps you delivered. Mudrik compares every new request with them to estimate time, and clients see them on your link page.',
      real_estate: 'Villas you designed. Clients see them on your link page, and a client\'s first concept starts from the look you design most.',
    }},
    ai: {title: 'AI assistant', body: 'What you build and what you don\'t. The assistant reads it in every chat with your clients.'},
    pricing: {title: {app_maker: 'Catalog and rates', real_estate: 'Fees and services'}, body: {
      app_maker: 'The features you build and your hourly rates: every project is priced from them.',
      real_estate: 'Your design fee and services, as clients see them in the brief.',
    }},
    link: {title: 'Client link', body: 'Send the link to your client: they open it, sign up and start a project with you.'},
  },
  clients: {
    all: 'All', active: 'Active', ended: 'Access ended', search: 'Search by name or email',
    stats: {clients: 'Clients', active: 'Active', ended: 'Access ended', approved: 'Approved projects'},
    since: 'Client since', last: 'Last activity', projects: (n: number) => (n === 1 ? '1 project' : `${n} projects`),
    end: 'End access', restore: 'Give access back', confirmEnd: 'Confirm', cancel: 'Cancel',
    notePh: 'Optional reason, e.g. delivered and contract signed',
    endHelp: 'The client can still view their projects, but cannot change or send them, or start a new one with you.',
    endedOn: 'Access ended on', ready: 'Ready to close', readyHint: 'All their projects are approved',
    empty: 'No clients yet', emptyBody: 'Send your link to a client; they show up here once they start a project.',
    none: 'No clients match this search.', adminOnly: 'Only the company admin can end access.',
    kind: {app_maker: 'App', real_estate: 'Villa brief'},
    unnamed: {app_maker: 'Untitled app', real_estate: 'Untitled villa'},
    state: {draft: 'Draft', submitted: 'Received', in_review: 'In review', approved: 'Approved', changes_requested: 'Changes requested',
      declined: 'Declined', withdrawn: 'Withdrawn'},
    saved: {ended: 'Client access ended', active: 'Client access is back'},
  },
  works: {
    add: 'Add work', edit: 'Edit', remove: 'Delete', save: 'Save', cancel: 'Cancel', photo: 'Photo', changePhoto: 'Change photo',
    addPhoto: 'Add a photo', saved: 'Saved', removed: 'Deleted',
    empty: {app_maker: 'No past apps yet', real_estate: 'No past villas yet'},
    emptyBody: {app_maker: 'Add the first app you delivered: its features and duration.', real_estate: 'Add the first villa you designed: its look, area and a photo.'},
    how: 'How Mudrik uses it',
    howItems: {
      app_maker: ['Clients see your work on your link page', 'Every new request is compared with your closest work to estimate hours', 'The assistant mentions similar work in the chat'],
      real_estate: ['Clients see your villas on your link page', 'The first concept starts in the look you design most', 'The brief shows the client your three closest villas'],
    },
    mainStyle: 'Your main look', sample: 'Demo data',
    f: {
      title: 'Title', district: 'District', city: 'City', year: 'Year', status: 'Status', style: 'Look', floors: 'Floors',
      plot: 'Plot area (m²)', built: 'Built area (m²)', bedrooms: 'Bedrooms', extras: 'Extras (one per line)',
      cost: 'Build cost (SAR)', description: 'Short description', category: 'Type', platforms: 'Platforms', weeks: 'Duration (weeks)',
      hours: 'Actual hours', features: 'Features', pick: 'Pick from the catalog', picked: (n: number) => `${n} features`,
    },
    styles: {modern: 'Modern', najdi: 'Najdi', classic: 'Classic'},
    statuses: {completed: 'Built', under_construction: 'Under construction', design: 'Design only'},
    floorsN: (n: number) => (n === 1 ? '1 floor' : `${n} floors`),
    rooms: (n: number) => `${n} bedrooms`, m2: 'm²', weeksN: (n: number) => `${n} weeks`, featuresN: (n: number) => `${n} features`,
  },
  link: {
    open: 'Open the page as a client sees it', steps: ['Copy the link', 'Send it by WhatsApp or email', 'The client signs up and starts a project with you'],
    whatsapp: 'Send by WhatsApp', message: (name: string, url: string) => `Hi, this is ${name}'s link on Mudrik. Start your project here and see it before we build: ${url}`,
  },
  ai: {
    tips: 'Tips', tipItems: ['Write in your clients\' words', 'Say what you don\'t build so the assistant never promises it', 'Update it when your services change'],
  },
  dash: {clients: 'Active clients', works: 'Your work', open: 'View'},
};

export const COMPANY_TEXT = {ar, en};
