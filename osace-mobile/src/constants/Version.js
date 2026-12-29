// src/constants/Version.js
// Centrul de stocare al versiunii aplicației mobile OSACE și istoricul de Patch Notes.

export const APP_VERSION = '3.3.0';

export const PATCH_NOTES = [
  {
    version: '3.3.0',
    items: [
      'Noutăți Facultate (ACE UCV): secțiune nouă în meniul lateral cu anunțurile oficiale de pe ace.ucv.ro/media, text complet cu link-uri clicabile direct în anunț, căutare, filtrare pe categorii și notificări opționale (dezactivate implicit, cu comutator rapid).',
      'Parteneri & Sponsori: secțiune dedicată cu partenerii și sponsorii O.S.A.C.E., cu acces rapid către site-ul fiecăruia.',
      'Harta Facultății & Campusului îmbunătățită: hartă generală a campusului Decebal 107 și layout orientativ multi-corp (A–K), săli favorite și căutări recente cu navigare dintr-o atingere, traseu animat cu săgeți de direcție și încadrare automată, plus buton „Vezi pe hartă” direct din pagina unei activități.',
      'Notificări vizuale & vibrație la deblocarea badge-urilor: toast dedicat cu feedback haptic ori de câte ori primești o realizare nouă (plus câteva surprize ascunse de descoperit).',
      'Clasament îmbunătățit: afișare rapidă Top 20 cu buton „Încarcă mai mulți” și titluri animate vizibile pentru toată lumea în clasament.',
      'OSACE Drive — Sortare cronologică foto: poți sorta fotografiile din orice folder după data și ora la care au fost realizate (Vechi → Noi sau Noi → Vechi), inclusiv în ordinea navigării din previzualizare.',
      'Tutorial salvat per cont: tutorialul inițial se parcurge o singură dată pe cont (nu se mai reia la reinstalare) și poate fi reluat oricând din Profil → Acțiuni Cont.',
      'Meniu lateral redesenat și mai compact: listă curată pentru acces rapid la toate secțiunile aplicației, poză de profil mare și email complet vizibil, plus controale de temă și limbă pe un singur rând.',
    ],
    itemsEn: [
      'Faculty News (ACE UCV): new side-menu section with official announcements from ace.ucv.ro/media, full announcement text with clickable inline links, search, category filters, and optional notifications (off by default, with a quick toggle).',
      'Partners & Sponsors: dedicated section showcasing O.S.A.C.E. partners and sponsors with quick links to each website.',
      'Upgraded Faculty & Campus Map: general Decebal 107 campus overview and multi-wing schematic layouts (A–K), favorite & recent rooms with 1-tap navigation, animated directional route overlay with auto-fit, plus a direct "View on map" button on activity pages.',
      'Badge unlock toasts & haptics: a dedicated celebratory toast with haptic feedback whenever you earn a new achievement (plus a few hidden surprises waiting to be discovered).',
      'Improved Leaderboard: fast Top 20 view with a "Load more" button and animated profile titles visible for everyone in the standings.',
      'OSACE Drive — Chronological Photo Sorting: sort photos in any folder by the date and time they were taken (Oldest → Newest or Newest → Oldest), including preview swipe navigation order.',
      'Per-account tutorial progress: the intro tour is completed once per account (no repeat after reinstalling) and can be replayed anytime from Profile → Account.',
      'Redesigned, more compact side menu: cleaner vertical list for faster access to all app sections, full-size profile header with unobstructed email, and single-row theme & language controls.',
    ],
  },
  {
    version: '3.2.1',
    items: [
      'OSACE Drive mult mai rapid: previzualizările foto HD se încarcă aproape instant (cu preîncărcare pentru poza anterioară/următoare), iar folderele mari cu sute de fotografii încarcă automat toate preview-urile pe măsură ce dai scroll.',
      'Previzualizare Drive pe iOS: bara de sus din previzualizarea pozelor nu se mai suprapune peste ceas și bara de stare, indiferent dacă deschizi direct poza sau din meniul cu 3 puncte.',
      'Teme de profil pe Light Mode: toate cardurile, filtrele și titlurile de secțiune de pe profilul propriu și profilul public respectă acum complet tema de profil echipată și în modul luminos.',
      'Navigare profil public: butonul Înapoi din profilul unui voluntar te întoarce acum direct în Clasament, Secret Santa sau ecranul exact din care ai intrat.',
    ],
    itemsEn: [
      'Much faster OSACE Drive: HD photo previews load nearly instantly (with background prefetch for next/previous photos), and large folders with hundreds of photos automatically load thumbnails as you scroll.',
      'iOS Drive preview fix: the top bar in photo preview no longer overlaps the clock or status bar, whether opened directly or from the 3-dots menu.',
      'Profile themes in Light Mode: all cards, filters, and section titles on your own profile and public profiles now fully match your equipped profile theme even when your phone is in Light Mode.',
      'Public profile navigation: pressing Back from a volunteer’s profile now returns you directly to the Leaderboard, Secret Santa, or the exact screen you came from.',
    ],
  },
  {
    version: '3.2.0',
    items: [
      'OSACE Points Shop: acumulează puncte din orele de voluntariat (reportate automat de la un an la altul, fără a scădea din orele oficiale) și revendică recompense OSACE fizice (cu previzualizare fullscreen pe fotografii) direct din aplicație.',
      'Personalizare Profil & Garderobă: echipează rame de avatar, fundaluri animate/vectoriale, efecte de profil, titluri, teme de culoare și badge-uri preferate (showcase), vizibile pe profilul tău, în feed, comentarii și clasament.',
      'OSACE Drive pe mobil: accesează arhivele, documentele și fotografiile de la evenimentele asociației direct de pe telefon, cu vizualizare Listă/Grid, căutare rapidă, zoom pe media și descărcare.',
      'Activități cu Multiplicator de Ore (⚡ 2× / 3× ORE): activitățile speciale pot oferi multiplicator de ore de voluntariat, afișat pe cardul activității, în detalii și în istoric, și acordat automat la scanarea codului QR.',
      'Comentarii & Feed: poți șterge propriile comentarii și poți raporta comentarii direct din meniul acestora.',
      'Performanță & experiență iOS/Android: animații și scroll mult mai fluide pe Profil, Feed și Magazin, plus adaptare mai bună la toate dimensiunile de ecran și zonele de siguranță (Safe Area).',
    ],
    itemsEn: [
      'OSACE Points Shop: earn points from volunteer hours (carrying over across academic years without deducting official hours) and redeem physical OSACE rewards (with fullscreen photo zoom) directly from the app.',
      'Profile Customization & Wardrobe: equip avatar frames, animated vector backgrounds, profile effects, custom titles, color themes, and pinned showcase badges visible across your profile, feed, comments, and leaderboard.',
      'OSACE Drive on mobile: browse association archives, documents, and event photos right from your phone, with List/Grid views, quick search, pinch-to-zoom media preview, and downloads.',
      'Hours Multiplier Activities (⚡ 2× / 3× HRS): special activities can award multiplied volunteer hours, clearly badged on activity cards, details, and history, and automatically applied on QR check-in.',
      'Comments & Feed: you can now delete your own comments and report comments directly from each comment menu.',
      'Performance & iOS/Android polish: noticeably smoother scrolling and animations across Profile, Feed, and Shop, plus improved responsive layouts and Safe Area support across screen sizes.',
    ],
  },
  {
    version: '3.1.1',
    items: [
      'Fundaluri de profil deblocabile (începând cu ZTS 2026), vizibile pe profilul tău, profilul public și pe app.osace.ro.',
      'Tab-ul Activități unificat: activitățile la care te înscrii rămân vizibile cu statusul tău (Înscris / Prezență scanată / Confirmată), fără tab-ul intermediar „Ale Mele”.',
      'Contribuțiile speciale aprobate sunt acum incluse și în Istoric (total ore, mini-carduri pe categorii și listă cronologică).',
      'Meniu Admin / Coordonare reorganizat pe secțiuni cu hub-uri pe tab-uri (Contribuții, Cereri & Moderare, Comunicare) și gestionare fundaluri de profil (upload + acordare după activitate).',
      'Îmbunătățiri UI & stabilitate: tastatura nu mai acoperă câmpurile de jos pe Android/iOS, cardul de Legitimație Digitală adaptat pe 2 rânduri pe iPhone, butonul QR și cardul de sondaj respectă culoarea temei, iar exportul PDF a fost redenumit în „Generare Adeverință”.',
    ],
    itemsEn: [
      'Unlockable profile backgrounds (starting with ZTS 2026), visible on your profile, public profiles, and app.osace.ro.',
      'Unified Activities tab: events you register for stay visible with your live status badge (Registered / Scanned / Confirmed), replacing the separate "My Events" tab.',
      'Approved special contributions are now included in History (total hours, category mini-cards, and chronological list).',
      'Redesigned Admin / Coordinator menu with grouped sections, tabbed hubs (Contributions, Requests & Moderation, Communications), and profile background management (upload + grant by activity).',
      'UI & stability fixes: improved keyboard avoidance across iOS/Android, responsive 2-row Digital Volunteer Card on iPhone, theme-aware QR button & poll card border, and clearer "Generate Certificate" wording.',
    ],
  },
  {
    version: '3.1.0',
    items: [
      'Secret Santa O.S.A.C.E.: înscriere, listă de dorințe, extragere anonimă și dezvăluire interactivă (activat sezonier din Admin pentru conturile verificate).',
      'Sondaje (Polls) direct în pagina de Noutăți: vot unic sau multiplu, rezultate live și notificări opționale.',
      'Suport complet Română / Engleză: comutare instant din meniu sau Profil, inclusiv export PDF bilingv.',
      'Legitimație Digitală O.S.A.C.E. în stil Google/Apple Wallet direct din Profil, cu cod QR scanabil către profilul public și adaptare automată la orice ecran.',
      'Export Adeverință PDF cu selecție pe an universitar (sau „Toată perioada”) și nume al președintelui configurabil din panoul Admin.',
      'Clasament îmbunătățit: „Voluntarul Lunii” afișează automat câștigătorul ultimei luni încheiate din anul universitar selectat.',
      'Sincronizare în timp real a rolurilor și permisiunilor fără relogare, plus suport complet Dark Mode și remedieri de stabilitate.',
    ],
    itemsEn: [
      'O.S.A.C.E. Secret Santa: registration, wishlist & dislikes, anonymous draw, and interactive reveal (enabled seasonally by Admins for verified accounts).',
      'NewsFeed Polls: single or multi-choice voting, live results, and optional push notifications.',
      'Full Romanian & English support: switch languages instantly from the menu or Profile, including bilingual PDF certificates.',
      'Digital Volunteer Card (Wallet style) right from your Profile, with a scannable QR code to your public profile and responsive sizing on all screens.',
      'PDF Activity Certificate export with academic year filtering (or "All time") and configurable President name from the Admin panel.',
      'Improved Leaderboard: "Volunteer of the Month" shows the winner of the latest completed month for the selected academic year.',
      'Real-time role and permission sync without re-logging, full Dark Mode alert styling, and stability fixes.',
    ],
  },
];

