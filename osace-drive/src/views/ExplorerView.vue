<template>
  <AppShell
    ref="shellRef"
    :active-root-folder-id="activeRootFolderId"
    @search="handleSearch"
    @folders-reordered="handleSidebarFoldersReordered"
    @drop-documents="handleDropDocumentsToFolder"
  >
    <div
      class="explorer-drop-root"
      @dragenter.prevent="onDragEnter"
      @dragover.prevent="onDragOver"
      @dragleave.prevent="onDragLeave"
      @drop.prevent="onDropFiles"
    >
      <!-- Full-page Drag & Drop Overlay -->
      <div v-if="isPageDragging && canUploadHere" class="dnd-overlay animate-fade-in">
        <div class="dnd-card">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"></path>
            <path d="M12 12v9"></path>
            <path d="m16 16-4-4-4 4"></path>
          </svg>
          <h3>Eliberează pentru a încărca</h3>
          <p>Fișierele vor fi adăugate în <strong>{{ currentFolder ? currentFolder.name : 'Rădăcina Arhivei' }}</strong></p>
        </div>
      </div>

      <!-- Verification Notice for Unverified Accounts -->
      <div v-if="!isVerified" class="unverified-banner panel animate-fade-in">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <span>
          Contul tău nu este încă verificat ca student O.S.A.C.E. Poți accesa doar folderele la care ai primit permisiune explicită de la un administrator.
        </span>
      </div>

      <!-- Breadcrumbs & Action Toolbar -->
      <div class="main-header-toolbar">
        <Breadcrumbs :path-crumbs="breadcrumbsList" />

        <div class="toolbar-actions">
          <button
            v-if="canCreateSubfolder"
            class="btn btn-secondary btn-sm"
            @click="showNewFolderModal = true"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              <line x1="12" y1="11" x2="12" y2="17"></line>
              <line x1="9" y1="14" x2="15" y2="14"></line>
            </svg>
            <span>Folder Nou</span>
          </button>

          <button
            v-if="canUploadHere"
            class="btn btn-primary btn-sm"
            @click="droppedFiles = []; showUploadModal = true"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="17 8 12 3 7 8"></polyline>
              <line x1="12" y1="3" x2="12" y2="15"></line>
            </svg>
            <span>Încarcă Document</span>
          </button>
        </div>
      </div>

      <!-- Folder Hero Header -->
      <div
        v-if="!isLoading && !loadError && !isRoot && currentFolder && !searchQuery"
        class="folder-hero panel animate-fade-in"
        :style="
          currentFolderStatusMeta
            ? {
                background: currentFolderStatusMeta.cardBg,
                borderColor: currentFolderStatusMeta.cardBorder,
                borderLeft: `4px solid ${currentFolderStatusMeta.color}`,
              }
            : undefined
        "
      >
        <div class="hero-left">
          <div
            class="hero-icon"
            :style="
              currentFolderStatusMeta
                ? {
                    background: currentFolderStatusMeta.iconBg,
                    borderColor: currentFolderStatusMeta.cardBorder,
                    color: currentFolderStatusMeta.color,
                  }
                : undefined
            "
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2z"/>
            </svg>
          </div>
          <div class="hero-meta">
            <div class="hero-title-row">
              <h2 class="hero-title">{{ currentFolder.name }}</h2>
              <button
                v-if="currentFolderStatusMeta"
                type="button"
                class="hero-status-pill"
                :class="{ 'is-clickable': canChangeCurrentFolderStatus }"
                :style="{
                  background: currentFolderStatusMeta.bg,
                  borderColor: currentFolderStatusMeta.border,
                  color: currentFolderStatusMeta.textColor,
                }"
                :title="canChangeCurrentFolderStatus ? 'Schimbă statusul directorului' : `Status: ${currentFolderStatusMeta.label}`"
                @click="canChangeCurrentFolderStatus && (statusFolder = currentFolder)"
              >
                <span
                  class="hero-status-dot"
                  :style="{
                    background: currentFolderStatusMeta.color,
                    boxShadow: `0 0 8px ${currentFolderStatusMeta.color}`,
                  }"
                ></span>
                <span>{{ currentFolderStatusMeta.label }}</span>
              </button>
              <button
                v-else-if="canChangeCurrentFolderStatus"
                type="button"
                class="hero-status-pill hero-status-empty is-clickable"
                title="Adaugă un status acestui director"
                @click="statusFolder = currentFolder"
              >
                <span>+ Status</span>
              </button>
              <span class="badge" :class="accessBadgeClass(currentFolder.effective_access_mode || currentFolder.access_mode)">
                {{ formatAccessMode(currentFolder.effective_access_mode || currentFolder.access_mode) }}
              </span>
              <span v-if="currentFolder.department_id" class="badge badge-department">{{ currentFolder.department_id }}</span>
            </div>
            <span class="hero-stats">{{ currentFolderCounts }}</span>
          </div>
        </div>

        <div class="hero-actions" v-if="canCopyItems || canMoveCurrentFolder || effectivePermissions?.canManage || isAdmin">
          <button
            v-if="canCopyItems"
            class="btn btn-secondary btn-sm"
            @click="openTransferModal({ mode: 'copy', folders: [currentFolder], documents: [], canMove: canMoveCurrentFolder })"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
            <span>Copiază</span>
          </button>
          <button
            v-if="canMoveCurrentFolder"
            class="btn btn-secondary btn-sm"
            @click="openTransferModal({ mode: 'move', folders: [currentFolder], documents: [], canMove: true })"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              <path d="M12 11l3 3-3 3"></path>
              <path d="M9 14h6"></path>
            </svg>
            <span>Mută</span>
          </button>
          <button
            v-if="(effectivePermissions?.canEdit || effectivePermissions?.canManage || isAdmin) && (currentFolder.category !== 'financial' || isAdmin)"
            class="btn btn-secondary btn-sm"
            title="Generează un link de upload extern fără cont pentru acest folder"
            @click="dropzoneFolder = currentFolder"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="17 8 12 3 7 8"></polyline>
              <line x1="12" y1="3" x2="12" y2="15"></line>
            </svg>
            <span>Dropzone</span>
          </button>
          <button
            v-if="(effectivePermissions?.canManage || isAdmin) && (currentFolder.category !== 'financial' || isAdmin)"
            class="btn btn-secondary btn-sm"
            @click="openShareModal('folder', currentFolder)"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="18" cy="5" r="3"></circle>
              <circle cx="6" cy="12" r="3"></circle>
              <circle cx="18" cy="19" r="3"></circle>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
            </svg>
            <span>Partajează</span>
          </button>
          <button v-if="effectivePermissions?.canManage || isAdmin" class="btn btn-secondary btn-sm" @click="permissionsFolder = currentFolder">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
            </svg>
            <span>Permisiuni</span>
          </button>
          <button v-if="effectivePermissions?.canManage || isAdmin" class="btn btn-secondary btn-sm" @click="editingFolder = currentFolder">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
            <span>Editează</span>
          </button>
        </div>
      </div>

      <!-- Search Active Banner -->
      <div v-if="searchQuery" class="search-banner panel animate-fade-in">
        <span>Rezultate căutare pentru: <strong>"{{ searchQuery }}"</strong> ({{ searchResults.length }} găsite)</span>
        <button class="btn btn-ghost btn-sm" @click="clearSearch">Resetează căutarea</button>
      </div>

      <!-- Error state -->
      <div v-if="loadError" class="empty-placeholder panel">
        <h4>Acces restricționat sau eroare la încărcare</h4>
        <p>{{ loadError }}</p>
        <router-link v-if="!isRoot" to="/" class="btn btn-secondary btn-sm">Înapoi la Rădăcină</router-link>
      </div>

      <!-- Skeleton Loading State -->
      <div v-else-if="isLoading" class="skeleton-wrap">
        <div class="folders-grid">
          <div v-for="n in 4" :key="'sf' + n" class="skeleton-folder"></div>
        </div>
        <div class="documents-list">
          <div v-for="n in 5" :key="'sd' + n" class="skeleton-row"></div>
        </div>
      </div>

      <!-- Main Content -->
      <div v-else class="content-scrollable">
        <!-- Subfolders Section (Normal Mode) -->
        <div v-if="!searchQuery && folders.length > 0" class="section-block">
          <div class="section-head section-head-between">
            <div class="section-head-left">
              <label v-if="hasSelectableFolders" class="select-all-label" title="Selectează toate directoarele">
                <input
                  type="checkbox"
                  :checked="allFoldersSelected"
                  @change="toggleSelectAllFolders"
                />
                <span>{{ isRoot ? 'Directoare' : 'Subdirectoare' }}</span>
              </label>
              <span v-else class="section-title">{{ isRoot ? 'Directoare' : 'Subdirectoare' }}</span>
              <span class="section-count">{{ displayedFolders.length }}</span>

              <div v-if="hasAnyFolderStatus" class="type-pills folder-status-filters">
                <button
                  type="button"
                  class="type-pill"
                  :class="{ active: folderStatusFilter === 'all' }"
                  @click="folderStatusFilter = 'all'"
                >
                  Toate
                </button>
                <button
                  v-for="opt in FOLDER_STATUS_OPTIONS"
                  :key="opt.key"
                  type="button"
                  class="type-pill status-filter-pill"
                  :class="{ active: folderStatusFilter === opt.key }"
                  :style="folderStatusFilter === opt.key ? { background: opt.bg, borderColor: opt.border, color: opt.textColor } : {}"
                  @click="folderStatusFilter = opt.key"
                >
                  <span class="filter-dot" :style="{ background: opt.color }"></span>
                  <span>{{ opt.label }}</span>
                </button>
              </div>
            </div>
            <div v-if="canReorderFolders && folderStatusFilter === 'all'" class="section-head-right">
              <span class="reorder-hint">Trage pentru a reordona</span>
              <button
                type="button"
                class="btn btn-ghost btn-sm sort-az-btn"
                :disabled="isSavingOrder"
                title="Resetează și ordonează alfabetic (A–Z)"
                @click="sortFoldersAlphabetically"
              >
                Sortare A–Z
              </button>
            </div>
          </div>
          <div v-if="displayedFolders.length === 0" class="empty-placeholder panel">
            <h4>Niciun director cu acest status</h4>
            <p>Schimbă filtrul de status pentru a vedea celelalte directoare.</p>
            <button class="btn btn-secondary btn-sm" @click="folderStatusFilter = 'all'">Arată toate</button>
          </div>
          <TransitionGroup v-else name="folder-move" tag="div" class="folders-grid">
            <FolderCard
              v-for="folder in displayedFolders"
              :key="folder.id"
              :folder="folder"
              :selectable="canSelectFolder(folder)"
              :selected="selectedFolderIds.includes(folder.id)"
              :can-edit="Boolean(folder.effectivePermissions?.canManage || isAdmin)"
              :can-change-status="canChangeFolderStatus(folder)"
              :can-move="canMoveFolder(folder)"
              :can-copy="canCopyItems"
              :draggable="canReorderFolders && folderStatusFilter === 'all'"
              :is-dragging="draggingFolderId === folder.id"
              :is-drag-over="dragOverFolderId === folder.id && draggingFolderId !== folder.id"
              :is-file-drop-target="docDropFolderId === folder.id"
              @open="openFolder(folder)"
              @edit="editingFolder = folder"
              @status="statusFolder = folder"
              @move="openTransferModal({ mode: 'move', folders: [folder], documents: [], canMove: true })"
              @copy="openTransferModal({ mode: 'copy', folders: [folder], documents: [], canMove: canMoveFolder(folder) })"
              @toggle-select="toggleFolderSelection"
              @dragstart="onFolderDragStart($event, folder)"
              @dragover.prevent="onFolderDragOver($event, folder)"
              @dragleave="onFolderDragLeave(folder)"
              @drop.prevent.stop="onFolderDrop($event, folder)"
              @dragend="onFolderDragEnd"
            />
          </TransitionGroup>
        </div>

        <!-- Documents Toolbar + List/Grid -->
        <div v-if="rawDocumentsList.length > 0" class="section-block">
          <div class="docs-controls-bar">
            <div class="docs-controls-left">
              <label v-if="hasSelectableDocs" class="select-all-label" title="Selectează toate documentele">
                <input
                  type="checkbox"
                  :checked="allDisplayedSelected"
                  @change="toggleSelectAll"
                />
                <span>{{ searchQuery ? 'Rezultate' : 'Fișiere & Documente' }}</span>
              </label>
              <span v-else class="section-title">{{ searchQuery ? 'Rezultate' : 'Fișiere & Documente' }}</span>
              <span class="section-count">{{ displayedDocuments.length }}</span>

              <div class="type-pills">
                <button
                  v-for="pill in typePills"
                  :key="pill.key"
                  type="button"
                  class="type-pill"
                  :class="{ active: typeFilter === pill.key }"
                  @click="typeFilter = pill.key"
                >
                  {{ pill.label }}
                </button>
              </div>
            </div>

            <div class="docs-controls-right">
              <select v-model="sortBy" class="input-control sort-select" aria-label="Sortare documente">
                <option value="newest">Cele mai noi (upload)</option>
                <option value="captured_asc">Cronologic — data pozei (Vechi → Noi)</option>
                <option value="captured_desc">Cronologic — data pozei (Noi → Vechi)</option>
                <option value="name_asc">Nume (A–Z)</option>
                <option value="size_desc">Dimensiune (Desc)</option>
                <option value="type">Tip fișier</option>
              </select>

              <div class="view-toggle">
                <button
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon-only"
                  :class="{ 'is-view-active': viewMode === 'list' }"
                  title="Vizualizare Listă"
                  @click="setViewMode('list')"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="8" y1="6" x2="21" y2="6"></line>
                    <line x1="8" y1="12" x2="21" y2="12"></line>
                    <line x1="8" y1="18" x2="21" y2="18"></line>
                    <line x1="3" y1="6" x2="3.01" y2="6"></line>
                    <line x1="3" y1="12" x2="3.01" y2="12"></line>
                    <line x1="3" y1="18" x2="3.01" y2="18"></line>
                  </svg>
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon-only"
                  :class="{ 'is-view-active': viewMode === 'grid' }"
                  title="Vizualizare Grid"
                  @click="setViewMode('grid')"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="3" y="3" width="7" height="7"></rect>
                    <rect x="14" y="3" width="7" height="7"></rect>
                    <rect x="14" y="14" width="7" height="7"></rect>
                    <rect x="3" y="14" width="7" height="7"></rect>
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <div v-if="displayedDocuments.length === 0" class="empty-placeholder panel">
            <h4>Niciun fișier pentru filtrul selectat</h4>
            <p>Schimbă filtrul de tip pentru a vedea celelalte documente.</p>
            <button class="btn btn-secondary btn-sm" @click="typeFilter = 'all'">Arată toate</button>
          </div>

          <div v-else :class="viewMode === 'grid' ? 'documents-grid' : 'documents-list'">
            <DocumentItem
              v-for="doc in displayedDocuments"
              :key="doc.id"
              :doc="doc"
              :view-mode="viewMode"
              :selectable="canSelectDoc(doc)"
              :selected="selectedDocIds.includes(doc.id)"
              :thumbnail-url="thumbnailUrls[doc.id] || ''"
              :can-share="(searchQuery ? canEditSearchDoc(doc) : canEditDocument(doc)) && (doc.category !== 'financial' || isAdmin)"
              :draggable-doc="searchQuery ? canEditSearchDoc(doc) : canEditDocument(doc)"
              :can-edit="searchQuery ? canEditSearchDoc(doc) : canEditDocument(doc)"
              :can-move="searchQuery ? canEditSearchDoc(doc) : canEditDocument(doc)"
              :can-copy="canCopyItems"
              :can-delete="searchQuery ? canDeleteSearchDoc(doc) : canDeleteDocument(doc)"
              @toggle-select="toggleDocSelection"
              @preview="previewDocument(doc)"
              @inspect="inspectDocument(doc)"
              @share="openShareModal('document', doc)"
              @edit="editingDoc = doc"
              @move="openTransferModal({ mode: 'move', folders: [], documents: [doc], canMove: true })"
              @copy="openTransferModal({ mode: 'copy', folders: [], documents: [doc], canMove: searchQuery ? canEditSearchDoc(doc) : canEditDocument(doc) })"
              @delete="deleteDocument(doc)"
              @doc-drag-start="onDocDragStart"
              @doc-drag-end="onDocDragEnd"
            />
          </div>
        </div>

        <!-- Empty State (no search results OR completely empty folder) -->
        <div
          v-if="(searchQuery && searchResults.length === 0) || (!searchQuery && folders.length === 0 && documents.length === 0)"
          class="empty-placeholder panel"
        >
          <svg class="empty-svg" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"></path>
          </svg>
          <h4 v-if="searchQuery">Niciun document găsit</h4>
          <h4 v-else-if="isRoot">Niciun director disponibil</h4>
          <h4 v-else>Acest director este gol</h4>

          <p v-if="searchQuery">Încearcă un alt cuvânt cheie sau verifică ortografia.</p>
          <p v-else-if="isRoot && !isVerified">Momentan nu ai acces la niciun folder. Solicită verificarea contului sau acces explicit din partea Board-ului.</p>
          <p v-else-if="isRoot">Nu există încă directoare create.</p>
          <p v-else>Trage fișiere aici sau folosește butoanele de mai jos pentru a popula folderul.</p>

          <div class="empty-actions" v-if="!searchQuery && (canUploadHere || canCreateSubfolder)">
            <button v-if="canCreateSubfolder" class="btn btn-secondary" @click="showNewFolderModal = true">
              Creează Director
            </button>
            <button v-if="canUploadHere" class="btn btn-primary" @click="droppedFiles = []; showUploadModal = true">
              Încarcă Document
            </button>
          </div>
        </div>
      </div>

      <!-- Floating Batch Action Bar -->
      <div v-if="totalSelectedCount > 0" class="batch-bar panel animate-fade-in">
        <span class="batch-count"><strong>{{ totalSelectedCount }}</strong> selectate</span>
        <div class="batch-actions">
          <button
            v-if="selectedDocIds.length > 0 && selectedFolderIds.length === 0"
            class="btn btn-secondary btn-sm"
            @click="handleBatchDownloadZip"
            :disabled="isBatchBusy"
          >
            Descarcă (.zip)
          </button>
          <button
            v-if="canCopyItems"
            class="btn btn-secondary btn-sm"
            @click="openBatchTransferModal('copy')"
            :disabled="isBatchBusy"
          >
            Copiază în...
          </button>
          <button
            v-if="canMoveSelected"
            class="btn btn-secondary btn-sm"
            @click="openBatchTransferModal('move')"
            :disabled="isBatchBusy"
          >
            Mută în...
          </button>
          <button
            v-if="canDeleteSelected"
            class="btn btn-danger btn-sm"
            @click="handleBatchDelete"
            :disabled="isBatchBusy"
          >
            {{ isBatchBusy ? 'Se procesează...' : 'Șterge selectate' }}
          </button>
          <button class="btn btn-ghost btn-sm" @click="clearSelection" :disabled="isBatchBusy">
            Anulează
          </button>
        </div>
      </div>

      <!-- Unified Move / Copy Modal (Single & Bulk, Folders & Documents) -->
      <TransferModal
        v-if="transferState"
        :mode="transferState.mode"
        :folders="transferState.folders"
        :documents="transferState.documents"
        :current-folder-id="currentFolderId"
        :can-move="transferState.canMove"
        :allow-root="allowRootForTransfer(transferState.folders.length > 0)"
        @close="transferState = null"
        @transferred="handleTransferred"
      />

      <!-- Modals -->
      <UploadModal
        v-if="showUploadModal"
        :folder-id="currentFolderId"
        :initial-files="droppedFiles"
        @close="closeUploadModal"
        @uploaded="handleDocumentUploaded"
      />

      <NewFolderModal
        v-if="showNewFolderModal"
        :parent-id="currentFolderId"
        :default-access-mode="currentFolder?.effective_access_mode || currentFolder?.access_mode || 'verified_members'"
        @close="showNewFolderModal = false"
        @created="handleFolderCreated"
      />

      <EditFolderModal
        v-if="editingFolder"
        :folder="editingFolder"
        @close="editingFolder = null"
        @updated="handleFolderUpdated"
        @deleted="handleFolderDeleted"
        @permissions="folder => { editingFolder = null; permissionsFolder = folder; }"
      />

      <EditDocumentModal
        v-if="editingDoc"
        :doc="editingDoc"
        :folders-list="folders"
        @close="editingDoc = null"
        @updated="handleDocumentUpdated"
      />

      <DocumentDetailsModal
        v-if="inspectedDoc"
        :doc="inspectedDoc"
        :can-upload="canUploadHere"
        :can-edit="canEditDocument(inspectedDoc)"
        @close="inspectedDoc = null"
        @edit="doc => { inspectedDoc = null; editingDoc = doc; }"
        @updated="handleDocumentUpdated"
      />

      <DocumentPreviewModal
        v-if="previewingDoc"
        :doc="previewingDoc"
        :items="displayedDocuments"
        @select="doc => (previewingDoc = doc)"
        @close="previewingDoc = null"
      />

      <ShareModal
        v-if="shareTarget"
        :target-type="shareTarget.type"
        :target="shareTarget.item"
        @close="shareTarget = null"
      />

      <FolderPermissionsModal
        v-if="permissionsFolder"
        :folder="permissionsFolder"
        @close="permissionsFolder = null"
        @updated="loadData"
      />

      <FolderStatusModal
        v-if="statusFolder"
        :folder="statusFolder"
        @close="statusFolder = null"
        @updated="handleFolderUpdated"
      />

      <DropzoneModal
        v-if="dropzoneFolder"
        :folder="dropzoneFolder"
        @close="dropzoneFolder = null"
      />
    </div>
  </AppShell>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppShell from '../components/AppShell.vue';
