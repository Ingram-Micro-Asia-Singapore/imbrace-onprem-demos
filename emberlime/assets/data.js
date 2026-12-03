// Ember & Lime HQ: operations content (outlets, people, food safety). Synthetic; maintained by the HQ team in this site.
// Contract data does NOT come from here: it is read live from iMBrace (Contract Register, Renewal & Notice Alerts).
window.HQ = (() => {
  const BRANDS = {
    lime: { name: 'Lime Leaf Kitchen', tag: '#46792E', desc: 'Thai-Peranakan kitchen, all-day dining' },
    ember: { name: 'Ember Grill', tag: '#B4431F', desc: 'Charcoal grill and satay bar' },
    kopi: { name: 'Heritage Kopi', tag: '#8A6B4E', desc: 'Kopitiam kiosk under licence' },
    ck: { name: 'Central Kitchen', tag: '#5B4636', desc: 'Prep, sauces and pastry for all outlets' },
  };
  const OUTLETS = [
    { id: 1, brand: 'lime', mall: 'Kallang Riverside Mall', unit: '#01-28', manager: 'Siti Nurhaliza bte Rahmat', seats: 96, opened: 'Mar 2019', sfa: 'FS-19-004417', grade: 'A', audit: 98.6, lease: null, photos: ['lime-leaf', 'laksa', 'dining-room'] },
    { id: 2, brand: 'lime', mall: 'Bayfront Arcade', unit: '#B1-23', manager: 'Jonathan Lee Wei Jie', seats: 148, opened: 'Nov 2024', sfa: 'FS-24-018832', grade: 'A', audit: 99.1, lease: 'BAH/TA/2024/1182', photos: ['lime-leaf', 'modern-room', 'laksa'], flagship: true },
    { id: 3, brand: 'ember', mall: 'Tampines Crescent Mall', unit: '#02-11', manager: 'Muhammad Faizal bin Osman', seats: 82, opened: 'Aug 2021', sfa: 'FS-21-011205', grade: 'A', audit: 97.4, lease: null, photos: ['ember-grill', 'roast-pork', 'bar-counter'] },
    { id: 4, brand: 'lime', mall: 'Lakeside Junction Mall', unit: '#02-17', manager: 'Priya d/o Subramaniam', seats: 74, opened: 'Jul 2024', sfa: 'FS-24-016509', grade: 'A', audit: 98.9, lease: 'LJM/LO/2024/0417', photos: ['dining-room', 'laksa', 'lime-leaf'] },
    { id: 5, brand: 'ember', mall: 'Hougang Greenwalk Mall', unit: '#01-35', manager: 'Ng Kah Hui', seats: 90, opened: 'Feb 2022', sfa: 'FS-22-012876', grade: 'B', audit: 94.2, lease: null, photos: ['night-grill', 'ember-grill', 'roast-pork'] },
    { id: 6, brand: 'lime', mall: 'Woodgrove Plaza', unit: '#01-42', manager: 'Daryl Tan Jun Ming', seats: 68, opened: 'Jan 2025', sfa: 'FS-24-019940', grade: 'A', audit: 98.0, lease: 'WGP/LSE/2024/0963', photos: ['modern-room', 'lime-leaf', 'laksa'] },
    { id: 7, brand: 'kopi', mall: 'Marina Central Link', unit: '#B1-K07', manager: 'Lim Ah Choo', seats: 12, opened: 'Jan 2022', sfa: 'FS-21-010388', grade: 'A', audit: 99.4, lease: null, licence: 'KKH-LIC-SG-2022-01', photos: ['bar-counter', 'market', 'lime'] },
  ];
  const CK = { id: 'CK', brand: 'ck', mall: '8 Defu Lane 10', unit: '#04-11', manager: 'Chef Rizwan Hakim', staff: 34, opened: 'Sep 2024', sfa: 'FS-24-017221', grade: 'A', audit: 97.8, lease: 'DIS/TA/2024/0215', photos: ['chef-kitchen'] };
  const outletName = (o) => `${BRANDS[o.brand].name} · ${o.mall}`;

  // People (first 40 of 186 in the HR system; synthetic)
  const P = [
    ['Tan Mei Ling', 'Group Legal & Compliance Manager', 'HQ', 'FT', '2027-08-14', null],
    ['Daniel Koh Wei Ming', 'Founder & Managing Director', 'HQ', 'FT', null, null],
    ['Michelle Tan Hui Lin', 'Director, Finance & Operations', 'HQ', 'FT', null, null],
    ['Farah binte Ismail', 'Head of Operations', 'HQ', 'FT', '2027-03-02', null],
    ['Chef Rizwan Hakim', 'Executive Chef', 'CK', 'FT', '2026-12-19', null],
    ['Jonathan Lee Wei Jie', 'Outlet Manager', 2, 'FT', '2027-05-30', null],
    ['Priya d/o Subramaniam', 'Outlet Manager', 4, 'FT', '2026-12-28', null],
    ['Siti Nurhaliza bte Rahmat', 'Outlet Manager', 1, 'FT', '2027-10-11', null],
    ['Muhammad Faizal bin Osman', 'Outlet Manager', 3, 'FT', '2027-01-22', null],
    ['Ng Kah Hui', 'Outlet Manager', 5, 'FT', '2026-12-11', null],
    ['Daryl Tan Jun Ming', 'Outlet Manager', 6, 'FT', '2027-06-04', null],
    ['Lim Ah Choo', 'Kiosk Supervisor', 7, 'PT', '2027-02-17', null],
    ['Arjun Rao', 'Sous Chef', 2, 'FT', '2027-04-09', '2027-03-31'],
    ['Nguyen Thi Lan', 'Line Cook', 2, 'FT', '2027-01-05', '2027-01-20'],
    ['Wong Jia Hui', 'Service Captain', 2, 'FT', '2027-09-12', null],
    ['Hafiz bin Zulkifli', 'Line Cook', 4, 'FT', '2026-12-16', null],
    ['Cheryl Ong Xin Yi', 'Service Crew', 4, 'PT', '2027-07-21', null],
    ['Ramesh Kumar', 'Grill Chef', 3, 'FT', '2027-02-28', '2027-05-14'],
    ['Aaron Chua Kai Wen', 'Service Crew', 3, 'PT', '2027-11-02', null],
    ['Joanne Teo Shu Min', 'Bar Lead', 5, 'FT', '2027-03-19', null],
    ['Mohd Irfan bin Rashid', 'Grill Cook', 5, 'FT', '2026-12-08', null],
    ['Kavitha d/o Pillai', 'Pastry Chef', 'CK', 'FT', '2027-05-06', null],
    ['Liu Wenjun', 'Prep Cook', 'CK', 'FT', '2027-01-14', '2026-12-30'],
    ['Bernard Goh Chee Meng', 'Logistics Driver', 'CK', 'FT', '2027-06-25', null],
    ['Nur Aisyah bte Kamal', 'QA & Food Safety Executive', 'CK', 'FT', '2027-09-30', null],
    ['Ethan Seah Zhi Hao', 'Service Crew', 6, 'Intern', '2027-04-15', null],
    ['Grace Lim Pei Ying', 'Assistant Manager', 6, 'FT', '2027-08-01', null],
    ['Suresh s/o Govindasamy', 'Line Cook', 6, 'FT', '2026-12-23', null],
    ['Tiffany Koh Yu Xuan', 'Service Crew', 1, 'PT', '2027-10-27', null],
    ['Benjamin Ho Jia Le', 'Sous Chef', 1, 'FT', '2027-02-03', null],
    ['Rosmah bte Ahmad', 'Kitchen Assistant', 1, 'PT', '2027-05-18', null],
    ['Zhang Hao', 'Line Cook', 3, 'FT', '2027-03-08', '2027-02-12'],
    ['Melissa Chan Wai Yee', 'HR Executive', 'HQ', 'FT', null, null],
    ['Kelvin Yeo Boon Kiat', 'Procurement Manager', 'HQ', 'FT', null, null],
    ['Vanessa Tay Li Ting', 'Finance Executive', 'HQ', 'FT', null, null],
    ['Ahmad Zaki bin Yusof', 'Barista', 7, 'PT', '2027-08-22', null],
    ['Lee Hui Wen', 'Service Crew', 2, 'PT', '2027-01-29', null],
    ['Dinesh Nair', 'Assistant Manager', 4, 'FT', '2027-04-27', null],
    ['Phua Swee Lan', 'Dishwasher', 5, 'PT', '2026-12-31', null],
    ['Owen Lim Zheng Yu', 'Commis Cook', 4, 'Intern', '2027-06-11', null],
  ].map(([name, role, outlet, type, fhc, pass], i) => ({ name, role, outlet, type, fhc, pass, ext: String(2100 + i * 7).slice(0, 4) }));

  // Rota preview: Outlet 4, week of Mon 30 Nov 2026
  const ROTA = { outlet: 4, days: ['Mon 30 Nov', 'Tue 1 Dec', 'Wed 2 Dec', 'Thu 3 Dec', 'Fri 4 Dec', 'Sat 5 Dec', 'Sun 6 Dec'], rows: [
    ['Priya d/o Subramaniam', ['09:30-18:00', '09:30-18:00', '', '09:30-18:00', '12:00-22:00', '12:00-22:00', '']],
    ['Dinesh Nair', ['', '12:00-22:00', '12:00-22:00', '12:00-22:00', '', '09:30-18:00', '09:30-18:00']],
    ['Hafiz bin Zulkifli', ['10:00-19:00', '10:00-19:00', '10:00-19:00', '', '10:00-19:00', '10:00-19:00', '']],
    ['Cheryl Ong Xin Yi', ['', '', '17:00-22:00', '17:00-22:00', '17:00-22:00', '11:00-16:00', '11:00-16:00']],
    ['Owen Lim Zheng Yu', ['10:00-16:00', '10:00-16:00', '10:00-16:00', '10:00-16:00', '', '', '']],
    ['(open shift)', ['', '', '', '', '17:00-22:30', '17:00-22:30', '']],
  ] };

  // Food safety
  const LICENCES = [...OUTLETS, CK].map((o) => ({ id: o.id, name: o.id === 'CK' ? 'Central Kitchen · Defu Lane' : outletName(o), sfa: o.sfa, grade: o.grade,
    expiry: { 1: '2027-03-14', 2: '2027-11-03', 3: '2027-08-20', 4: '2027-07-06', 5: '2026-12-09', 6: '2027-12-29', 7: '2027-01-17', CK: '2027-09-01' }[o.id],
    halal: o.brand === 'ember' ? 'Not applicable (pork on menu)' : o.id === 7 ? 'Not certified' : 'MUIS certified · exp ' + { 1: 'Jun 2027', 2: 'Oct 2027', 4: 'Jul 2027', 6: 'Jan 2028', CK: 'Aug 2027' }[o.id],
    audit: o.audit }));
  const seed = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
  const r = seed(20261203);
  const CHECKS = LICENCES.map((l) => ({ name: l.name, days: Array.from({ length: 14 }, (_, d) => { const x = r(); return l.id === 5 && (d === 9 || d === 12) ? 'missed' : x < 0.06 ? 'late' : 'ok'; }) }));
  const FINDINGS = [
    { sev: 'critical', outlet: 5, text: 'Chiller 2 logged 7.8 °C at 14:00 on two days; probe replaced, recheck required', owner: 'Ng Kah Hui', due: '2026-12-05' },
    { sev: 'soon', outlet: 5, text: 'Two daily temperature checks missed last week (25 Nov, 28 Nov)', owner: 'Ng Kah Hui', due: '2026-12-10' },
    { sev: 'soon', outlet: 3, text: 'Grill hood filter cleaning record not signed for November', owner: 'Muhammad Faizal bin Osman', due: '2026-12-15' },
    { sev: 'planned', outlet: 'CK', text: 'Label date format on sauce batches to follow SFA guidance (DD/MM/YY)', owner: 'Nur Aisyah bte Kamal', due: '2027-01-08' },
    { sev: 'planned', outlet: 2, text: 'Replace cracked floor tile at dishwash area (pooling)', owner: 'Jonathan Lee Wei Jie', due: '2027-01-15' },
    { sev: 'clear', outlet: 6, text: 'Hand-wash sink soap dispenser replaced (closed 1 Dec)', owner: 'Daryl Tan Jun Ming', due: '2026-12-01', closed: true },
  ];
  const FHO = [...OUTLETS, CK].map((o, i) => ({ outlet: o.id, officer: o.manager, cert: 'WSQ Food Hygiene Officer', expiry: ['2027-04-30', '2027-09-15', '2027-01-09', '2026-12-28', '2026-12-14', '2027-06-30', '2027-03-21', '2027-11-11'][i] }));

  const PHOTOS = [
    ['masthead', 'Hoyoun Lee'], ['ember-grill', 'Avansear'], ['night-grill', 'Yoav Aziz'], ['market', 'Yoav Aziz'], ['chef-kitchen', 'Johan Mouchet'],
    ['lime-leaf', 'Tugce Acikyurek'], ['food-safety', 'Ruben Mavarez'], ['dining-room', 'Zeng Yili'], ['bar-counter', 'Valeriia Ruban'],
    ['modern-room', 'Tim Schmidbauer'], ['laksa', 'Yu Jinyang'], ['roast-pork', 'Ankur Madan'], ['lime', 'Ghulam Khairul Bashar'],
  ];
  return { BRANDS, OUTLETS, CK, outletName, PEOPLE: P, ROTA, LICENCES, CHECKS, FINDINGS, FHO, PHOTOS, USER: { name: 'Tan Mei Ling', role: 'Group Legal & Compliance', initials: 'TM' } };
})();
