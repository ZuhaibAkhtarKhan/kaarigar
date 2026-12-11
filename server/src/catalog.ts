/**
 * Service catalog: trades, common jobs, typical price ranges (PKR) and the words
 * people actually type for them in English, Roman Urdu and Urdu.
 *
 * Price ranges are estimates for big Pakistani cities (labour only, 2025–26),
 * see docs/RESEARCH.md. They seed the fair-price engine until real completed
 * jobs exist; after that, history in the database takes over.
 */

export type Lang = 'en' | 'ur' | 'roman';
export type Text3 = Record<Lang, string>;

export interface Task {
  key: string;
  name: Text3;
  min: number;
  max: number;
  keywords: string[];
}

export interface Category {
  key: string;
  icon: string;
  name: Text3;
  keywords: string[];
  tasks: Task[];
}

export const CATEGORIES: Category[] = [
  {
    key: 'electrician',
    icon: '⚡',
    name: { en: 'Electrician', ur: 'الیکٹریشن', roman: 'Bijli wala' },
    keywords: ['bijli', 'electric', 'electrician', 'current', 'short', 'wire', 'wiring', 'taar', 'بجلی', 'تار', 'کرنٹ'],
    tasks: [
      { key: 'fan_install', name: { en: 'Ceiling fan install / repair', ur: 'پنکھا لگانا / ٹھیک کرنا', roman: 'Pankha lagana / theek karna' }, min: 700, max: 1200, keywords: ['fan', 'pankha', 'pankhay', 'پنکھا', 'capacitor', 'kapaciter'] },
      { key: 'switchboard', name: { en: 'Switch / socket board repair', ur: 'سوئچ بورڈ کی مرمت', roman: 'Switch board theek karna' }, min: 500, max: 1500, keywords: ['switch', 'socket', 'board', 'plug', 'سوئچ', 'ساکٹ'] },
      { key: 'light_fitting', name: { en: 'Lights / tube light fitting', ur: 'لائٹ لگانا', roman: 'Light / tube lagana' }, min: 300, max: 900, keywords: ['light', 'bulb', 'tube', 'led', 'لائٹ', 'بلب'] },
      { key: 'fault_finding', name: { en: 'Short circuit / breaker tripping', ur: 'شارٹ سرکٹ / بریکر', roman: 'Short circuit / breaker trip' }, min: 800, max: 2500, keywords: ['short', 'trip', 'breaker', 'spark', 'jhatka', 'shock', 'شارٹ', 'بریکر'] },
      { key: 'ups_install', name: { en: 'UPS / inverter wiring', ur: 'یو پی ایس کی وائرنگ', roman: 'UPS / inverter wiring' }, min: 1500, max: 3500, keywords: ['ups', 'inverter', 'battery', 'solar', 'یو پی ایس'] },
      { key: 'house_wiring', name: { en: 'Room / house wiring', ur: 'کمرے کی وائرنگ', roman: 'Kamray ki wiring' }, min: 3000, max: 9000, keywords: ['wiring', 'nayi wiring', 'rewiring', 'وائرنگ'] },
    ],
  },
  {
    key: 'plumber',
    icon: '🚰',
    name: { en: 'Plumber', ur: 'پلمبر', roman: 'Plumber' },
    keywords: ['plumber', 'pani', 'paani', 'leak', 'nalka', 'pipe', 'پانی', 'نلکا', 'پلمبر'],
    tasks: [
      { key: 'tap_leak', name: { en: 'Tap / mixer leaking', ur: 'نلکا لیک ہو رہا ہے', roman: 'Nalka leak ho raha hai' }, min: 700, max: 1500, keywords: ['tap', 'nalka', 'tooti', 'mixer', 'shower', 'نلکا', 'ٹونٹی'] },
      { key: 'pipe_leak', name: { en: 'Pipe leak / seepage', ur: 'پائپ لیکیج', roman: 'Pipe leak / seelan' }, min: 1000, max: 3500, keywords: ['pipe', 'seepage', 'seelan', 'leakage', 'پائپ', 'سیلن'] },
      { key: 'drain_block', name: { en: 'Blocked drain / gutter', ur: 'نالی بند ہے', roman: 'Naali / gutter band' }, min: 1000, max: 3000, keywords: ['drain', 'naali', 'gutter', 'block', 'band', 'choke', 'نالی', 'گٹر'] },
      { key: 'geyser', name: { en: 'Geyser repair / service', ur: 'گیزر کی مرمت', roman: 'Geyser theek karna' }, min: 1500, max: 3600, keywords: ['geyser', 'gizer', 'garam pani', 'گیزر'] },
      { key: 'motor_pump', name: { en: 'Water motor / pump', ur: 'پانی کی موٹر', roman: 'Pani ki motor' }, min: 1500, max: 4000, keywords: ['motor', 'pump', 'donkey', 'موٹر'] },
      { key: 'commode', name: { en: 'Commode / flush repair', ur: 'کموڈ / فلش', roman: 'Commode / flush' }, min: 1000, max: 3500, keywords: ['commode', 'flush', 'toilet', 'washroom', 'کموڈ', 'فلش'] },
      { key: 'tank_clean', name: { en: 'Water tank cleaning', ur: 'ٹینکی کی صفائی', roman: 'Tanki ki safai' }, min: 2500, max: 6000, keywords: ['tank', 'tanki', 'ٹینکی'] },
    ],
  },
  {
    key: 'ac',
    icon: '❄️',
    name: { en: 'AC Technician', ur: 'اے سی ٹیکنیشن', roman: 'AC wala' },
    keywords: ['ac', 'a.c', 'air condition', 'split', 'inverter ac', 'thanda', 'cooling', 'اے سی', 'ٹھنڈا'],
    tasks: [
      { key: 'ac_service', name: { en: 'AC general service (wash)', ur: 'اے سی سروس', roman: 'AC service / dhulai' }, min: 1500, max: 3500, keywords: ['service', 'wash', 'dhulai', 'clean', 'سروس'] },
      { key: 'ac_gas', name: { en: 'AC gas refill', ur: 'اے سی گیس بھروانا', roman: 'AC gas refill' }, min: 3500, max: 7000, keywords: ['gas', 'refill', 'thanda nahi', 'cooling nahi', 'گیس'] },
      { key: 'ac_install', name: { en: 'AC installation / shifting', ur: 'اے سی لگانا', roman: 'AC lagana / shift' }, min: 5000, max: 9000, keywords: ['install', 'lagana', 'shift', 'fitting', 'لگانا'] },
      { key: 'ac_repair', name: { en: 'AC not working / fault', ur: 'اے سی خراب ہے', roman: 'AC kharab hai' }, min: 2000, max: 6000, keywords: ['kharab', 'not working', 'band', 'pcb', 'kit', 'خراب'] },
    ],
  },
  {
    key: 'carpenter',
    icon: '🪚',
    name: { en: 'Carpenter', ur: 'ترکھان', roman: 'Tarkhan' },
    keywords: ['carpenter', 'tarkhan', 'lakri', 'wood', 'darwaza', 'door', 'ترکھان', 'لکڑی', 'دروازہ'],
    tasks: [
      { key: 'door_repair', name: { en: 'Door repair / alignment', ur: 'دروازے کی مرمت', roman: 'Darwaza theek karna' }, min: 800, max: 2500, keywords: ['door', 'darwaza', 'hinge', 'qabza', 'دروازہ', 'قبضہ'] },
      { key: 'lock_install', name: { en: 'Lock / handle install', ur: 'تالا لگانا', roman: 'Taala / lock lagana' }, min: 600, max: 1500, keywords: ['lock', 'taala', 'handle', 'tala', 'تالا'] },
      { key: 'furniture_repair', name: { en: 'Furniture repair', ur: 'فرنیچر کی مرمت', roman: 'Furniture theek karna' }, min: 1500, max: 5000, keywords: ['furniture', 'bed', 'chair', 'kursi', 'table', 'sofa', 'palang', 'فرنیچر', 'کرسی'] },
      { key: 'cabinet', name: { en: 'Kitchen cabinet / drawer fix', ur: 'کچن کیبنٹ', roman: 'Kitchen cabinet / daraaz' }, min: 1000, max: 3500, keywords: ['cabinet', 'drawer', 'daraaz', 'almari', 'wardrobe', 'کیبنٹ', 'الماری'] },
    ],
  },
  {
    key: 'painter',
    icon: '🎨',
    name: { en: 'Painter', ur: 'رنگ ساز', roman: 'Rang saaz' },
    keywords: ['paint', 'painter', 'rang', 'colour', 'color', 'distemper', 'رنگ', 'پینٹ'],
    tasks: [
      { key: 'room_paint', name: { en: 'Paint a room (labour)', ur: 'کمرے کا رنگ', roman: 'Kamray ka rang' }, min: 9000, max: 15000, keywords: ['room', 'kamra', 'kamray', 'کمرہ'] },
      { key: 'touch_up', name: { en: 'Touch-up / one wall', ur: 'ایک دیوار / ٹچ اپ', roman: 'Ek deewar / touch up' }, min: 2500, max: 6000, keywords: ['wall', 'deewar', 'touch', 'seelan', 'دیوار'] },
      { key: 'polish', name: { en: 'Wood polish', ur: 'پالش', roman: 'Polish' }, min: 3000, max: 9000, keywords: ['polish', 'varnish', 'پالش'] },
    ],
  },
  {
    key: 'mechanic',
    icon: '🔧',
    name: { en: 'Bike / Car Mechanic', ur: 'مکینک', roman: 'Mistri / Mechanic' },
    keywords: ['mechanic', 'mistri', 'bike', 'motorcycle', 'car', 'gari', 'gaari', 'engine', 'مکینک', 'بائیک', 'گاڑی'],
    tasks: [
      { key: 'bike_tuning', name: { en: 'Bike tuning at home', ur: 'بائیک ٹیوننگ', roman: 'Bike tuning' }, min: 1000, max: 3000, keywords: ['tuning', 'bike', 'motorcycle', 'start nahi', 'ٹیوننگ'] },
      { key: 'battery_jump', name: { en: 'Car battery / jump start', ur: 'گاڑی کی بیٹری', roman: 'Gaari ki battery' }, min: 1000, max: 2500, keywords: ['battery', 'jump', 'start nahi', 'بیٹری'] },
      { key: 'car_service', name: { en: 'Car oil change / service at home', ur: 'گاڑی کی سروس', roman: 'Gaari ki service' }, min: 2000, max: 5000, keywords: ['oil', 'service', 'filter', 'آئل'] },
    ],
  },
  {
    key: 'appliance',
    icon: '🧺',
    name: { en: 'Appliance Repair', ur: 'مشین مرمت', roman: 'Machine repair' },
    keywords: ['washing', 'machine', 'fridge', 'freezer', 'microwave', 'oven', 'stove', 'chulha', 'مشین', 'فریج'],
    tasks: [
      { key: 'washing_machine', name: { en: 'Washing machine repair', ur: 'واشنگ مشین', roman: 'Washing machine' }, min: 1500, max: 4500, keywords: ['washing', 'dryer', 'spinner', 'واشنگ'] },
      { key: 'fridge', name: { en: 'Fridge / freezer repair', ur: 'فریج کی مرمت', roman: 'Fridge theek karna' }, min: 2000, max: 7000, keywords: ['fridge', 'freezer', 'refrigerator', 'deep freezer', 'فریج'] },
      { key: 'stove', name: { en: 'Gas stove / oven repair', ur: 'چولہا / اوون', roman: 'Chulha / oven' }, min: 800, max: 2500, keywords: ['stove', 'chulha', 'burner', 'oven', 'microwave', 'چولہا'] },
    ],
  },
];