import Breadcrumbs from '../components/Breadcrumbs.vue';
import FolderCard from '../components/FolderCard.vue';
import TransferModal from '../components/TransferModal.vue';
import DocumentItem from '../components/DocumentItem.vue';
import UploadModal from '../components/UploadModal.vue';
import NewFolderModal from '../components/NewFolderModal.vue';
import EditFolderModal from '../components/EditFolderModal.vue';
import EditDocumentModal from '../components/EditDocumentModal.vue';
import DocumentDetailsModal from '../components/DocumentDetailsModal.vue';
import DocumentPreviewModal from '../components/DocumentPreviewModal.vue';
import FolderPermissionsModal from '../components/FolderPermissionsModal.vue';
import FolderStatusModal from '../components/FolderStatusModal.vue';
import DropzoneModal from '../components/DropzoneModal.vue';
import ShareModal from '../components/ShareModal.vue';
import api from '../services/api';
import { useAuth } from '../stores/auth';
import { showToast } from '../stores/toast';
import { downloadDocumentsAsZip, formatBytes, readDroppedFilesWithPaths } from '../utils/formatters';
import { FOLDER_STATUS_OPTIONS, getFolderStatusMeta } from '../utils/folderStatus';

const route = useRoute();
const router = useRouter();
const { user, isAdmin, isManager, isVerified, rootPermissions, hasGlobalPerm } = useAuth();

