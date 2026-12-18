// src/router/index.js
import { createRouter, createWebHistory } from 'vue-router';
import { useAuth } from '../stores/auth';
import LoginView from '../views/LoginView.vue';
import ExplorerView from '../views/ExplorerView.vue';
import LogsView from '../views/LogsView.vue';
import TrashView from '../views/TrashView.vue';
import AdminPermissionsView from '../views/AdminPermissionsView.vue';
import AdminErrorsView from '../views/AdminErrorsView.vue';
import AdminHealthView from '../views/AdminHealthView.vue';
import AdminStorageView from '../views/AdminStorageView.vue';
import AdminActivityView from '../views/AdminActivityView.vue';
import PublicShareView from '../views/PublicShareView.vue';
import PublicDropzoneView from '../views/PublicDropzoneView.vue';

const routes = [
  {
    path: '/share/:token',
    name: 'public-share',
    component: PublicShareView,
    meta: { public: true },
  },
  {
    path: '/drop/:token',
    name: 'public-dropzone',
    component: PublicDropzoneView,
    meta: { public: true },
  },
  {
    path: '/login',
    name: 'login',
    component: LoginView,
    meta: { guestOnly: true },
  },
  {
    path: '/',
    name: 'root-explorer',
    component: ExplorerView,
    meta: { requiresAuth: true },
  },
  {
    path: '/folder/:id',
    name: 'folder-explorer',
    component: ExplorerView,
    meta: { requiresAuth: true },
  },
  {
    path: '/trash',
    name: 'trash',
    component: TrashView,
    meta: { requiresAuth: true, requiresManager: true },
  },
  {
    path: '/logs',
    name: 'audit-logs',
    component: LogsView,
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/admin/permissions',
    name: 'admin-permissions',
    component: AdminPermissionsView,
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/admin/errors',
    name: 'admin-errors',
    component: AdminErrorsView,
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/admin/health',
    name: 'admin-health',
    component: AdminHealthView,
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/admin/storage',
    name: 'admin-storage',
    component: AdminStorageView,
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/admin/activity',
    name: 'admin-activity',
    component: AdminActivityView,
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach(async (to, from, next) => {
  const token = localStorage.getItem('userToken');
  const { user, isAdmin, isManager, fetchMe } = useAuth();

  if (to.meta.public) {
    return next();
  }

  if (to.meta.requiresAuth && !token) {
    return next({ name: 'login' });
  }

  if (to.meta.guestOnly && token) {
    return next({ name: 'root-explorer' });
  }

  if (token) {
    try {
      await fetchMe();
    } catch {
      if (!localStorage.getItem('userToken')) {
        return next({ name: 'login' });
      }
    }
  }

  if (to.meta.requiresAdmin && !isAdmin.value) {
    return next({ name: 'root-explorer' });
  }

  if (to.meta.requiresManager && !isManager.value && !user.value?.role) {
    return next({ name: 'root-explorer' });
  }

  if (to.meta.requiresManager && !isManager.value) {
    return next({ name: 'root-explorer' });
  }

  next();
});

export default router;