// Versiuni anterioare — afișate în subsolul dark al modalului de Patch Notes (Minecraft Basement).
export const LEGACY_PATCH_NOTES = [
  {
    version: '3.0.9',
    items: [
      'Clasament extins: „Voluntarul Lunii” și „Voluntarul Anului”, filtre pe lună, categoria Contribuții și căutare rapidă.',
      'Realizări (Badge-uri) cu bare de progres, procente, filtre și notificare instant la deblocare prin scanare QR.',
      'Filtre pe an și lună pe Profil și în pagina de Statistici, plus distribuția orelor pe categorii.',
    ],
  },
  {
    version: '3.0.8',
    items: [
      'Tutorial interactiv nou la prima deschidere și reluare oricând din meniul lateral.',
      'Scanner QR îmbunătățit: zoom (1x / 2x / 3x + pinch-to-zoom), autofocus continuu, lanternă și comutare cameră.',
      'Corecții de stabilitate și compatibilitate pe iOS și Android.',
    ],
  },
  {
    version: '3.0.7',
    items: [
      'Harta interactiva extinsa: Scari arhitecturale complete (Corp G Nord, Hol Corp G, Corp K Nord, Parter si Aula Constantin Belea) cu sensuri de urcare/coborare pe fiecare etaj.',
      'Repere vizuale noi: Usi si trepte de acces pentru Amfiteatrul AK1 si Aula Constantin Belea.',
      'Afisare imbunatatita pentru salile G116–G119 de pe Etajul 1 si rutare precisa catre fiecare sala.',
    ],
  },
  {
    version: '3.0.6',
    items: [
      'Compatibilitate extinsa iOS: Imbunatatiri pentru alerte, incarcarea fotografiilor (.heic/.jpg) si alinierea barei de navigare.',
      'Coduri QR inteligente: Redirectionare automata catre App Store / Google Play daca sunt scanate cu camera telefonului in afara aplicatiei.',
      'Pontaj si istoric simplificat: Afisare actualizata pentru sistemul de prezenta cu o singura scanare.',
      'Respectarea preferintelor de notificari push si rezolvarea delogarilor false la erori de permisiuni.',
    ],
  },
  {
    version: '3.0.5',
    items: [
      'Harta interactiva: Sali, etaje, toalete fete/baieti, scari si usi pentru orientare rapida in facultate.',
      'Scanare QR imbunatatita: Scan rapid cu validare instant a prezentei la evenimente.',
      'Istoric de activitate si ore de voluntariat actualizate in profil.',
      'Mici bug fix-uri si optimizari de performanta.',
    ],
  },
  {
    version: '2.4.0',
    items: [
      'Scan QR Universal: Buton in antet pentru a scana prezenta oricand.',
      'Confirmare cont prin cod pe email la inregistrare.',
      'Interfata curatata si optimizari de performanta pe ecranele de evenimente.',
    ],
  },
  {
    version: '2.3.0',
    items: [
      'Feedback: Buton în bara laterală pentru raportare a problemelor și trimiterea sugestiilor.',
      'Format nou pentru export date.',
      'Reference in aceasta pagina de Patch Notes pentru cunoscători.',
      'Îmbunătățiri de interfață și stabilitate generală.',
    ],
  },
  {
    version: '2.2.6',
    items: [
      'Theme Selector: Selector de culori basic în profil pentru a schimba culoarea aplicației (not insanely great but it\'s there if you want to use it).',
      'Actualizare ecran Leaderboard/Clasament.',
      'Îmbunătățiri pentru ecranul de Trimitere Notificări (Admin/Coordonatori).',
      'Optimizare exporturi PDF și descărcare rapoarte.',
      'Fix pentru bara de navigare de jos (nu mai acoperă butoanele pe ecranele de activitate).',
      'Redirect App Store / Google Play la actualizări noi.',
    ],
  },
  {
    version: '2.1.2',
    items: [
      'Fix pentru bara gri din antetul aplicației.',
      'And some other things that I forgot about so I\'m typing this instead.',
    ],
  },
  {
    version: '2.0',
    items: [
      'Fix scanare QR - adaugat delay intre scanari.',
      'Add feature editare prezență și ore acordate individual per participant.',
      'Export PDF actualizat.',
      'Funcție de duplicare a evenimentelor.',
      'Fix text wrapping și îmbunătățiri generale de interfață.',
    ],
  },
  {
    version: '1.6',
    items: [
      'Redesign major al interfeței pe toate ecranele.',
      'Sistem de popup pentru actualizare versiune.',
      'Suport butoane „Înapoi" pe iOS în toate meniurile - sper.',
      'Optimizări pentru swipe și navigare laterală.',
      'Indicator de conexiune la internet în header.',
    ],
  },
  {
    version: '1.5',
    items: [
      'Implementare „Contribuții Speciale" pentru taskuri extra.',
      'Sistem actualizat de badge-uri.',
      'Raportare comentarii și blocare utilizatori (cerință iOS).',
      'Export PDF conform layout-ului documentelor O.S.A.C.E.',
      'Filtre pe ecranul de loguri.',
    ],
  },
  {
    version: '1.0 – 1.4',
    items: [
      'Lansare publică inițială a aplicației O.S.A.C.E.',
      'Feed de news (instagram posts basically).',
      'Sistem de loguri pentru acțiunile adminilor.',
      'Verificare legitimație studenți.',
      'Rate-limiting, notificări la evenimente noi, export date.',
      'Termeni & Condiții și Politică de Confidențialitate.',
    ],
  },
];