const shellRef = ref(null);
const isLoading = ref(true);
const loadError = ref('');
const folders = ref([]);
const documents = ref([]);
const currentFolder = ref(null);
const breadcrumbs = ref([]);
const effectivePermissions = ref(null);

const searchQuery = ref('');
const searchResults = ref([]);

const typeFilter = ref('all');
const folderStatusFilter = ref('all');
const sortBy = ref('newest');
const viewMode = ref(localStorage.getItem('driveViewMode') === 'grid' ? 'grid' : 'list');

const typePills = [
  { key: 'all', label: 'Toate' },
  { key: 'pdf', label: 'PDF' },
  { key: 'image', label: 'Imagini' },
  { key: 'video', label: 'Video' },
  { key: 'audio', label: 'Audio' },
  { key: 'design', label: 'Design/RAW' },
  { key: 'office', label: 'Office' },
  { key: 'archive', label: 'Arhive' },
];

const isPageDragging = ref(false);
let dragCounter = 0;
const droppedFiles = ref([]);
let uploadedInSubfolderRefresh = false;

const draggingFolderId = ref(null);
const dragOverFolderId = ref(null);
const draggingDocIds = ref([]);
const docDropFolderId = ref(null);
const isSavingOrder = ref(false);
let preDragFolders = null;
let folderDragSubmitted = false;
let justFinishedDrag = false;

