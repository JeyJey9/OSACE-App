export default {
  steps: {
    welcome: {
      title: 'Welcome!',
      text: 'Let us give you a quick tour of how the app works.',
      primary: 'Get Started',
    },
    avatar: {
      title: 'Side Menu',
      text: 'Tap your profile picture to open the side menu.',
    },
    drawer_overview: {
      title: 'Main Menu',
      text: 'Here you will find your Profile, Leaderboard, Achievements, Campus Map, and Help.',
      primary: 'Next',
    },
    drawer_swipe: {
      title: 'Quick Open',
      text: 'You can also swipe right from the left edge of the screen to open the menu.',
    },
    qr_button: {
      title: 'Scan Attendance',
      text: 'When you arrive at an event, tap here to scan the QR code and check in.',
      primary: 'Got it',
    },
    tab_bar: {
      title: 'Navigation Bar',
      text: 'The bottom bar holds your main tabs: Feed, Events, My Events, and History.',
      primary: 'Next',
    },
    tab_swipe: {
      title: 'Switch Tabs',
      text: 'No need to tap the bar — just swipe left or right to switch tabs.',
    },
    finish: {
      title: 'All set! 🎉',
      text: 'You can replay this tour anytime from the side menu → App Walkthrough.',
      primary: 'Done',
    },
  },
  overlay: {
    skip: 'Skip',
    stepProgress: 'Step {current} of {total}',
    hintAvatar: 'Tap your photo',
    hintDrawerSwipe: 'Swipe from left',
    hintTabSwipe: 'Swipe left',
    fallbackNext: 'Next →',
    defaultNext: 'Next',
  },
};