export const categoryByKey = (k: string) => CATEGORIES.find((c) => c.key === k);

/**
 * A handyman's trades, and the jobs they take inside each trade. Only part of
 * a trade is stored as task keys; a trade with none stored covers all of its
 * jobs, which is also how profiles made before job picking behave.
 */
export function cleanSkills(skillsIn: string[], tasksIn: string[] = []) {
  const skills = [...new Set(skillsIn)].filter((s) => categoryByKey(s));
  const tasks: string[] = [];
  for (const s of skills) {
    const inTrade = categoryByKey(s)!.tasks.map((t) => t.key);
    const picked = inTrade.filter((k) => tasksIn.includes(k));
    if (picked.length < inTrade.length) tasks.push(...picked);
  }
  return { skills, tasks };
}

/** Does this handyman take this job? A request with no specific job goes to everyone in the trade. */
export function proCovers(p: { skills: string; tasks: string }, job: { category: string; task_key: string | null }) {
  if (!(JSON.parse(p.skills) as string[]).includes(job.category)) return false;
  if (!job.task_key) return true;
  const inTrade = (JSON.parse(p.tasks) as string[]).filter((k) => taskByKey(k)?.category.key === job.category);
  return inTrade.length === 0 || inTrade.includes(job.task_key);
}

export const taskByKey = (k: string | null | undefined) => {
  if (!k) return undefined;
  for (const c of CATEGORIES) {
    const t = c.tasks.find((t) => t.key === k);
    if (t) return { category: c, task: t };
  }
  return undefined;
};
