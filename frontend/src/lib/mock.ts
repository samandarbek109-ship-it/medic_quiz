export type Role = 'student'|'teacher'|'admin';
export interface Lesson { id:number; module:string; title:string; type:'video'|'audio'|'text'; duration:string; deadline:string; stars:number; maxStars:number; score:number; status:'done'|'current'|'locked'|'late'; progress:number; tasks:{label:string; done:boolean}[]; }
export const lessons: Lesson[] = [
  { id:1, module:'Modul 1 — Asoslar', title:'Anatomiya asoslari', type:'video', duration:'24 daq', deadline:'2026-01-05', stars:3, maxStars:3, score:95, status:'done', progress:100, tasks:[{label:'Video ko\'rish',done:true},{label:'Test (10 savol)',done:true},{label:'Yodlash video',done:true}] },
  { id:2, module:'Modul 1 — Asoslar', title:'Fiziologiya: Yurak tizimi', type:'video', duration:'32 daq', deadline:'2026-01-08', stars:2, maxStars:3, score:82, status:'done', progress:100, tasks:[{label:'Video ko\'rish',done:true},{label:'Listening (2x limit)',done:true},{label:'Test (15 savol)',done:true}] },
  { id:3, module:'Modul 2 — Klinik', title:'Klinik ko\'rik metodikasi', type:'video', duration:'28 daq', deadline:'2026-01-12', stars:0, maxStars:3, score:0, status:'current', progress:45, tasks:[{label:'Video ko\'rish',done:true},{label:'Test (20 savol)',done:false},{label:'Yodlash video',done:false}] },
  { id:4, module:'Modul 2 — Klinik', title:'Laboratoriya tahlillari', type:'audio', duration:'18 daq', deadline:'2026-01-15', stars:0, maxStars:3, score:0, status:'locked', progress:0, tasks:[{label:'Video ko\'rish',done:false},{label:'Test (10 savol)',done:false}] },
  { id:5, module:'Modul 3 — Amaliyot', title:'Amaliy mashg\'ulot', type:'video', duration:'40 daq', deadline:'2026-01-20', stars:0, maxStars:3, score:0, status:'locked', progress:0, tasks:[{label:'Video ko\'rish',done:false},{label:'Yodlash video',done:false}] },
];
export const leaderboard = [
  { rank:1, name:'Dilnoza R.', score:1240, tests:98, recitation:96, attendance:100, avatar:'https://i.pravatar.cc/60?img=47' },
  { rank:2, name:'Sardor A.', score:1185, tests:95, recitation:92, attendance:98, avatar:'https://i.pravatar.cc/60?img=13' },
  { rank:3, name:'Madina T.', score:1120, tests:93, recitation:90, attendance:95, avatar:'https://i.pravatar.cc/60?img=32' },
  { rank:4, name:'Jasur K. (Siz)', score:1085, tests:90, recitation:88, attendance:92, avatar:'https://i.pravatar.cc/60?img=12' },
  { rank:5, name:'Otabek N.', score:1040, tests:88, recitation:85, attendance:90, avatar:'https://i.pravatar.cc/60?img=15' },
  { rank:6, name:'Nigora S.', score:990, tests:86, recitation:84, attendance:88, avatar:'https://i.pravatar.cc/60?img=44' },
  { rank:7, name:'Bobur M.', score:945, tests:84, recitation:80, attendance:85, avatar:'https://i.pravatar.cc/60?img=22' },
  { rank:8, name:'Kamoliddin U.', score:910, tests:82, recitation:78, attendance:82, avatar:'https://i.pravatar.cc/60?img=53' },
  { rank:9, name:'Shahnoza V.', score:875, tests:80, recitation:76, attendance:80, avatar:'https://i.pravatar.cc/60?img=26' },
  { rank:10, name:'Ulug\'bek H.', score:840, tests:78, recitation:74, attendance:78, avatar:'https://i.pravatar.cc/60?img=59' },
];
export const penalties = [
  { date:'2026-01-02', reason:'Kechikish (12 daq)', points:-30, status:'Tasdiqlangan' },
  { date:'2025-12-28', reason:'Yodlash topshirilmadi', points:-50, status:'Tasdiqlangan' },
  { date:'2025-12-20', reason:'Proktoring: oyna almashtirish', points:-20, status:'Ko\'rib chiqilmoqda' },
];
export const proctoringLogs = [
  { time:'10:02:14', event:'visibilitychange', severity:'warning', detail:'Oynadan chiqish (1)' },
  { time:'10:04:51', event:'copy_blocked', severity:'info', detail:'Nusxalash urinish bloklandi' },
  { time:'10:07:03', event:'blur', severity:'warning', detail:'Fokus yo\'qotish (2)' },
  { time:'10:09:22', event:'paste_blocked', severity:'critical', detail:'Joylash urinish bloklandi' },
];
export const liveSessions = [
  { id:1, title:'Yurak fiziologiyasi — Jonli dars', teacher:'Dr. Aziza', date:'Bugun, 14:00', status:'upcoming', joined:null as string|null },
  { id:2, title:'Klinik ko\'rik — Amaliy', teacher:'Dr. Aziza', date:'Kecha, 10:00', status:'done', joined:'10:03', duration:58, attendance:'present' },
  { id:3, title:'Laboratoriya — Nazariya', teacher:'Prof. Bekzod', date:'2025-12-30', status:'done', joined:'10:14', duration:42, attendance:'late' },
];
export const chatMessages = [
  { id:1, from:'teacher', name:'Dr. Aziza', text:'Salom! Bugungi dars materiallarini yukladim 📚', time:'09:12', read:true },
  { id:2, from:'me', name:'Siz', text:'Rahmat, ustoz! Video 3-darsni ko\'rib chiqyapman', time:'09:15', read:true },
  { id:3, from:'student', name:'Dilnoza', text:'Test savollarida 7-savol tushunarsiz, izoh bera olasizmi?', time:'09:20', read:false },
];
export const payments = [
  { date:'2025-12-15', amount:'350 000 so\'m', method:'Click', status:'Tasdiqlangan' },
  { date:'2025-11-15', amount:'350 000 so\'m', method:'Payme', status:'Tasdiqlangan' },
];
export const reviewQueue = [
  { id:1, student:'Jasur K.', lesson:'3-dars — Yodlash', video:'2:34', submitted:'Bugun 11:20', status:'pending' },
  { id:2, student:'Dilnoza R.', lesson:'2-dars — Yodlash', video:'3:10', submitted:'Bugun 09:45', status:'pending' },
  { id:3, student:'Sardor A.', lesson:'3-dars — Yodlash', video:'2:58', submitted:'Kecha 18:30', status:'pending' },
];
export const testQuestions = [
  { q:'Yurakning asosiy vazifasi nima?', opts:['Qon haydash','Nafas olish','Ovqat hazm qilish','Harakat'], answer:0 },
  { q:'Sistolik bosim normasi?', opts:['80/120','120/80','140/90','100/60'], answer:1 },
  { q:'Qaysi organ insulin ishlab chiqaradi?', opts:['Jigar','Oshqozon osti bezi','Buyrak','Talq'], answer:1 },
  { q:'EKG da P to\'lqin nima?', opts:['Qorincha','Bo\'lmacha depolarizatsiyasi','Repolarizatsiya','Puls'], answer:1 },
  { q:'Qonning qaysi hujayrasi kislorod tashiydi?', opts:['Leykotsit','Trombotsit','Eritrotsit','Plazma'], answer:2 },
];