const canReorderFolders = computed(
  () => !searchQuery.value && folders.value.length > 1 && (isAdmin.value || Boolean(effectivePermissions.value?.canManage))
);

const selectedFolderIds = ref([]);
const selectedDocIds = ref([]);
const transferState = ref(null); // { mode: 'move'|'copy', folders: [], documents: [], canMove: boolean }
const isBatchBusy = ref(false);

const thumbnailUrls = ref({});

const showUploadModal = ref(false);
const showNewFolderModal = ref(false);
const editingFolder = ref(null);
const editingDoc = ref(null);
const inspectedDoc = ref(null);
const previewingDoc = ref(null);
const permissionsFolder = ref(null);
const statusFolder = ref(null);
const dropzoneFolder = ref(null);
const shareTarget = ref(null);

const currentFolderId = computed(() => (route.params.id ? parseInt(route.params.id, 10) : null));
const isRoot = computed(() => !currentFolderId.value);
const activeRootFolderId = computed(() => breadcrumbs.value[0]?.id || currentFolderId.value);

const breadcrumbsList = computed(() => {
  if (!currentFolder.value) return [];
  if (breadcrumbs.value.length > 0) return breadcrumbs.value;
  return [{ id: currentFolder.value.id, name: currentFolder.value.name }];
});

const currentFolderCounts = computed(() => {
  const fCount = folders.value.length;
  const dCount = documents.value.length;
  const parts = [];
  if (fCount > 0) parts.push(`${fCount} ${fCount === 1 ? 'subdirector' : 'subdirectoare'}`);
  if (dCount > 0) parts.push(`${dCount} ${dCount === 1 ? 'fișier' : 'fișiere'}`);
  return parts.length > 0 ? parts.join(' • ') : 'Director gol';
});

const canUploadHere = computed(() => {
  if (isAdmin.value) return true;
  return Boolean(effectivePermissions.value?.canUpload);
});

const canCreateSubfolder = computed(() => {
  if (isAdmin.value) return true;
  if (isRoot.value) return Boolean(effectivePermissions.value?.canManage);
  return Boolean(
    effectivePermissions.value?.canManage ||
      (isManager.value && effectivePermissions.value?.canUpload)
  );
});

const canCopyItems = computed(() => {
  if (isAdmin.value || isManager.value) return true;
  if (hasGlobalPerm('CAN_UPLOAD_ARCHIVE') || hasGlobalPerm('CAN_UPLOAD_LARGE_ARCHIVE')) return true;
  if (effectivePermissions.value?.canUpload || rootPermissions.value?.canUpload) return true;
  return folders.value.some((f) => f.effectivePermissions?.canUpload);
});

const currentFolderStatusMeta = computed(() => getFolderStatusMeta(currentFolder.value?.status));

const canChangeCurrentFolderStatus = computed(() => {
  if (!currentFolder.value) return false;
  if (isAdmin.value) return true;
  return Boolean(effectivePermissions.value?.canEdit || effectivePermissions.value?.canManage);
});

function canChangeFolderStatus(folder) {
  if (!folder) return false;
  if (isAdmin.value) return true;
  return Boolean(folder.effectivePermissions?.canEdit || folder.effectivePermissions?.canManage);
}

const hasAnyFolderStatus = computed(() => folders.value.some((f) => Boolean(f.status)));

const displayedFolders = computed(() => {
  if (folderStatusFilter.value === 'all') return folders.value;
  return folders.value.filter((f) => f.status === folderStatusFilter.value);
});

const canMoveCurrentFolder = computed(() => {
  if (!currentFolder.value) return false;
  if (isAdmin.value) return true;
  if (currentFolder.value.is_system_folder) return false;
  return Boolean(effectivePermissions.value?.canEdit || effectivePermissions.value?.canManage);
});

function canMoveFolder(folder) {
  if (!folder) return false;
  if (isAdmin.value) return true;
  if (folder.is_system_folder) return false;
  return Boolean(folder.effectivePermissions?.canEdit || folder.effectivePermissions?.canManage);
}

function canDeleteFolder(folder) {
  if (!folder) return false;
  if (isAdmin.value) return true;
  if (folder.is_system_folder) return false;
  return Boolean(folder.effectivePermissions?.canManage);
}

function canSelectFolder(folder) {
  return canCopyItems.value || canMoveFolder(folder) || canDeleteFolder(folder);
}

function allowRootForTransfer(hasFolders) {
  if (isAdmin.value) return true;
  if (hasFolders) return Boolean(rootPermissions.value?.canManage);
  return Boolean(rootPermissions.value?.canUpload);
}

function canEditDocument(doc) {
  if (!doc) return false;
  if (isAdmin.value) return true;
  if (doc.uploaded_by && user.value?.id && doc.uploaded_by === user.value.id) return true;
  return Boolean(effectivePermissions.value?.canEdit);
}

function canDeleteDocument(doc) {
  if (!doc) return false;
  if (isAdmin.value) return true;
  if (doc.uploaded_by && user.value?.id && doc.uploaded_by === user.value.id) return true;
  return Boolean(effectivePermissions.value?.canDelete);
}

function canEditSearchDoc(doc) {
  return isAdmin.value || (doc.uploaded_by && user.value?.id && doc.uploaded_by === user.value.id);
}

function canDeleteSearchDoc(doc) {
  return canEditSearchDoc(doc);
}

function canSelectDoc(doc) {
  if (canCopyItems.value) return true;
  return searchQuery.value
    ? canEditSearchDoc(doc) || canDeleteSearchDoc(doc)
    : canEditDocument(doc) || canDeleteDocument(doc);
}

