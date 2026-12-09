// 3.2/3.5: Arabic/English strings owned by the renderer and the simulated runtime.
// Text that comes from the spec (labels, titles, option names) is shown as written: the App Spec
// stores one string per prop, so the toggle cannot translate it without a schema change.
export type Lang = 'ar' | 'en';

export const UI = {
  ar: {
    toLang: 'English', back: 'رجوع',
    image: 'صورة', item: 'منتج', search: 'ابحث عن شي يعجبك', empty: 'لا يوجد شيء هنا',
    cartEmpty: 'سلتك فاضية', total: 'الإجمالي', payTitle: 'طريقة الدفع', amount: 'المبلغ المستحق',
    demoOrder: 'طلب رقم',
    map: 'موقع الفرع', steps: ['استلمنا طلبك', 'يتم التحضير', 'جاهز'],
    popular: 'الأكثر طلباً', servicesHead: 'خدماتنا', featured: 'عروض مميزة', all: 'الكل',
    qty: 'الكمية', pickDay: 'اختر اليوم', pickTime: 'اختر الوقت',
  },
  en: {
    toLang: 'العربية', back: 'Back',
    image: 'Image', item: 'Item', search: 'Search for something you like', empty: 'Nothing here yet',
    cartEmpty: 'Your cart is empty', total: 'Total', payTitle: 'Payment method', amount: 'Amount due',
    demoOrder: 'Order',
    map: 'Branch location', steps: ['Order received', 'Preparing', 'Ready'],
    popular: 'Popular', servicesHead: 'Our services', featured: 'Featured', all: 'All',
    qty: 'Quantity', pickDay: 'Pick a day', pickTime: 'Pick a time',
  },
} as const;

export const sar = (n: number, lang: Lang): string => (lang === 'en' ? `SAR ${n}` : `${n} ريال`);

/** Mock pack items carry both names; spec-provided names have only one. */
export const localName = (item: {name: string; name_en?: string}, lang: Lang): string =>
  lang === 'en' && item.name_en ? item.name_en : item.name;
