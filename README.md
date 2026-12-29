<p align="center">
  <img src="osace-mobile/src/assets/osace.png" alt="O.S.A.C.E. Logo" width="150" />
</p>

<h1 align="center">O.S.A.C.E. — Volunteer Management Platform</h1>

<p align="center">
  A full-stack ecosystem for managing volunteers, events, cloud archives, campus navigation, and community engagement within the <strong>O.S.A.C.E.</strong> student organisation.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React_Native-0.81.5-61DAFB?logo=react&logoColor=white" />
  <img src="https://img.shields.io/badge/Expo_SDK-54-000020?logo=expo&logoColor=white" />
  <img src="https://img.shields.io/badge/Node.js-Express_5-339933?logo=node.js&logoColor=white" />
  <img src="https://img.shields.io/badge/PostgreSQL-15-4169E1?logo=postgresql&logoColor=white" />
  <img src="https://img.shields.io/badge/Vue.js-3.5-4FC08D?logo=vue.js&logoColor=white" />
  <img src="https://img.shields.io/badge/Version-3.3.0-blue" />
  <img src="https://img.shields.io/badge/Platform-Android%20%7C%20iOS%20%7C%20Web-green" />
</p>

---

## 📋 Table of Contents

- [Overview](#-overview)
- [Features](#-features)
- [Architecture](#-architecture)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Development](#-development)
- [Backend Modules & Security](#-backend-modules--security)
- [Role-Based Access Control](#-role-based-access-control)
- [Gamification & Badge System](#-gamification--badge-system)
- [Background Workers](#-background-workers)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🌐 Overview

O.S.A.C.E. is a full-stack volunteer management platform built for the **Organizaţia Studenţilor din Facultatea de Automatică, Calculatoare şi Electronică (Craiova)**. It enables coordinators and administrators to create, manage, and track volunteer events, internal cloud archives, and community programs while giving volunteers a gamified bilingual mobile experience.

**Production URL:** `https://osace.ro`  
**App URL:** `https://app.osace.ro`  
**Drive URL:** `https://drive.osace.ro`  
**Android Package:** `ro.osace.app`  
**iOS Bundle ID:** `ro.osace.app`  
**App Version:** `3.3.0`

The platform consists of five modules:

| Module | Description |
|---|---|
| **`osace-mobile`** | React Native `0.81.5` (Expo SDK 54, New Architecture enabled) mobile app for Android & iOS |
| **`osace-api`** | Node.js / Express 5 REST API with PostgreSQL and automated versioned startup migrations |
| **`osace-web`** | Vue `3.5` + Vite `8` web portal (`app.osace.ro`) including live QR Projector View |
| **`osace-drive`** | Vue `3.5` + Vite `8` cloud archive, photo gallery, share links, dropzones & admin ops console (`drive.osace.ro`) |
| **`osace-map`** | CAD blueprints, Adobe Illustrator sources & vector SVG assets for campus and indoor navigation |

---

## ✨ Features

### 👤 For Volunteers
- **Bilingual UI (RO / EN)** — Full Romanian & English support across all mobile screens and bilingual PDF exports
- **Unified Activities Tab** — Browse upcoming events, meetings, and projects with live registration & attendance status badges (*Registered / Scanned / Confirmed*), **Hours Multiplier (`⚡ 2× / 3×`)** events, and direct *"View on map"* room deep-links
- **Dynamic QR Code Attendance** — Built-in TOTP QR scanner with `1× / 2× / 3×` & pinch-to-zoom, torch toggle, and continuous autofocus
- **Digital Volunteer Card** — Apple/Google Wallet-style ID card with a scannable QR code pointing to your public profile
- **Personal History & Activity Certificates** — Participation history and special contributions filtered by academic year, plus **`Generare Adeverință PDF`** export and GDPR data export
- **OSACE Points Shop (`Merch`)** — Accumulate points from volunteer hours (carrying over across academic years without deducting official volunteer hours) and redeem physical rewards with fullscreen photo zoom
- **Profile Customization & Wardrobe (`Cosmetics`)** — Equip avatar frames, static/animated/vector backgrounds, profile effects, animated titles, color themes (Light & Dark mode), and pinned showcase badges
- **OSACE Drive (Mobile & Web)** — Browse association archives & event photos, EXIF chronological photo sorting (*Oldest → Newest* / *Newest → Oldest*), fast HD photo & video previews with prefetching, folder status tags, public share links, and external upload dropzones
- **Campus & Indoor Faculty Map (Also Available Without Login)** — Decebal 107 campus masterplan, multi-wing schematic floor layouts (`A–K`), detailed A* indoor routing in wings `G · I · K` with 60fps animated directional paths & auto-fit, plus **Favorite & Recent rooms** with 1-tap navigation
- **Faculty News (`ACE UCV`)** — Official `ace.ucv.ro/media` announcements with full text, clickable inline links, search, category filters, and opt-in push notifications (disabled by default)
- **News Feed, Announcement Banners & Live Polls** — Rich announcements, single/multi-choice polls with live results, likes, comments, comment deletion, and comment reporting
- **Enhanced Leaderboard** — Fast Top 20 view (*Load more*), *Volunteer of the Month* & *Volunteer of the Year*, academic year/month/category filters, and animated profile titles
- **50+ Achievement Badges & Celebratory Haptic Toasts** — Progress bars, percentages, filters, universal golden unlock toast queue with haptic feedback, plus hidden achievements waiting to be discovered
- **Seasonal Secret Santa** — Registration, wishlist & dislikes, anonymous draw, and interactive reveal for verified volunteers
- **Partners & Sponsors** — Dedicated showcase of O.S.A.C.E. partners and sponsors with direct website links
- **Student ID Verification** — Upload your student ID card photo to verify your student status
- **Per-Account Interactive Tutorial** — Completed once per account (synced server-side) and replayable anytime from Profile settings
- **Privacy, Theme & Notifications** — Public profiles, user blocking, granular notification preferences, full Light/Dark mode, and automatic in-app update prompts

### 🔧 For Coordinators
- **Event Management & Map Integration** — Create, edit, and delete events with rich detail, **Hours Multiplier** configuration, and optional **Faculty Room Picker** linking activities straight to the indoor map
- **Dynamic QR Codes & Live Projector View** — Generate rotating TOTP QR codes on mobile or display them fullscreen via `app.osace.ro` Projector View
- **Participant & Team Management** — View participants and assign event team members with granular permissions
- **Hour Approval & Manual Assignment** — Review and approve volunteer hour requests (including auto-checkout cases) or assign hours manually
- **Special Contributions** — Submit and track special one-off volunteer contributions outside regular events
- **Tabbed Management Hubs** — Streamlined hubs for Contributions, Moderation, and Communications
- **Polls & Feed Publishing** — Publish news posts and manage live single/multi-choice polls
- **Report Moderation** — Review and moderate reported comments from volunteers
- **OSACE Drive Management** — Manage folders, status tags, public share links, and external upload dropzones

### 🛡️ For Administrators
- **Full Coordinator Access** — Everything coordinators can do, plus:
- **User & Permission Management** — View all users, change roles, and configure granular per-coordinator permissions
- **Points Shop & Merch Management** — Manage catalog items, inventory ordering, redemption orders, batches, exports, and manual point adjustments
- **Profile Cosmetics & Backgrounds** — Upload custom profile backgrounds and grant/manage frames, titles, themes, and effects
- **Announcement Banners** — Configure in-app announcement banners shown on Login and News Feed
- **Partners & Sponsors CRUD** — Add, edit, and remove partner logos and website links directly from the app
- **Badge & Secret Santa Administration** — Create/edit/delete badges and manage seasonal Secret Santa editions, settings, and draws
- **Certificate & Global Configuration** — Configure the President name used in official bilingual PDF certificates and app version settings
- **Student ID Verification & Audit Log** — Review student ID submissions and inspect the full administrative audit trail
- **OSACE Drive Admin Console (`drive.osace.ro`)** — Access permission matrix, storage analytics, system health, Drive reconciliation, activity stream, and error logs

---

## 🏗 Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                          MOBILE APP                                  │
│         React Native 0.81.5 / Expo SDK 54 (New Architecture)         │
│                                                                      │
│  ┌──────────┐  ┌──────────┐  ┌───────────────┐  ┌─────────────────┐ │
│  │ ThemeCtx │  │ AuthCtx  │  │ PermissionCtx │  │ Language/TutCtx │ │
│  └────┬─────┘  └────┬─────┘  └──────┬────────┘  └────────┬────────┘ │
│       └─────────────┴───────────────┴────────────────────┘          │
│                               ▼                                      │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │   RootStack → MainDrawer → CoreAppNavigator / MaterialTopTabs  │  │
│  └────────────────────────────┬───────────────────────────────────┘  │
│                               ▼                                      │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Auth │ Home │ Event │ Feed │ History │ Profile │ Leaderboard  │  │
│  │  BadgeCatalog │ Map │ Drive │ Merch │ Cosmetics │ Polls        │  │
│  │  FacultyNews │ Partners │ SecretSanta │ Notifications │ Admin  │  │
│  │  StudentVerification │ Tutorial │ Config                       │  │
│  └────────────────────────────┬───────────────────────────────────┘  │
└───────────────────────────────┼──────────────────────────────────────┘
                                │ HTTPS (Axios + JWT + Badge Toast Bus)
                                ▼
┌──────────────────────────────────┐   ┌───────────────────────────────┐
│      WEB PORTAL (osace-web)      │   │     DRIVE WEB (osace-drive)   │
│     Vue 3.5 + Vite 8 (app.*)     │   │    Vue 3.5 + Vite 8 (drive.*) │
│  Dashboard │ Admin │ Leaderboard │   │  Explorer │ Shares │ Dropzone │
│  Feed │ Profile │ Projector QR   │   │  Permissions │ Health │ Logs  │
└───────────────┬──────────────────┘   └───────────────┬───────────────┘
                └──────────────────┬───────────────────┘
                                   │ HTTPS
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│                           API SERVER                                 │
│                       Node.js / Express 5                            │
│                                                                      │
│  ┌──────────┐  ┌────────┐  ┌────────┐  ┌──────────┐  ┌────────────┐ │
│  │  Helmet  │  │  CORS  │  │ Multer │  │   Rate   │  │  Activity  │ │
│  │ + JWT    │  │        │  │ Upload │  │ Limiter  │  │   Logger   │ │
│  └────┬─────┘  └────────┘  └────────┘  └──────────┘  └────────────┘ │
│       ▼                                                              │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Auth & Sessions │ Events & TOTP │ Feed & Polls │ Badges & Shop│  │
│  │  Cosmetics │ Cloud Archive │ Faculty News │ Partners │ Adm Ops │  │
│  └────────────────────────────┬───────────────────────────────────┘  │
│                               │                                      │
│  ┌────────────────────────────┴───────────────────────────────────┐  │
│  │   PostgreSQL + Automated Versioned startupMigrations.js        │  │
│  │   Brevo SMTP (Nodemailer)  │  Expo Push  │  Google Drive API   │  │
│  └────────────────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Auto-Started Workers: checkoutWorker │ badgeWorker            │  │
│  │                        facultyNewsWorker │ instagramTokenSvc   │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### Navigation Hierarchy

```
App.js (Root Stack)
├── [Unauthenticated]
│   ├── LoginScreen
│   ├── RegisterScreen
│   ├── ConfirmEmailScreen
│   ├── ForgotPasswordScreen
│   ├── ResetPasswordScreen
│   └── GuestMap (MapScreen — full Campus & Indoor Map without login)
│
└── [Authenticated]
    ├── ScanScreen (QR code scanner overlay)
    └── MainDrawer (+ TutorialOverlay)
        ├── HomeTabs → CoreAppNavigator (hidden from drawer)
        │   ├── AppTabs (MaterialTopTabNavigator — floating pill tab bar)
        │   │   ├── Noutăți (News Feed, Banners & Live Polls)
        │   │   ├── Activități (Unified Events with live status badges)
        │   │   ├── Istoric (History & Special Contributions)
        │   │   └── Coordonare / Admin (role-conditional tab)
        │   │       └── ManagementNavigator (NativeStack)
        │   │           ├── AdminMenuScreen               [shared: admin + coordinator]
        │   │           ├── AdminManageEvents / EventForm / EventParticipants
        │   │           ├── Statistics / HourRequests / AssignHours
        │   │           ├── ContributionsHub / ModerationHub / CommunicationsHub
        │   │           ├── AssignContribution / ContributionRequests / ManageContributions / EditContribution
        │   │           ├── ReportedComments / StudentVerificationRequests / StudentVerification
        │   │           ├── ManagePolls / PollForm
        │   │           └── [Admin-only]
        │   │               ├── AdminUserList / UserDetails
        │   │               ├── ManageBanners / ManageBackgrounds
        │   │               ├── ManageBadges / BadgeForm
        │   │               ├── SendNotification / AuditLog
        │   │               ├── ManageSecretSanta
        │   │               └── ManageMerchHub
        │   │
        │   └── Overlay screens: EventDetail, Comments, PublicProfile,
        │                        NotificationHistory, StudentVerification
        │
        ├── Profile (ProfileStackNavigator)
        │   ├── ProfileMain (Wallet card, Cosmetics & Wardrobe)
        │   ├── EditProfile
        │   ├── DataExport (GDPR & Certificate PDF)
        │   ├── NotificationPreferences
        │   └── BlockedUsers
        ├── Leaderboard (Top 20 + Load more, animated titles)
        ├── BadgeCatalog
        ├── Map (Campus General + multi-corp G·I·K / A–F schematics)
        ├── SecretSanta (seasonal)
        ├── PointsShop (admin-enabled)
        ├── Drive (OSACE Drive mobile explorer)
        ├── FacultyNews (ACE UCV announcements)
        ├── Partners (Partners & Sponsors)
        └── Statistics / Management (hidden drawer entries)
```

---

## 🧰 Tech Stack

### Mobile (`osace-mobile`)

| Technology | Version | Purpose |
|---|---|---|
| React Native | 0.81.5 | Cross-platform mobile framework (New Architecture enabled) |
| React | 19.1.0 | UI library |
| Expo | SDK 54.0.23 | Development platform & EAS Build / Submit |
| React Navigation | 7.x | Drawer, MaterialTopTabs, NativeStack navigation |
| Axios | 1.13 | HTTP client with JWT & badge-toast interceptors |
| AsyncStorage | 2.2 | Local storage (preferences, saved/recent map rooms) |
| Expo SecureStore | 15.x | Secure token storage |
| Expo Notifications | 0.32 | Push notification handling |
| Expo Camera | 17.x | Dynamic QR code scanning |
| Expo Image Picker | 17.x | Avatar, partner logo & student ID uploads |
| Expo Document Picker | 14.x | Drive document uploads |
| Expo File System | 19.x | Local caching & downloads |
| Expo Print + Sharing | 15.x / 14.x | Bilingual PDF certificate & GDPR export |
| Expo AV | 16.x | Audio/video playback |
| Expo Blur | 15.x | Blur effects (glassmorphism UI) |
| Expo Haptics | 15.x | Haptic feedback (badge toasts, selectors) |
| Expo Web Browser | 15.x | In-app browser |
| React Native Reanimated | 4.1 | Smooth 60fps UI & route animations |
| React Native Worklets | 0.5.1 | Worklet runtime for Reanimated 4 |
| React Native Gesture Handler | 2.28 | Gestures & drawer swipe |
| `@openspacelabs/react-native-zoomable-view` | 2.4 | Pan/zoom canvas for campus & indoor maps |
| React Native SVG | 15.12 | Vector rendering (maps, frames, badges) |
| React Native QRCode SVG | 6.3 | QR code generation (Digital Volunteer Card) |
| React Native Chart Kit | 6.12 | Statistics charts |
| React Native Calendars | 1.x | Calendar views |
| React Native Draggable FlatList | 4.x | Drag-to-reorder lists |
| React Native Render HTML | 6.x | Rich HTML rendering |
| React Native WebView | 13.x | Embedded web previews |
| React Native Modal DateTime Picker | 18.x | Date/time pickers |
| React Native Device Info | 14.x | Device metadata |
| Gorhom Bottom Sheet | 5.2 | Map & details bottom sheets |
| React Native Toast Message | 2.3 | In-app & custom golden badge unlock toasts |
| NetInfo | 11.4 | Network connectivity detection |
| date-fns | 4.1 | Date formatting & manipulation |
| jwt-decode | 4.0 | Client-side JWT decoding |

### Backend (`osace-api`)

| Technology | Version | Purpose |
|---|---|---|
| Node.js + Express | 5.1 | REST API server |
| PostgreSQL (`pg`) | 8.16 | Relational database with versioned startup migrations |
| `jsonwebtoken` | 9.x | JWT authentication & versioned token revocation |
| `argon2` | 0.44 | Password hashing |
| `helmet` | 8.2 | HTTP security headers |
| `express-rate-limit` | 8.4 | Global API rate limiting |
| `googleapis` | 178.x | Google Drive API integration for OSACE Drive |
| `multer` | 2.x | Multipart uploads (avatars, posts, merch, partners, backgrounds, student IDs) |
| `nodemailer` | 9.x | Transactional emails via Brevo SMTP |
| `otplib` | 12.x | TOTP-based rotating QR attendance codes |
| `axios` | 1.13 | Server-side HTTP requests (Expo Push, ACE UCV sync) |
| `cors` / `dotenv` | 2.8 / 17.2 | CORS origin policy & environment configuration |

### Web Portal (`osace-web`)

| Technology | Version | Purpose |
|---|---|---|
| Vue.js | 3.5 | Frontend framework |
| Vite | 8.x | Build tool & dev server |
| Vue Router | 5.x | Client-side routing |
| Axios | 1.15 | HTTP client |
| Lucide Vue Next | 1.x | Icon library |
| QRCode | 1.5 | Live QR code generation (Projector View) |

### Cloud Archive Web (`osace-drive`)

| Technology | Version | Purpose |
|---|---|---|
| Vue.js | 3.5 | Frontend framework |
| Vite | 8.x | Build tool & dev server (`port 5174`) |
| Vue Router | 4.5 | Client-side routing (Explorer, Shares, Dropzones, Admin Ops) |
| Axios | 1.15 | HTTP client |
| Lucide Vue Next | 1.x | Icon library |

---

## 📁 Project Structure

```
osace-project/
├── osace-mobile/                      # React Native / Expo mobile app
│   ├── App.js                         # Root stack, providers & badge toast queue
│   ├── index.js                       # Expo/RN entry point
│   ├── app.json                       # Expo config (v3.3.0, New Arch enabled)
│   ├── eas.json                       # EAS Build & auto-submit profiles
│   └── src/
│       ├── assets/                    # App icons & static assets
│       ├── components/                # Shared UI (Header, Alerts, Banners, Modals)
│       ├── constants/                 # Theme palettes, permissions, Version.js
│       ├── i18n/                      # LanguageContext + ro/ & en/ locale modules
│       ├── navigation/                # AppTabs, CoreAppNavigator, MainDrawer, ManagementNavigator
│       ├── services/                  # Axios client (api.js) & interceptors
│       ├── utils/                     # Responsive layout & helpers
│       └── features/                  # 21 feature modules
│           ├── Admin/                 # Dashboard, Hubs, Events, Users, Badges, Merch, Polls, etc.
│           ├── Auth/                  # AuthContext, PermissionContext, Login/Register/Reset
│           ├── BadgeCatalog/          # Achievement catalog & badgeToastBus
│           ├── Config/                # Version check & remote config
│           ├── Cosmetics/             # Frames, backgrounds, effects, animated titles & themes
│           ├── Drive/                 # Mobile OSACE Drive explorer & EXIF sorting
│           ├── Event/                 # Event detail & dynamic QR scanner
│           ├── FacultyNews/           # ACE UCV announcements & opt-in alerts
│           ├── Feed/                  # News feed, banners, likes & comments
│           ├── History/               # Participation & contribution history
│           ├── Home/                  # Unified activities listing
│           ├── Leaderboard/           # Top 20 rankings & animated titles
│           ├── Map/                   # Campus overview, multi-corp schematics, A* routing & saved rooms
│           ├── Merch/                 # OSACE Points Shop
│           ├── Notifications/         # Notification history
│           ├── Partners/              # Partners & Sponsors showcase + admin CRUD
│           ├── Polls/                 # Live voting UI
│           ├── Profile/               # Profile, Wallet ID Card, PDF export, preferences
│           ├── SecretSanta/           # Seasonal Secret Santa flow
│           ├── StudentVerification/   # Student ID upload & verification
│           └── Tutorial/              # Per-account interactive app tour
│
├── osace-api/osace-api/               # Express 5 REST API
│   ├── index.js                       # Server entry, middleware, mounts & worker startup
│   └── src/
│       ├── config/                    # db.js, mailer.js, multer.js
│       ├── db/                        # startupMigrations.js (versioned schema migrations)
│       ├── middleware/                # rateLimiter.js
│       ├── services/                  # instagramTokenService.js & shared services
│       ├── utils/                     # academicYear, auditLog, authCache, errorLogger, activityLogger
│       ├── scripts/                   # checkoutWorker.js, badgeWorker.js, facultyNewsWorker.js, seed_badges.sql
│       └── features/                  # 17 route/service modules
│           ├── Admin/ (incl. adminOps)├── Archive/       ├── Auth/
│           ├── Badge/                 ├── Config/        ├── Cosmetics/
│           ├── Event/                 ├── FacultyNews/   ├── Leaderboard/
│           ├── Merch/                 ├── Notifications/ ├── Partners/
│           ├── Polls/                 ├── Posts/         ├── Profile/
│           ├── SecretSanta/           └── StudentVerification/
│
├── osace-web/                         # Vue 3 portal (app.osace.ro)
│   └── src/views/                     # AdminView, DashboardLayout, LeaderboardView, LoginView,
│                                      # NewsFeedView, ProfileView, ProjectorView, PublicProfileView
│
├── osace-drive/                       # Vue 3 cloud archive & ops console (drive.osace.ro)
│   └── src/
│       ├── components/                # Explorer modals (Preview, Share, Dropzone, Transfer, Status, Permissions)
│       └── views/                     # Explorer, Trash, PublicShare, PublicDropzone,
│                                      # AdminPermissions, AdminStorage, AdminHealth, AdminActivity, AdminErrors, Logs
│
└── osace-map/                         # CAD plans (A_B_C, D, E, F, GHIJK, Campus), .ai & SVG sources
```

---

## 🚀 Development

Access to the development environment, including source code, environment variables, and database configurations, is restricted to authorised members of the **O.S.A.C.E. IT Department**.

If you are a new developer joining the team:
1. Contact the project lead or the current IT coordinator to request repository access.
2. You will be provided with a secure onboarding document containing the required `.env` files and local database setup instructions.
3. Ensure you have Node.js (v18+), PostgreSQL (v15+), and Expo CLI installed on your machine.

---

## 🛡 Backend Modules & Security

> **Note:** Detailed API endpoint specifications, internal base URLs, and database schemas are kept strictly inside private **O.S.A.C.E. IT Department** documentation and are intentionally omitted from this public README.

### API Domain Modules

| Domain | Responsibilities | Access Scope |
|---|---|---|
| **Authentication & Sessions** | Registration, sign-in, email verification, password reset & versioned session validation | Public / Authenticated |
| **Profile & Certificates** | Profile details, avatars, push tokens, notification preferences, tutorial completion & GDPR/PDF export data | Authenticated |
| **Events & Dynamic TOTP QR** | Event lifecycle, registration, rotating QR check-in/check-out, teams & hours multipliers | Authenticated / Coordinator / Admin |
| **Feed, Polls & Faculty News** | News posts, likes, comments, comment reporting, live single/multi-choice polls & synced ACE UCV announcements | Authenticated / Verified / Manager |
| **Gamification, Shop & Cosmetics** | Badge catalog & progress, celebratory unlock queue, Points Shop orders/batches, cosmetics wardrobe & Secret Santa | Authenticated / Verified / Admin |
| **Cloud Archive (`OSACE Drive`)** | Folder hierarchy, permissions, status tags, direct uploads, EXIF photo sorting, public share links & dropzones | Authenticated / Manager / Admin |
| **Administration & Telemetry** | Role & permission management, hour approvals, special contributions, student ID verification, partners, audit trails & ops health | Coordinator / Admin |

### Security & Persistence Highlights

- **Password & Session Security:** `Argon2` password hashing paired with `HS256` JWTs and server-side `token_version` invalidation
- **Transport & Request Hardening:** `Helmet` security headers, strict `CORS` origin allowlisting, and global `express-rate-limit` throttling
- **Isolated File Storage:** Private handling for sensitive uploads (`dotfiles: 'deny'`, non-public student verification documents)
- **Access Control & Auditing:** Tiered role and permission checks (`user` / `coordonator` / `admin`) backed by immutable administrative audit trails
- **Relational Persistence:** PostgreSQL database structured across accounts, events, community, gamification, shop, cloud archive, and operations domains, kept up to date via automated versioned startup migrations

---

## 🔐 Role-Based Access Control

The platform uses a three-tier role system with a hybrid permission model:

```
┌──────────────────────────────────────────────┐
│                   ADMIN                       │
│  Full unrestricted access to everything       │
├──────────────────────────────────────────────┤
│               COORDONATOR                     │
│  Access based on:                             │
│  • Global permissions (set by admin)          │
│  • Event-level permissions (creator/team)     │
├──────────────────────────────────────────────┤
│                   USER                        │
│  Standard volunteer access                    │
│  View events, register, check-in, view feed   │
└──────────────────────────────────────────────┘
```

### Global Permissions (Assigned to Coordinators)

| Key | Description |
|---|---|
| `CAN_CREATE_EVENTS` | Create new events |
| `CAN_EDIT_EVENTS` | Edit any event |
| `CAN_DELETE_EVENTS` | Delete any event |
| `CAN_SCAN_QR_ANYWHERE` | Scan QR codes for any event |
| `CAN_MANAGE_PARTICIPANTS` | Manage participants on any event |
| `CAN_MANAGE_EVENT_TEAMS` | Manage event teams |

---

## 🏆 Gamification & Badge System

The platform features **50+ achievement badges** across multiple categories (event & hour milestones, category-specific progress, streaks, time-based, weekly/monthly goals, social engagement, profile actions, anniversary & leaderboard awards, plus hidden achievements), paired with a universal golden unlock toast queue and haptic feedback whenever a new badge is earned.

---

## ⚙ Background Workers

All workers start automatically with `index.js`:

| Worker | Purpose |
|---|---|
| **`checkoutWorker.js`** | Runs every 30 minutes to auto-checkout volunteers who forgot to scan out 48+ hours after an event ended and opens a manual hour-review request for coordinators |
| **`badgeWorker.js`** | Awards scheduled/time-based badges (membership anniversaries and Sunday leaderboard leader) |
| **`facultyNewsWorker.js`** | Periodically syncs new announcements from `ace.ucv.ro/media` and sends opt-in push notifications |
| **`instagramTokenService.js`** | Handles background refresh of the Instagram access token |

---

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

Copyright (c) 2026 O.S.A.C.E. - Organizaţia Studenţilor din Facultatea de Automatică, Calculatoare şi Electronică
Developed and authored by Rece George Cătălin.
All Rights Reserved.

This source code is public strictly for educational and portfolio purposes.
Copying, modifying, distributing, or using this code or any part of it commercially (including publishing on app stores) is not permitted without the explicit, written consent of the author.

---

<p align="center">
  Built with ❤️ by the <strong>O.S.A.C.E.</strong> team
</p>