function classifyDocFilter(doc) {
  const ext = (doc.file_extension || '').toLowerCase().replace('.', '');
  const mime = (doc.mime_type || '').toLowerCase();
  if (ext === 'pdf' || mime.includes('pdf')) return 'pdf';
  if (['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v'].includes(ext) || mime.startsWith('video/')) return 'video';
  if (['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg'].includes(ext) || mime.startsWith('audio/')) return 'audio';
  if (['psd', 'ai', 'prproj', 'aep', 'indd', 'eps', 'tif', 'tiff', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf'].includes(ext)) return 'design';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'heic', 'heif'].includes(ext) || mime.startsWith('image/')) return 'image';
  if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv'].includes(ext)) return 'office';
  if (['zip', 'rar', '7z', 'gz'].includes(ext)) return 'archive';
  return 'other';
}

const rawDocumentsList = computed(() => (searchQuery.value ? searchResults.value : documents.value));

const displayedDocuments = computed(() => {
  let list = [...rawDocumentsList.value];
  if (typeFilter.value !== 'all') {
    list = list.filter((d) => classifyDocFilter(d) === typeFilter.value);
  }
  if (sortBy.value === 'name_asc') {
    list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ro', { numeric: true }));
  } else if (sortBy.value === 'size_desc') {
    list.sort((a, b) => (Number(b.size_bytes) || 0) - (Number(a.size_bytes) || 0));
  } else if (sortBy.value === 'type') {
    list.sort((a, b) => (a.file_extension || '').localeCompare(b.file_extension || ''));
  } else if (sortBy.value === 'captured_asc' || sortBy.value === 'captured_desc') {
    const dir = sortBy.value === 'captured_asc' ? 1 : -1;
    list.sort((a, b) => {
      const ta = new Date(a.captured_at || a.created_at || 0).getTime();
      const tb = new Date(b.captured_at || b.created_at || 0).getTime();
      if (ta !== tb) return (ta - tb) * dir;
      return (a.name || '').localeCompare(b.name || '', 'ro', { numeric: true }) * dir;
    });
  } else {
    list.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }
  return list;
});

const syncedExifFolders = new Set();
const isSyncingExif = ref(false);

async function maybeSyncFolderExif() {
  if (sortBy.value !== 'captured_asc' && sortBy.value !== 'captured_desc') return;
  if (searchQuery.value || !currentFolderId.value || isSyncingExif.value) return;
  const folderId = Number(currentFolderId.value);
  if (!folderId || syncedExifFolders.has(folderId)) return;
  const hasMissing = documents.value.some((d) => !d.captured_at);
  if (!hasMissing) {
    syncedExifFolders.add(folderId);
    return;
  }

  syncedExifFolders.add(folderId);
  isSyncingExif.value = true;
  try {
    const res = await api.post(`/archive/folders/${folderId}/sync-exif`);
    const capturedMap = res.data?.capturedMap || {};
    if (Object.keys(capturedMap).length > 0 && Number(currentFolderId.value) === folderId) {
      documents.value = documents.value.map((d) =>
        capturedMap[d.id] ? { ...d, captured_at: capturedMap[d.id] } : d
      );
      showToast(`S-a citit data realizării pentru ${res.data.updated} fișiere.`, 'success');
    }
  } catch (err) {
    console.warn('Nu s-au putut sincroniza datele EXIF:', err);
  } finally {
    isSyncingExif.value = false;
  }
}

watch([sortBy, currentFolderId], () => {
  maybeSyncFolderExif();
});

const hasSelectableFolders = computed(() => !searchQuery.value && folders.value.some((f) => canSelectFolder(f)));

const allFoldersSelected = computed(() => {
  const selectable = folders.value.filter((f) => canSelectFolder(f));
  return selectable.length > 0 && selectable.every((f) => selectedFolderIds.value.includes(f.id));
});

const hasSelectableDocs = computed(() => displayedDocuments.value.some((d) => canSelectDoc(d)));

const allDisplayedSelected = computed(() => {
  const selectable = displayedDocuments.value.filter((d) => canSelectDoc(d));
  return selectable.length > 0 && selectable.every((d) => selectedDocIds.value.includes(d.id));
});

const totalSelectedCount = computed(() => selectedFolderIds.value.length + selectedDocIds.value.length);

const canMoveSelected = computed(() => {
  if (totalSelectedCount.value === 0) return false;
  const foldersOk = selectedFolderIds.value.every((id) => {
    const f = folders.value.find((item) => item.id === id);
    return f && canMoveFolder(f);
  });
  const docsOk = selectedDocIds.value.every((id) => {
    const d = rawDocumentsList.value.find((item) => item.id === id);
    return d && (searchQuery.value ? canEditSearchDoc(d) : canEditDocument(d));
  });
  return foldersOk && docsOk;
});

const canDeleteSelected = computed(() => {
  const anyDoc = selectedDocIds.value.some((id) => {
    const doc = rawDocumentsList.value.find((d) => d.id === id);
    return doc && (searchQuery.value ? canDeleteSearchDoc(doc) : canDeleteDocument(doc));
  });
  const anyFolder = selectedFolderIds.value.some((id) => {
    const f = folders.value.find((item) => item.id === id);
    return f && canDeleteFolder(f);
  });
  return anyDoc || anyFolder;
});

function clearSelection() {
  selectedFolderIds.value = [];
  selectedDocIds.value = [];
}

function toggleFolderSelection(folder) {
  const idx = selectedFolderIds.value.indexOf(folder.id);
  if (idx === -1) selectedFolderIds.value.push(folder.id);
  else selectedFolderIds.value.splice(idx, 1);
}

function toggleSelectAllFolders() {
  const selectable = folders.value.filter((f) => canSelectFolder(f));
  if (allFoldersSelected.value) {
    selectedFolderIds.value = [];
  } else {
    selectedFolderIds.value = selectable.map((f) => f.id);
  }
}

function toggleDocSelection(doc) {
  const idx = selectedDocIds.value.indexOf(doc.id);
  if (idx === -1) selectedDocIds.value.push(doc.id);
  else selectedDocIds.value.splice(idx, 1);
}

function toggleSelectAll() {
  const selectable = displayedDocuments.value.filter((d) => canSelectDoc(d));
  if (allDisplayedSelected.value) {
    selectedDocIds.value = [];
  } else {
    selectedDocIds.value = selectable.map((d) => d.id);
  }
}

function setViewMode(mode) {
  viewMode.value = mode;
  localStorage.setItem('driveViewMode', mode);
}

function onDragEnter(e) {
  if (draggingFolderId.value !== null || draggingDocIds.value.length > 0) return;
  if (!canUploadHere.value || !e.dataTransfer?.types?.includes('Files')) return;
  dragCounter += 1;
  isPageDragging.value = true;
}

function onDragOver(e) {
  if (draggingFolderId.value !== null || draggingDocIds.value.length > 0) return;
  if (!canUploadHere.value || !e.dataTransfer?.types?.includes('Files')) return;
  isPageDragging.value = true;
}

function onDragLeave() {
  if (draggingFolderId.value !== null || draggingDocIds.value.length > 0) return;
  dragCounter = Math.max(0, dragCounter - 1);
  if (dragCounter === 0) isPageDragging.value = false;
}

async function onDropFiles(e) {
  dragCounter = 0;
  isPageDragging.value = false;
  if (draggingFolderId.value !== null || draggingDocIds.value.length > 0) return;
  if (!canUploadHere.value || !e.dataTransfer?.types?.includes('Files')) return;
  const files = await readDroppedFilesWithPaths(e.dataTransfer);
  if (files.length === 0) return;
  droppedFiles.value = files;
  showUploadModal.value = true;
}

function onDocDragStart({ event, doc }) {
  if (!doc?.id) return;
  const ids = selectedDocIds.value.includes(doc.id) ? [...selectedDocIds.value] : [doc.id];
  draggingDocIds.value = ids;
  if (event?.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-osace-doc-ids', JSON.stringify(ids));
  }
}

function onDocDragEnd() {
  draggingDocIds.value = [];
  docDropFolderId.value = null;
}

function onFolderDragStart(e, folder) {
  if (!canReorderFolders.value) return;
  draggingFolderId.value = folder.id;
  dragOverFolderId.value = folder.id;
  preDragFolders = [...folders.value];
  folderDragSubmitted = false;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-osace-folder-id', String(folder.id));
  }
}

function onFolderDragOver(e, targetFolder) {
  if (
    (draggingDocIds.value.length > 0 || e.dataTransfer?.types?.includes('application/x-osace-doc-ids')) &&
    draggingFolderId.value === null
  ) {
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    docDropFolderId.value = targetFolder.id;
    return;
  }
  if (!canReorderFolders.value || draggingFolderId.value === null) return;
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  if (targetFolder.id === draggingFolderId.value) return;
  dragOverFolderId.value = targetFolder.id;

  const fromIdx = folders.value.findIndex((f) => f.id === draggingFolderId.value);
  const toIdx = folders.value.findIndex((f) => f.id === targetFolder.id);
  if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
    const updated = [...folders.value];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    folders.value = updated;
  }
}

