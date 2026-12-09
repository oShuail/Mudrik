// 3.5: mock data packs per app category. Hand-written content for the prototype only:
// prices are illustrative, no real brands, people or addresses.
import type {AppCategory} from './contracts';

export interface MockItem {
  id: string;
  name: string;        // Arabic
  name_en: string;
  description: string;
  description_en?: string;
  price_sar: number;
  group?: string;      // key of the pack's `groups`
  tag?: string;        // small badge on the card, Arabic
  tag_en?: string;
}

export interface MockGroup { id: string; name: string; name_en: string }

export interface MockPack {
  id: string;
  category: AppCategory;
  simulated: true;
  groups?: MockGroup[];
  items: MockItem[];
}

export const PACKS: Record<string, MockPack> = {
  coffee_menu_v1: {
    id: 'coffee_menu_v1', category: 'ordering', simulated: true,
    groups: [
      {id: 'hot', name: 'قهوة ساخنة', name_en: 'Hot coffee'},
      {id: 'cold', name: 'مشروبات باردة', name_en: 'Cold drinks'},
      {id: 'bakery', name: 'مخبوزات وحلى', name_en: 'Bakery'},
    ],
    items: [
      {id: 'latte', name: 'لاتيه', name_en: 'Latte', description: 'إسبريسو مع حليب مبخر ورغوة ناعمة', description_en: 'Espresso with steamed milk and silky foam', price_sar: 16, group: 'hot', tag: 'الأكثر طلباً', tag_en: 'Popular'},
      {id: 'cappuccino', name: 'كابتشينو', name_en: 'Cappuccino', description: 'إسبريسو وحليب ورغوة كثيفة', description_en: 'Espresso, milk and thick foam', price_sar: 15, group: 'hot'},
      {id: 'americano', name: 'أمريكانو', name_en: 'Americano', description: 'إسبريسو مع ماء ساخن', description_en: 'Espresso with hot water', price_sar: 12, group: 'hot'},
      {id: 'flat_white', name: 'فلات وايت', name_en: 'Flat white', description: 'جرعتين إسبريسو مع حليب مخملي', description_en: 'Double espresso with velvety milk', price_sar: 17, group: 'hot'},
      {id: 'spanish_latte', name: 'سبانش لاتيه', name_en: 'Spanish latte', description: 'لاتيه بالحليب المكثف', description_en: 'Latte with condensed milk', price_sar: 18, group: 'hot', tag: 'جديد', tag_en: 'New'},
      {id: 'pistachio_latte', name: 'لاتيه الفستق', name_en: 'Pistachio latte', description: 'لاتيه بصوص الفستق وكريمة خفيفة', description_en: 'Latte with pistachio sauce and light cream', price_sar: 21, group: 'hot', tag: 'موسمي', tag_en: 'Seasonal'},
      {id: 'cold_brew', name: 'كولد برو', name_en: 'Cold brew', description: 'قهوة منقوعة على البارد 18 ساعة', description_en: 'Coffee steeped cold for 18 hours', price_sar: 17, group: 'cold'},
      {id: 'iced_latte', name: 'آيس لاتيه', name_en: 'Iced latte', description: 'إسبريسو وحليب بارد على الثلج', description_en: 'Espresso and cold milk over ice', price_sar: 16, group: 'cold'},
      {id: 'iced_matcha', name: 'آيس ماتشا', name_en: 'Iced matcha', description: 'ماتشا يابانية مع حليب بارد', description_en: 'Japanese matcha with cold milk', price_sar: 19, group: 'cold', tag: 'الأعلى تقييماً', tag_en: 'Top rated'},
      {id: 'croissant', name: 'كرواسون', name_en: 'Croissant', description: 'كرواسون بالزبدة، يُخبز كل صباح', description_en: 'Butter croissant, baked every morning', price_sar: 9, group: 'bakery'},
      {id: 'date_cake', name: 'كيكة التمر', name_en: 'Date cake', description: 'كيكة تمر دافئة مع صوص التوفي', description_en: 'Warm date cake with toffee sauce', price_sar: 19, group: 'bakery'},
      {id: 'cheesecake', name: 'تشيز كيك', name_en: 'Cheesecake', description: 'تشيز كيك كريمي بصوص التوت', description_en: 'Creamy cheesecake with berry sauce', price_sar: 22, group: 'bakery'},
    ],
  },
  salon_services_v1: {
    id: 'salon_services_v1', category: 'booking', simulated: true,
    groups: [
      {id: 'hair', name: 'الشعر', name_en: 'Hair'},
      {id: 'skin', name: 'البشرة والجسم', name_en: 'Skin & body'},
    ],
    items: [
      {id: 'haircut', name: 'قص شعر', name_en: 'Haircut', description: '30 دقيقة · قص وتحديد وتصفيف', description_en: '30 min · cut, line-up and style', price_sar: 60, group: 'hair', tag: 'الأكثر حجزاً', tag_en: 'Most booked'},
      {id: 'beard', name: 'تهذيب لحية', name_en: 'Beard trim', description: '20 دقيقة · تهذيب وتحديد بالموس', description_en: '20 min · trim and razor line-up', price_sar: 40, group: 'hair'},
      {id: 'hair_color', name: 'صبغة شعر', name_en: 'Hair colour', description: '60 دقيقة · صبغة كاملة', description_en: '60 min · full colour', price_sar: 150, group: 'hair'},
      {id: 'facial', name: 'تنظيف بشرة', name_en: 'Facial', description: '45 دقيقة · تنظيف عميق وترطيب', description_en: '45 min · deep clean and hydration', price_sar: 120, group: 'skin'},
      {id: 'massage', name: 'مساج استرخاء', name_en: 'Relaxing massage', description: '60 دقيقة · زيوت طبيعية', description_en: '60 min · natural oils', price_sar: 200, group: 'skin', tag: 'جديد', tag_en: 'New'},
      {id: 'manicure', name: 'عناية بالأظافر', name_en: 'Manicure', description: '40 دقيقة · مانيكير وتلميع', description_en: '40 min · manicure and polish', price_sar: 80, group: 'skin'},
    ],
  },
  apartments_v1: {
    id: 'apartments_v1', category: 'listings', simulated: true,
    items: [
      {id: 'apt_2br', name: 'شقة غرفتين', name_en: '2-bedroom apartment', description: 'حي النرجس · 95 م² · طابق ثالث', description_en: 'Al Narjis · 95 m² · 3rd floor', price_sar: 3500, tag: 'جديد', tag_en: 'New'},
      {id: 'apt_3br', name: 'شقة 3 غرف', name_en: '3-bedroom apartment', description: 'حي الياسمين · 140 م² · مطبخ راكب', description_en: 'Al Yasmin · 140 m² · fitted kitchen', price_sar: 5200},
      {id: 'studio', name: 'استوديو', name_en: 'Studio', description: 'حي العليا · 45 م² · مفروش', description_en: 'Al Olaya · 45 m² · furnished', price_sar: 2200, tag: 'مفروش', tag_en: 'Furnished'},
      {id: 'villa', name: 'فيلا', name_en: 'Villa', description: 'حي الملقا · 320 م² · مسبح وحوش', description_en: 'Al Malqa · 320 m² · pool and garden', price_sar: 11000, tag: 'مميز', tag_en: 'Featured'},
    ],
  },
};

const DEFAULT_PACK: Record<AppCategory, string> = {
  ordering: 'coffee_menu_v1', booking: 'salon_services_v1', listings: 'apartments_v1',
};

/** Resolve a component's `data` prop through spec.mock_data, falling back to the category pack. */
export function resolvePack(dataKey: string | undefined, mockData: Record<string, string> | undefined,
                            category: AppCategory): MockPack {
  const key = (dataKey ?? '').replace(/^mock\./, '');
  const packId = (key && mockData?.[key]) || DEFAULT_PACK[category];
  return PACKS[packId.replace(/^packs\//, '')] ?? PACKS[DEFAULT_PACK[category]];
}

/** Find an item by id in any pack (cart lines and detail screens only keep the id). */
export function findItem(id: string | undefined | null): MockItem | undefined {
  if (!id) return undefined;
  for (const pack of Object.values(PACKS)) {
    const hit = pack.items.find(i => i.id === id);
    if (hit) return hit;
  }
  return undefined;
}
