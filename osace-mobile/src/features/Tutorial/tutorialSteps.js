// src/features/Tutorial/tutorialSteps.js
import { tStatic } from '../../i18n/LanguageContext';

export function getTutorialSteps(t = tStatic) {
  return [
    // Pasul 0: Bun venit
    {
      id: 'welcome',
      title: t('tutorial.steps.welcome.title'),
      text: t('tutorial.steps.welcome.text'),
      target: null,
      isInteractive: false,
      primaryButtonText: t('tutorial.steps.welcome.primary'),
      showSkip: true,
    },

    // Pasul 1: Avatar (deschidere meniu lateral)
    {
      id: 'avatar',
      title: t('tutorial.steps.avatar.title'),
      text: t('tutorial.steps.avatar.text'),
      target: 'avatar',
      targetShape: 'circle',
      isInteractive: true,
      advanceOn: 'targetTap',
      showSkip: true,
      fallbackTimeoutMs: 4000,
    },

    // Pasul 2: Meniu deschis
    {
      id: 'drawer_overview',
      title: t('tutorial.steps.drawer_overview.title'),
      text: t('tutorial.steps.drawer_overview.text'),
      target: null,
      isInteractive: false,
      primaryButtonText: t('tutorial.steps.drawer_overview.primary'),
      showSkip: true,
    },

    // Pasul 3: Swipe din marginea stângă
    {
      id: 'drawer_swipe',
      title: t('tutorial.steps.drawer_swipe.title'),
      text: t('tutorial.steps.drawer_swipe.text'),
      target: null,
      gesture: 'fromLeftEdge',
      isInteractive: true,
      advanceOn: 'drawerOpen',
      showSkip: true,
      fallbackTimeoutMs: 4000,
    },

    // Pasul 4: Butonul QR
    {
      id: 'qr_button',
      title: t('tutorial.steps.qr_button.title'),
      text: t('tutorial.steps.qr_button.text'),
      target: 'qr',
      targetShape: 'circle',
      isInteractive: false,
      primaryButtonText: t('tutorial.steps.qr_button.primary'),
      showSkip: true,
    },

    // Pasul 5: Bara de navigare
    {
      id: 'tab_bar',
      title: t('tutorial.steps.tab_bar.title'),
      text: t('tutorial.steps.tab_bar.text'),
      target: 'tabBar',
      targetShape: 'rect',
      isInteractive: false,
      primaryButtonText: t('tutorial.steps.tab_bar.primary'),
      showSkip: true,
    },

    // Pasul 6: Swipe între taburi
    {
      id: 'tab_swipe',
      title: t('tutorial.steps.tab_swipe.title'),
      text: t('tutorial.steps.tab_swipe.text'),
      target: null,
      gesture: 'horizontal',
      isInteractive: true,
      advanceOn: 'tabSwipe',
      showSkip: true,
      fallbackTimeoutMs: 4000,
    },

    // Pasul 7: Final
    {
      id: 'finish',
      title: t('tutorial.steps.finish.title'),
      text: t('tutorial.steps.finish.text'),
      target: null,
      isInteractive: false,
      primaryButtonText: t('tutorial.steps.finish.primary'),
      showSkip: false,
    },
  ];
}

export const TUTORIAL_STEPS = getTutorialSteps(tStatic);