function onFolderDragLeave(targetFolder) {
  if (docDropFolderId.value === targetFolder.id) {
    docDropFolderId.value = null;
  }
  if (dragOverFolderId.value === targetFolder.id) {
    dragOverFolderId.value = null;
  }
}

async function persistFolderOrder(orderedIds, rollbackList) {
  isSavingOrder.value = true;
  try {
    const res = await api.put('/archive/folders/reorder', {
      parentId: currentFolderId.value || null,
      orderedIds,
    });
    if (Array.isArray(res.data?.folders)) {
      folders.value = res.data.folders;
    }
    if (isRoot.value) {
      shellRef.value?.refreshShellData(true);
    }
    showToast('Ordinea directoarelor a fost salvată.', 'success');
  } catch (err) {
    if (Array.isArray(rollbackList)) {
      folders.value = rollbackList;
    }
    showToast(err.response?.data?.error || 'Nu s-a putut salva ordinea directoarelor.', 'error');
  } finally {
    isSavingOrder.value = false;
  }
}

function commitFolderReorder() {
  if (folderDragSubmitted || !preDragFolders) return;
  folderDragSubmitted = true;

  const oldIds = preDragFolders.map((f) => f.id);
  const newIds = folders.value.map((f) => f.id);
  const changed = oldIds.length === newIds.length && oldIds.some((id, i) => id !== newIds[i]);
  const rollback = preDragFolders;
  preDragFolders = null;

  if (changed) {
    persistFolderOrder(newIds, rollback);
  }
}

function onFolderDrop(e, targetFolder) {
  if (
    (draggingDocIds.value.length > 0 || e?.dataTransfer?.types?.includes('application/x-osace-doc-ids')) &&
    draggingFolderId.value === null
  ) {
    docDropFolderId.value = null;
    let docIds = [...draggingDocIds.value];
    if (docIds.length === 0 && e?.dataTransfer) {
      try {
        docIds = JSON.parse(e.dataTransfer.getData('application/x-osace-doc-ids') || '[]');
      } catch (_) {}
    }
    draggingDocIds.value = [];
    if (docIds.length > 0 && targetFolder?.id) {
      handleDropDocumentsToFolder({ folderId: targetFolder.id, folderName: targetFolder.name, docIds });
    }
    return;
  }

  commitFolderReorder();
  draggingFolderId.value = null;
  dragOverFolderId.value = null;
  justFinishedDrag = true;
  setTimeout(() => { justFinishedDrag = false; }, 150);
}

async function handleDropDocumentsToFolder({ folderId, folderName, docIds }) {
  if (!folderId || !Array.isArray(docIds) || docIds.length === 0) return;
  if (folderId === currentFolderId.value) return;

  let moved = 0;
  let failed = 0;
  for (const id of docIds) {
    try {
      const res = await api.put(`/archive/documents/${id}`, { folderId });
      handleDocumentUpdated(res.data.document);
      moved += 1;
    } catch {
      failed += 1;
    }
  }
  selectedDocIds.value = selectedDocIds.value.filter((id) => !docIds.includes(id));
  if (moved > 0) {
    showToast(`${moved} ${moved === 1 ? 'document mutat' : 'documente mutate'} în „${folderName || 'folder'}”.`, 'success');
    await loadData();
  }
  if (failed > 0) {
    showToast(`${failed} ${failed === 1 ? 'document nu a putut fi mutat' : 'documente nu au putut fi mutate'}.`, 'error');
  }
}

function onFolderDragEnd() {
  commitFolderReorder();
  draggingFolderId.value = null;
  dragOverFolderId.value = null;
  justFinishedDrag = true;
  setTimeout(() => { justFinishedDrag = false; }, 150);
}

function sortFoldersAlphabetically() {
  if (!canReorderFolders.value || isSavingOrder.value) return;
  const rollback = [...folders.value];
  const sorted = [...folders.value].sort((a, b) =>
    (a.name || '').localeCompare(b.name || '', 'ro', { numeric: true, sensitivity: 'base' })
  );
  folders.value = sorted;
  persistFolderOrder(sorted.map((f) => f.id), rollback);
}

function handleSidebarFoldersReordered(nextFolders) {
  if (isRoot.value && !searchQuery.value && Array.isArray(nextFolders)) {
    folders.value = [...nextFolders];
  }
}

function openTransferModal({ mode = 'move', folders: folderItems = [], documents: docItems = [], canMove = true }) {
  if (folderItems.length === 0 && docItems.length === 0) return;
  transferState.value = {
    mode: mode === 'copy' || !canMove ? 'copy' : 'move',
    folders: folderItems,
    documents: docItems,
    canMove: Boolean(canMove),
  };
}

function openBatchTransferModal(mode) {
  const selectedFolders = folders.value.filter((f) => selectedFolderIds.value.includes(f.id));
  const selectedDocs = rawDocumentsList.value.filter((d) => selectedDocIds.value.includes(d.id));
  if (selectedFolders.length === 0 && selectedDocs.length === 0) return;
  openTransferModal({
    mode,
    folders: selectedFolders,
    documents: selectedDocs,
    canMove: canMoveSelected.value,
  });
}

async function handleTransferred(result) {
  clearSelection();
  shellRef.value?.refreshShellData(true);
  // Dacă am mutat chiar folderul curent în care ne aflăm, reîncărcăm breadcrumbs-urile și datele
  if (result?.mode === 'move' && currentFolder.value && result.folders?.some((f) => f.id === currentFolder.value.id)) {
    await loadData();
    return;
  }
  await loadData();
}

async function handleBatchDownloadZip() {
  if (selectedDocIds.value.length === 0 || isBatchBusy.value) return;
  isBatchBusy.value = true;
  try {
    const baseName = currentFolder.value?.name ? `${currentFolder.value.name}.zip` : 'osace-arhiva-selectie.zip';
    const meta = await downloadDocumentsAsZip(selectedDocIds.value, baseName);
    const sizeInfo = meta?.totalBytes ? ` • ${formatBytes(meta.totalBytes)}` : '';
    const countInfo = meta?.count ? `${meta.count} fișiere${sizeInfo}` : '';
    showToast(countInfo ? `Descărcarea arhivei ZIP a pornit (${countInfo}).` : 'Descărcarea arhivei ZIP a pornit.', 'success');
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut genera arhiva ZIP.', 'error');
  } finally {
    isBatchBusy.value = false;
  }
}

async function handleBatchDelete() {
  const deletableDocIds = selectedDocIds.value.filter((id) => {
    const doc = rawDocumentsList.value.find((d) => d.id === id);
    return doc && (searchQuery.value ? canDeleteSearchDoc(doc) : canDeleteDocument(doc));
  });
  const deletableFolderIds = selectedFolderIds.value.filter((id) => {
    const f = folders.value.find((item) => item.id === id);
    return f && canDeleteFolder(f);
  });
  const docCount = deletableDocIds.length;
  const folderCount = deletableFolderIds.length;
  const total = docCount + folderCount;
  if (total === 0) return;
  const promptMsg =
    folderCount > 0 && docCount > 0
      ? `Sigur dorești să ștergi ${folderCount} directoare și ${docCount} documente? Documentele ajung în Coșul de Reciclare.`
      : folderCount > 0
        ? `Sigur dorești să ștergi cele ${folderCount} directoare selectate? Documentele din interior ajung în Coșul de Reciclare.`
        : `Sigur dorești să muți cele ${docCount} documente selectate în Coșul de Reciclare?`;
  if (!confirm(promptMsg)) return;

  isBatchBusy.value = true;
  let deleted = 0;
  let failed = 0;

  for (const id of deletableDocIds) {
    try {
      await api.delete(`/archive/documents/${id}`);
      documents.value = documents.value.filter((d) => d.id !== id);
      searchResults.value = searchResults.value.filter((d) => d.id !== id);
      deleted += 1;
    } catch {
      failed += 1;
    }
  }

  for (const id of deletableFolderIds) {
    try {
      await api.delete(`/archive/folders/${id}`);
      folders.value = folders.value.filter((f) => f.id !== id);
      deleted += 1;
    } catch {
      failed += 1;
    }
  }

  isBatchBusy.value = false;
  clearSelection();
  shellRef.value?.refreshShellData(true);
  if (deleted > 0) showToast(`${deleted} ${deleted === 1 ? 'element șters' : 'elemente șterse'} cu succes.`, 'success');
  if (failed > 0) showToast(`${failed} ${failed === 1 ? 'element nu a putut fi șters' : 'elemente nu au putut fi șterse'}.`, 'error');
}

async function loadData() {
  isLoading.value = true;
  loadError.value = '';
  clearSelection();
  typeFilter.value = 'all';
  folderStatusFilter.value = 'all';
  try {
    if (currentFolderId.value) {
      const folderRes = await api.get(`/archive/folders/${currentFolderId.value}`);
      currentFolder.value = folderRes.data.folder;
      breadcrumbs.value = folderRes.data.breadcrumbs || [];
      effectivePermissions.value = folderRes.data.effectivePermissions || null;
      folders.value = folderRes.data.subfolders || [];
      documents.value = folderRes.data.documents || [];
    } else {
      const rootRes = await api.get('/archive/root');
      currentFolder.value = null;
      breadcrumbs.value = [];
      effectivePermissions.value = rootRes.data.effectivePermissions || null;
      folders.value = rootRes.data.folders || [];
      documents.value = rootRes.data.documents || [];
    }
  } catch (err) {
    console.error('Eroare la incarcarea arhivei:', err);
    loadError.value = err.response?.data?.error || 'Nu s-a putut accesa această secțiune a arhivei.';
    folders.value = [];
    documents.value = [];
  } finally {
    isLoading.value = false;
  }
}

function openFolder(folder) {
  if (justFinishedDrag) return;
  router.push(`/folder/${folder.id}`);
}

function inspectDocument(doc) {
  inspectedDoc.value = doc;
}

function previewDocument(doc) {
  previewingDoc.value = doc;
}

function openShareModal(type, item) {
  if (!item) return;
  shareTarget.value = { type, item };
}

async function deleteDocument(doc) {
  if (!confirm(`Sigur dorești să muți documentul „${doc.name}” în Coșul de Reciclare?`)) return;
  try {
    await api.delete(`/archive/documents/${doc.id}`);
    documents.value = documents.value.filter((d) => d.id !== doc.id);
    searchResults.value = searchResults.value.filter((d) => d.id !== doc.id);
    selectedDocIds.value = selectedDocIds.value.filter((id) => id !== doc.id);
    showToast(`„${doc.name}” a fost mutat în Coșul de Reciclare.`, 'success');
    shellRef.value?.refreshShellData(true);
  } catch (err) {
    showToast(err.response?.data?.error || 'Nu s-a putut șterge documentul.', 'error');
  }
}

function handleDocumentUploaded(payload) {
  const newDoc = payload?.doc || payload;
  if (!newDoc) return;

  if (newDoc._isVersionUpdate) {
    handleDocumentUpdated(newDoc);
    return;
  }

  if (payload?.inSubfolder) {
    uploadedInSubfolderRefresh = true;
    shellRef.value?.refreshShellData(true);
    return;
  }

  documents.value.unshift(newDoc);
  shellRef.value?.refreshShellData(true);
}

function closeUploadModal() {
  showUploadModal.value = false;
  droppedFiles.value = [];
  if (uploadedInSubfolderRefresh) {
    uploadedInSubfolderRefresh = false;
    loadData();
  }
}

function handleDocumentUpdated(updatedDoc) {
  const replaceInList = (arr) => {
    const idx = arr.findIndex((d) => d.id === updatedDoc.id);
    if (idx !== -1) {
      if ((updatedDoc.folder_id ?? null) !== (currentFolderId.value ?? null) && !searchQuery.value) {
        arr.splice(idx, 1);
      } else {
        arr[idx] = { ...arr[idx], ...updatedDoc };
      }
    }
  };
  replaceInList(documents.value);
  replaceInList(searchResults.value);
  if (inspectedDoc.value?.id === updatedDoc.id) {
    inspectedDoc.value = { ...inspectedDoc.value, ...updatedDoc };
  }
  shellRef.value?.refreshShellData(true);
}

function handleFolderCreated(newFolder) {
  folders.value.push(newFolder);
  shellRef.value?.refreshShellData(true);
}

function handleFolderUpdated(updatedFolder) {
  if (currentFolder.value?.id === updatedFolder.id) {
    currentFolder.value = { ...currentFolder.value, ...updatedFolder };
  }
  const idx = folders.value.findIndex((f) => f.id === updatedFolder.id);
  if (idx !== -1) folders.value[idx] = { ...folders.value[idx], ...updatedFolder };
  shellRef.value?.refreshShellData(true);
}

function handleFolderDeleted(deletedId) {
  if (currentFolder.value?.id === deletedId) {
    router.push(currentFolder.value.parent_id ? `/folder/${currentFolder.value.parent_id}` : '/');
  } else {
    folders.value = folders.value.filter((f) => f.id !== deletedId);
  }
  shellRef.value?.refreshShellData(true);
}

async function handleSearch(q) {
  searchQuery.value = q;
  clearSelection();
  if (!q || !q.trim()) {
    searchResults.value = [];
    return;
  }
  try {
    const res = await api.get(`/archive/search?q=${encodeURIComponent(q.trim())}`);
    searchResults.value = Array.isArray(res.data) ? res.data : [];
  } catch (err) {
    showToast(err.response?.data?.error || 'Eroare la căutare.', 'error');
  }
}

function clearSearch() {
  searchQuery.value = '';
  searchResults.value = [];
  clearSelection();
  if (route.query.q) {
    router.replace({ query: {} });
  }
}

function formatAccessMode(mode) {
  if (mode === 'restricted') return 'Privat';
  if (mode === 'managers_only') return 'Doar Manageri';
  return 'Membri Verificați';
}

function accessBadgeClass(mode) {
  if (mode === 'restricted') return 'badge-financial';
  if (mode === 'managers_only') return 'badge-governance';
  return 'badge-general';
}

async function fetchThumbnailsForVisibleDocs() {
  if (viewMode.value !== 'grid') return;
  const thumbable = displayedDocuments.value.filter((d) => {
    if (!d?.id || thumbnailUrls.value[d.id]) return false;
    const cat = classifyDocFilter(d);
    return ['image', 'video', 'pdf', 'design'].includes(cat);
  });
  if (thumbable.length === 0) return;

  try {
    const ids = thumbable.slice(0, 100).map((d) => d.id);
    const res = await api.post('/archive/thumbnails/tickets', { documentIds: ids });
    if (res.data?.urls) {
      thumbnailUrls.value = { ...thumbnailUrls.value, ...res.data.urls };
    }
  } catch (_) {}
}

function onWindowPaste(e) {
  if (!canUploadHere.value) return;
  if (showUploadModal.value || showNewFolderModal.value || editingFolder.value || editingDoc.value || inspectedDoc.value || previewingDoc.value || permissionsFolder.value || statusFolder.value || dropzoneFolder.value || shareTarget.value || transferState.value) {
    return;
  }
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  if (['input', 'textarea', 'select'].includes(tag) || document.activeElement?.isContentEditable) {
    return;
  }

  const items = Array.from(e.clipboardData?.items || []);
  const files = [];
  for (const item of items) {
    if (item.kind === 'file') {
      const f = item.getAsFile();
      if (f) {
        if (!f.name || f.name === 'image.png') {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          files.push(new File([f], `screenshot_${stamp}.png`, { type: f.type || 'image/png' }));
        } else {
          files.push(f);
        }
      }
    }
  }
  if (files.length === 0) return;
  e.preventDefault();
  droppedFiles.value = files;
  showUploadModal.value = true;
}

watch([viewMode, displayedDocuments], () => {
  fetchThumbnailsForVisibleDocs();
}, { immediate: true });

watch(
  () => route.params.id,
  () => {
    clearSearch();
    loadData();
  }
);

onMounted(async () => {
  window.addEventListener('paste', onWindowPaste);
  await loadData();
  if (typeof route.query.q === 'string' && route.query.q.trim()) {
    await handleSearch(route.query.q.trim());
  }
});

onUnmounted(() => {
  window.removeEventListener('paste', onWindowPaste);
});
</script>

<style scoped>
.explorer-drop-root {
  position: relative;
  min-height: calc(100vh - 110px);
}

.dnd-overlay {
  position: fixed;
  inset: 0;
  z-index: 900;
  background: rgba(15, 23, 42, 0.78);
  backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  pointer-events: none;
}

.dnd-card {
  padding: 36px 48px;
  border-radius: var(--radius-lg);
  border: 2px dashed var(--primary);
  background: rgba(59, 130, 246, 0.12);
  text-align: center;
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.dnd-card svg { color: var(--primary); }
.dnd-card p { font-size: 0.85rem; color: var(--text-secondary); }

.unverified-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 16px;
  background: rgba(245, 158, 11, 0.08);
  border: 1px solid rgba(245, 158, 11, 0.3);
  color: #fcd34d;
  font-size: 0.8125rem;
}

.main-header-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}

.toolbar-actions { display: flex; align-items: center; gap: 8px; }

.folder-hero {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 14px 16px;
  margin-bottom: 18px;
  background: var(--bg-surface-elevated);
}

.hero-left { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; }
.hero-icon {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  background: var(--primary-subtle);
  border: 1px solid var(--primary-border);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.hero-meta { min-width: 0; }
.hero-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.hero-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 0.76rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: default;
  transition: filter 0.15s ease, transform 0.15s ease;
}
.hero-status-pill.is-clickable { cursor: pointer; }
.hero-status-pill.is-clickable:hover { filter: brightness(1.15); transform: translateY(-0.5px); }
.hero-status-empty {
  background: var(--bg-surface-elevated);
  border-color: var(--border-default);
  color: var(--text-muted);
  text-transform: none;
  font-weight: 600;
  letter-spacing: 0;
}
.hero-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.folder-status-filters { margin-left: 6px; }
.status-filter-pill { display: inline-flex; align-items: center; gap: 5px; }
.filter-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.hero-title { font-size: 1.05rem; font-weight: 700; word-break: break-word; }
.hero-stats { font-size: 0.74rem; color: var(--text-muted); }
.hero-actions { display: flex; gap: 8px; flex-wrap: wrap; }

.search-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 14px;
  margin-bottom: 16px;
  font-size: 0.8125rem;
  background: var(--bg-surface-elevated);
}

.section-block { margin-bottom: 24px; }
.section-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.section-head-between { justify-content: space-between; flex-wrap: wrap; }
.section-head-left { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.section-head-right { display: flex; align-items: center; gap: 8px; }
.reorder-hint { font-size: 0.7rem; color: var(--text-muted); }
.sort-az-btn { font-size: 0.7rem; padding: 3px 8px; color: var(--text-secondary); }
.section-title { font-size: 0.6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }

.section-count {
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--text-muted);
  background: rgba(255, 255, 255, 0.05);
  padding: 1px 5px;
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
}

.folders-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(275px, 1fr));
  gap: 10px;
}

.folder-move-move {
  transition: transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.docs-controls-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.docs-controls-left { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.select-all-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.6875rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
  cursor: pointer;
}
.select-all-label input { width: 14px; height: 14px; accent-color: var(--primary); }

.type-pills { display: flex; gap: 4px; flex-wrap: wrap; margin-left: 4px; }
.type-pill {
  padding: 3px 9px;
  font-size: 0.7rem;
  font-weight: 500;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-subtle);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}
.type-pill:hover { color: var(--text-primary); border-color: var(--border-default); }
.type-pill.active { background: var(--primary-subtle); color: var(--primary); border-color: var(--primary-border); font-weight: 600; }

.docs-controls-right { display: flex; align-items: center; gap: 8px; }
.sort-select { width: auto; padding: 4px 8px; font-size: 0.75rem; }
.view-toggle { display: flex; border: 1px solid var(--border-default); border-radius: var(--radius-sm); overflow: hidden; }
.view-toggle .btn { border-radius: 0; }
.is-view-active { background: var(--primary-subtle) !important; color: var(--primary) !important; }

.documents-list { display: flex; flex-direction: column; gap: 6px; }
.documents-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; }

/* Skeletons */
.skeleton-wrap { display: flex; flex-direction: column; gap: 20px; }
.skeleton-folder,
.skeleton-row {
  background: linear-gradient(90deg, var(--bg-surface) 25%, var(--bg-surface-elevated) 50%, var(--bg-surface) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.2s infinite;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}
.skeleton-folder { height: 68px; }
.skeleton-row { height: 56px; }

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.empty-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  text-align: center;
}
.empty-svg { color: var(--text-muted); margin-bottom: 12px; opacity: 0.6; }
.empty-placeholder h4 { font-size: 0.95rem; font-weight: 600; margin-bottom: 4px; }
.empty-placeholder p { font-size: 0.8125rem; color: var(--text-muted); max-width: 420px; margin-bottom: 16px; }
.empty-actions { display: flex; gap: 8px; }

/* Batch Bar */
.batch-bar {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 800;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 16px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--primary-border);
  box-shadow: var(--shadow-lg);
}
.batch-count { font-size: 0.8125rem; }
.batch-actions { display: flex; align-items: center; gap: 8px; }

.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}
.modal-dialog { width: 100%; max-width: 440px; background: var(--bg-surface); border: 1px solid var(--border-strong); }
.modal-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--border-default); }
.modal-body { padding: 18px; display: flex; flex-direction: column; gap: 14px; }
.form-field { display: flex; flex-direction: column; gap: 4px; }
.form-field label { font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); }
.modal-actions { display: flex; justify-content: flex-end; gap: 8px; }

@media (max-width: 768px) {
  .main-header-toolbar { flex-direction: column; align-items: stretch; gap: 10px; margin-bottom: 14px; }
  .toolbar-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
  .toolbar-actions .btn { width: 100%; }
  .folders-grid, .documents-grid { grid-template-columns: 1fr; gap: 8px; }
  .batch-bar { left: 12px; right: 12px; transform: none; justify-content: space-between; flex-wrap: wrap; }
}
</style>
