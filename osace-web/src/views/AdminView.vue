<template>
  <div class="admin-view">
    <header class="page-header">
      <div class="header-content">
        <h1>Panou Administrare</h1>
        <p class="subtitle">Gestionează activitățile, orele, utilizatorii și comunitatea OSACE.</p>
      </div>
      <div class="header-status-badge" v-if="totalPendingCount > 0">
        <span class="status-pulse"></span>
        <span>{{ totalPendingCount }} {{ totalPendingCount === 1 ? 'acțiune în așteptare' : 'acțiuni în așteptare' }}</span>
      </div>
    </header>

    <!-- Categorized Admin Navigation Ribbon (Zero Horizontal Scrolling) -->
    <nav class="admin-nav-bar glass-panel" aria-label="Navigare Administrare">
      <!-- 1. Evenimente & Ore -->
      <div class="nav-cluster">
        <span class="cluster-title">Evenimente & Ore</span>
        <div class="cluster-buttons">
          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'events' }]" 
            @click="selectTab('events')"
          >
            <Calendar :size="15" />
            <span>Gestiune Evenimente</span>
          </button>

          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'hour_requests' }]" 
            @click="selectTab('hour_requests')"
          >
            <Clock :size="15" />
            <span>Aprobări Ore</span>
            <span v-if="pendingCounts.hourRequests > 0" class="count-bubble">{{ pendingCounts.hourRequests }}</span>
          </button>

          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'assign' }]" 
            @click="selectTab('assign')"
          >
            <PlusCircle :size="15" />
            <span>Acordare Ore</span>
          </button>

          <button 
            v-if="isAdmin"
            type="button"
            :class="['nav-chip', { active: activeTab === 'requests' }]" 
            @click="selectTab('requests')"
          >
            <FileText :size="15" />
            <span>Aprobări Contribuții</span>
            <span v-if="pendingCounts.contributionRequests > 0" class="count-bubble">{{ pendingCounts.contributionRequests }}</span>
          </button>

          <button 
            v-if="isAdmin"
            type="button"
            :class="['nav-chip', { active: activeTab === 'manage_contributions' }]" 
            @click="selectTab('manage_contributions')"
          >
            <Folder :size="15" />
            <span>Toate Contribuțiile</span>
          </button>

          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'statistics' }]" 
            @click="selectTab('statistics')"
          >
            <BarChart3 :size="15" />
            <span>Statistici</span>
          </button>
        </div>
      </div>

      <div class="cluster-divider"></div>

      <!-- 2. Membri & Comunitate -->
      <div class="nav-cluster">
        <span class="cluster-title">Membri & Moderare</span>
        <div class="cluster-buttons">
          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'users' }]" 
            @click="selectTab('users')"
          >
            <Users :size="15" />
            <span>Utilizatori</span>
          </button>

          <button 
            v-if="isAdmin"
            type="button"
            :class="['nav-chip', { active: activeTab === 'verifications' }]" 
            @click="selectTab('verifications')"
          >
            <GraduationCap :size="15" />
            <span>Verificări Legitimație</span>
            <span v-if="pendingCounts.studentVerifications > 0" class="count-bubble">{{ pendingCounts.studentVerifications }}</span>
          </button>

          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'reports' }]" 
            @click="selectTab('reports')"
          >
            <Flag :size="15" />
            <span>Comentarii Raportate</span>
            <span v-if="pendingCounts.reportedComments > 0" class="count-bubble">{{ pendingCounts.reportedComments }}</span>
          </button>
        </div>
      </div>

      <div class="cluster-divider" v-if="isAdmin"></div>

      <!-- 3. Sistem & Instrumente -->
      <div class="nav-cluster" v-if="isAdmin">
        <span class="cluster-title">Sistem & Audit</span>
        <div class="cluster-buttons">
          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'badges' }]" 
            @click="selectTab('badges')"
          >
            <Award :size="15" />
            <span>Badge-uri</span>
          </button>

          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'notifications' }]" 
            @click="selectTab('notifications')"
          >
            <Bell :size="15" />
            <span>Notificări Push</span>
          </button>

          <button 
            type="button"
            :class="['nav-chip', { active: activeTab === 'logs' }]" 
            @click="selectTab('logs')"
          >
            <Shield :size="15" />
            <span>Jurnal Audit</span>
          </button>
        </div>
      </div>
    </nav>

    <!-- ========================================================= -->
    <!-- TAB 1: APROBĂRI ORE (HOUR REQUESTS)                      -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'hour_requests'" class="tab-content">
      <div class="content-header">
        <div>
          <h3>Aprobări Ore de Voluntariat</h3>
          <p class="desc">Aprobă, ajustează sau respinge orele solicitate de voluntari la activități.</p>
        </div>
        <button @click="fetchHourRequests" class="btn-secondary btn-sm">Reîmprospătează</button>
      </div>

      <div v-if="loadingHourReqs" class="loading-state">Se încarcă cererile de ore...</div>
      <div v-else-if="hourRequests.length === 0" class="empty-state glass-panel">
        <CheckCircle2 :size="32" class="text-success" style="margin-bottom: 0.5rem;" />
        <h4>Toate cererile de ore au fost procesate</h4>
        <p class="empty-sub">Nu există solicitări de ore în așteptare în acest moment.</p>
      </div>
      <div v-else class="requests-grid">
        <div v-for="req in hourRequests" :key="req.id" class="request-card glass-panel">
          <div class="req-header">
            <h4>{{ req.first_name }} {{ req.last_name }}</h4>
            <span class="badge-pill badge-blue">@{{ req.display_name }}</span>
          </div>

          <p class="req-event-title">
            <MapPin :size="13" />
            <span>{{ req.event_title }}</span>
          </p>

          <div class="req-time-details">
            <div v-if="req.check_in_time" class="time-row">
              <span class="label">Check-in:</span>
              <span>{{ formatDateTime(req.check_in_time) }}</span>
            </div>
            <div v-if="req.check_out_time" class="time-row">
              <span class="label">Check-out:</span>
              <span>{{ formatDateTime(req.check_out_time) }}</span>
            </div>
            <div class="time-row">
              <span class="label">Trimis la:</span>
              <span>{{ formatDateTime(req.created_at) }}</span>
            </div>
          </div>

          <div class="hour-adjust-row">
            <label>Ore de aprobat:</label>
            <input 
              type="number" 
              step="0.5" 
              min="0"
              v-model="hourInputs[req.id]" 
              class="input-field hour-input"
            />
          </div>

          <div class="action-buttons">
            <button @click="handleHourReject(req.id)" class="btn-reject" :disabled="actingHourId === req.id">
              Respinge
            </button>
            <button @click="handleHourApprove(req.id)" class="btn-approve" :disabled="actingHourId === req.id">
              Aprobă {{ hourInputs[req.id] }}h
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 2: VERIFICĂRI LEGITIMAȚIE                            -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'verifications'" class="tab-content">
      <div class="content-header">
        <div>
          <h3>Verificări Legitimație Student</h3>
          <p class="desc">Aprobă solicitările primite sau verifică manual orice voluntar după ID, nume sau email.</p>
        </div>
        <button
          @click="verifSubTab === 'manual' ? fetchManualVerifUsers() : fetchVerifications()"
          class="btn-secondary btn-sm"
        >
          Reîmprospătează
        </button>
      </div>

      <!-- Sub-meniu Verificări: Cereri în așteptare / Verificare Manuală -->
      <div class="verif-subtabs">
        <button
          type="button"
          :class="['verif-subtab-btn', { active: verifSubTab === 'pending' }]"
          @click="switchVerifSubTab('pending')"
        >
          <ShieldCheck :size="15" />
          <span>Cereri în așteptare</span>
          <span v-if="verifications.length > 0" class="count-bubble">{{ verifications.length }}</span>
        </button>
        <button
          type="button"
          :class="['verif-subtab-btn', { active: verifSubTab === 'manual' }]"
          @click="switchVerifSubTab('manual')"
        >
          <UserCheck :size="15" />
          <span>Verificare Manuală</span>
          <span v-if="manualVerifCounts.unverified > 0" class="count-bubble count-bubble-muted">
            {{ manualVerifCounts.unverified }}
          </span>
        </button>
      </div>

      <template v-if="verifSubTab === 'pending'">
        <div v-if="loadingVerif" class="loading-state">Se încarcă cererile de verificare...</div>
        <div v-else-if="verifications.length === 0" class="empty-state glass-panel">
          <ShieldCheck :size="32" class="text-success" style="margin-bottom: 0.5rem;" />
          <h4>Toate legitimațiile au fost verificate</h4>
          <p class="empty-sub">Nu există solicitări de validare a calității de student în așteptare.</p>
        </div>
        <div v-else class="requests-grid">
          <div v-for="v in verifications" :key="v.id" class="request-card glass-panel">
            <div class="req-header">
              <h4>{{ v.first_name }} {{ v.last_name }}</h4>
              <span class="badge-pill badge-yellow">@{{ v.display_name }}</span>
            </div>
            <p class="req-email">{{ v.email }}</p>

            <!-- Clickable Image Thumbnail for Lightbox -->
            <div class="id-image-wrapper" @click="lightboxImg = resolveUploadUrl(v.image_url)">
              <img :src="resolveUploadUrl(v.image_url)" alt="Student ID" class="id-thumbnail" />
              <span class="zoom-hint">
                <ZoomIn :size="13" />
                <span>Mărește</span>
              </span>
            </div>

            <div class="action-buttons">
              <button @click="openVerifReject(v.id)" class="btn-reject">Respinge</button>
              <button @click="handleVerifApprove(v.id, v.first_name + ' ' + v.last_name)" class="btn-approve">Aprobă</button>
            </div>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="manual-verif-toolbar glass-panel">
          <div class="manual-verif-search">
            <Search :size="16" class="search-icon-muted" />
            <input
              v-model="manualVerifSearch"
              type="text"
              class="manual-verif-input"
              placeholder="Caută după ID (ex: 218), nume, @username sau email..."
              @input="onManualVerifSearchInput"
            />
            <button
              v-if="manualVerifSearch"
              type="button"
              class="clear-search-btn"
              @click="manualVerifSearch = ''; fetchManualVerifUsers()"
            >
              ×
            </button>
          </div>

          <div class="manual-verif-filters">
            <button
              v-for="opt in [
                { key: 'unverified', label: 'Neverificați', count: manualVerifCounts.unverified },
                { key: 'pending', label: 'În așteptare', count: manualVerifCounts.pending },
                { key: 'verified', label: 'Verificați', count: manualVerifCounts.verified },
                { key: 'all', label: 'Toți', count: manualVerifCounts.total },
              ]"
              :key="opt.key"
              type="button"
              :class="['filter-chip', { active: manualVerifStatusFilter === opt.key }]"
              @click="setManualVerifStatusFilter(opt.key)"
            >
              <span>{{ opt.label }}</span>
              <span class="filter-chip-count">{{ opt.count }}</span>
            </button>
          </div>
        </div>

        <div v-if="manualVerifLoading" class="loading-state">Se încarcă voluntarii...</div>
        <div v-else-if="manualVerifUsers.length === 0" class="empty-state glass-panel">
          <Users :size="30" style="margin-bottom: 0.5rem; opacity: 0.6;" />
          <h4>Niciun utilizator găsit</h4>
          <p class="empty-sub">Încearcă un alt termen de căutare sau schimbă filtrul de status.</p>
        </div>
        <div v-else class="manual-verif-list">
          <div v-for="u in manualVerifUsers" :key="u.id" class="manual-verif-row glass-panel">
            <div class="manual-verif-info">
              <div class="manual-verif-title-line">
                <span class="id-chip">#{{ u.id }}</span>
                <strong class="manual-verif-name">{{ u.first_name }} {{ u.last_name }}</strong>
                <span v-if="u.display_name" class="manual-verif-handle">@{{ u.display_name }}</span>
                <span
                  :class="[
                    'verif-status-pill',
                    u.student_verification_status === 'verified'
                      ? 'status-verified'
                      : u.student_verification_status === 'pending'
                        ? 'status-pending'
                        : 'status-unverified',
                  ]"
                >
                  {{
                    u.student_verification_status === 'verified'
                      ? 'Verificat'
                      : u.student_verification_status === 'pending'
                        ? 'În așteptare'
                        : 'Neverificat'
                  }}
                </span>
              </div>
              <div class="manual-verif-meta">
                <span>{{ u.email }}</span>
                <span>•</span>
                <span>{{ u.role }}</span>
              </div>
            </div>

            <div class="manual-verif-actions">
              <button
                v-if="u.student_verification_status !== 'verified'"
                type="button"
                class="btn-approve btn-manual-action"
                :disabled="manualVerifBusyId === u.id"
                @click="handleManualVerify(u, 'verified')"
              >
                <UserCheck :size="15" />
                <span>{{ manualVerifBusyId === u.id ? 'Se salvează...' : 'Verifică manual' }}</span>
              </button>
              <button
                v-else
                type="button"
                class="btn-revoke-verif"
                :disabled="manualVerifBusyId === u.id"
                @click="handleManualVerify(u, 'unverified')"
              >
                <UserX :size="15" />
                <span>{{ manualVerifBusyId === u.id ? 'Se salvează...' : 'Revocă' }}</span>
              </button>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 3: APROBĂRI CONTRIBUȚII                               -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'requests'" class="tab-content">
      <div class="content-header">
        <div>
          <h3>Aprobări Contribuții Speciale</h3>
          <p class="desc">Cereri de ore externe trimise de coordonatori ce necesită acordul unui administrator.</p>
        </div>
        <button @click="fetchRequests" class="btn-secondary btn-sm">Reîmprospătează</button>
      </div>

      <div v-if="loadingRequests" class="loading-state">Se încarcă cererile...</div>
      <div v-else-if="requests.length === 0" class="empty-state glass-panel">
        Nu există cereri de contribuții speciale în așteptare.
      </div>
      <div v-else class="requests-grid">
        <div v-for="req in requests" :key="req.id" class="request-card glass-panel">
          <div class="req-header">
            <h4>{{ req.title }}</h4>
            <span class="hours-tag">+{{ req.awarded_hours }}h</span>
          </div>
          <p class="req-desc">{{ req.description }}</p>
          <div class="req-meta">
            <span>Voluntar: <strong>{{ req.target_first }} {{ req.target_last }}</strong></span>
            <span>Solicitat de: {{ req.coord_first }} {{ req.coord_last }}</span>
          </div>
          <div class="action-buttons">
            <button @click="handleContributionAction(req.id, 'reject')" class="btn-reject">Respinge</button>
            <button @click="handleContributionAction(req.id, 'approve')" class="btn-approve">Aprobă</button>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 4: GESTIONEAZĂ TOATE CONTRIBUȚIILE                     -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'manage_contributions'" class="tab-content">
      <div class="content-header">
        <div>
          <h3>Toate Contribuțiile Înregistrate</h3>
          <p class="desc">Editează sau șterge contribuțiile speciale deja acordate voluntarilor.</p>
        </div>
        <button @click="fetchAllContributions" class="btn-secondary btn-sm">Reîmprospătează</button>
      </div>

      <div v-if="loadingAllContrib" class="loading-state">Se încarcă lista de contribuții...</div>
      <div v-else-if="allContributions.length === 0" class="empty-state glass-panel">
        Nu există nicio contribuție înregistrată.
      </div>
      <div v-else class="table-responsive glass-panel" style="padding: 1rem;">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Voluntar</th>
              <th>Titlu</th>
              <th>Descriere</th>
              <th>Ore</th>
              <th>Acordat de</th>
              <th>Data</th>
              <th>Acțiuni</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in allContributions" :key="c.id">
              <td><strong>{{ c.first_name }} {{ c.last_name }}</strong></td>
              <td>{{ c.title }}</td>
              <td class="desc-cell">{{ c.description }}</td>
              <td><span class="hours-tag">+{{ c.awarded_hours }}h</span></td>
              <td>{{ c.coordinator_name || 'Admin' }}</td>
              <td>{{ formatDate(c.created_at) }}</td>
              <td>
                <div class="table-actions">
                  <button @click="openEditContribution(c)" class="btn-secondary btn-sm">Editează</button>
                  <button @click="deleteContribution(c.id)" class="btn-danger-sm">Șterge</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 5: ACORDARE ORE (CREAZĂ CONTRIBUȚIE)                   -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'assign'" class="tab-content">
      <div class="assign-form glass-panel">
        <h3>Nouă Contribuție Specială</h3>
        <p class="desc">Acordă ore manual unui voluntar pentru task-uri, logistică sau activități externe.</p>
        
        <form @submit.prevent="submitContribution">
          <div class="form-group">
            <label>Alege Voluntar</label>
            <select v-model="form.user_id" class="input-field" required>
              <option value="" disabled>-- Selectează un voluntar --</option>
              <option v-for="u in users" :key="u.id" :value="u.id">
                {{ u.first_name }} {{ u.last_name }} ({{ u.email }})
              </option>
            </select>
          </div>
          <div class="form-group">
            <label>Titlu Contribuție</label>
            <input v-model="form.title" type="text" class="input-field" placeholder="Ex: Organizare stand facultate" required />
          </div>
          <div class="form-group">
            <label>Descriere Detaliată</label>
            <textarea v-model="form.description" class="input-field" rows="3" placeholder="Explică ce activitate a desfășurat voluntarul..." required></textarea>
          </div>
          <div class="form-group">
            <label>Ore Acordate</label>
            <input v-model="form.awarded_hours" type="number" step="0.5" class="input-field" required />
          </div>
          <button type="submit" class="btn-primary" :disabled="submitting">
            {{ submitting ? 'Se trimite...' : 'Trimite Cerere' }}
          </button>
        </form>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 6: COMENTARII RAPORTATE                                -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'reports'" class="tab-content">
      <div class="content-header">
        <div>
          <h3>Comentarii Raportate</h3>
          <p class="desc">Moderează comentariile semnalate de membri ai comunității.</p>
        </div>
        <button @click="fetchReports" class="btn-secondary btn-sm">Reîmprospătează</button>
      </div>

      <div v-if="loadingReports" class="loading-state">Se încarcă rapoartele...</div>
      <div v-else-if="reports.length === 0" class="empty-state glass-panel">
        <CheckCircle2 :size="32" class="text-success" style="margin-bottom: 0.5rem;" />
        <h4>Niciun comentariu raportat</h4>
        <p class="empty-sub">Nu există rapoarte de moderare în așteptare.</p>
      </div>
      <div v-else class="requests-grid">
        <div v-for="r in reports" :key="r.report_id" class="request-card glass-panel">
          <div class="req-header">
            <h4>Comentariu de la {{ r.author_name }}</h4>
            <span :class="['badge-pill', r.status === 'pending' ? 'badge-yellow' : 'badge-green']">
              {{ r.status }}
            </span>
          </div>

          <div class="comment-preview-box">
            <p class="comment-text">"{{ r.comment_content }}"</p>
          </div>

          <div class="report-meta">
            <span>Raportat de: <strong>{{ r.reporter_name }}</strong></span>
            <span>Motiv: <em>{{ r.reason || 'Nespecificat' }}</em></span>
            <span>Data: {{ formatDateTime(r.created_at) }}</span>
          </div>

          <div class="action-buttons">
            <button @click="handleDismissReport(r.report_id)" class="btn-secondary btn-sm">Respinge Raport</button>
            <button @click="handleDeleteReportedComment(r)" class="btn-danger-sm">Șterge Comentariu</button>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 7: GESTIUNE EVENIMENTE                                 -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'events'" class="tab-content">
      <EventManagement />
    </div>

    <!-- ========================================================= -->
    <!-- TAB 8: GESTIUNE UTILIZATORI                                -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'users'" class="tab-content">
      <UserManagement />
    </div>

    <!-- ========================================================= -->
    <!-- TAB 9: GESTIUNE BADGE-URI                                  -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'badges'" class="tab-content">
      <div class="content-header">
        <div>
          <h3>Gestiune Insigne (Badges)</h3>
          <p class="desc">Creează, editează sau șterge insignele disponibile în sistem.</p>
        </div>
        <button @click="openCreateBadge" class="btn-primary btn-sm">+ Adaugă Badge</button>
      </div>

      <div v-if="loadingBadges" class="loading-state">Se încarcă badge-urile...</div>
      <div v-else class="badges-admin-grid">
        <div v-for="b in badges" :key="b.id" class="badge-admin-card glass-panel">
          <div class="badge-admin-top">
            <div class="badge-preview-circle">
              <AwardIcon :size="24" />
            </div>
            <div>
              <h4>{{ b.name }}</h4>
              <span class="badge-key-tag">{{ b.key || b.rule_type }}</span>
            </div>
          </div>
          <p class="badge-admin-desc">{{ b.description }}</p>
          <div class="badge-admin-meta">
            <span>Regulă: <strong>{{ b.rule_type || 'manual' }}</strong></span>
            <span>Valoare: <strong>{{ b.rule_value || '—' }}</strong></span>
          </div>
          <div class="badge-admin-actions">
            <button @click="openEditBadge(b)" class="btn-secondary btn-sm">Editează</button>
            <button @click="deleteBadge(b.id)" class="btn-danger-sm">Șterge</button>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 10: TRIMITE NOTIFICĂRI PUSH                            -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'notifications'" class="tab-content">
      <div class="assign-form glass-panel">
        <h3>Trimite Notificare Push</h3>
        <p class="desc">Trimite o notificare instant către telefoanele voluntarilor și în interfața web.</p>

        <form @submit.prevent="submitNotification">
          <div class="form-group">
            <label>Titlu Notificare</label>
            <input v-model="notifyForm.title" type="text" class="input-field" placeholder="Ex: Activitate nouă sâmbătă!" required />
          </div>
          <div class="form-group">
            <label>Mesaj Detaliat</label>
            <textarea v-model="notifyForm.message" class="input-field" rows="3" placeholder="Scrie conținutul notificării..." required></textarea>
          </div>
          <div class="form-group">
            <label>Grupuri Țintă (Roluri):</label>
            <div class="checkbox-group">
              <label class="checkbox-label">
                <input type="checkbox" v-model="notifyForm.roles" value="voluntar" /> Voluntari
              </label>
              <label class="checkbox-label">
                <input type="checkbox" v-model="notifyForm.roles" value="coordonator" /> Coordonatori
              </label>
              <label class="checkbox-label">
                <input type="checkbox" v-model="notifyForm.roles" value="admin" /> Administratori
              </label>
            </div>
          </div>
          <button type="submit" class="btn-primary" :disabled="submittingNotify">
            {{ submittingNotify ? 'Se trimite...' : 'Trimite Notificare' }}
          </button>
        </form>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 11: JURNAL DE AUDIT                                    -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'logs'" class="tab-content">
      <div class="content-header">
        <div>
          <h3>Jurnal de Audit</h3>
          <p class="desc">Toate acțiunile administrative, în ordine cronologică inversă.</p>
        </div>
      </div>

      <div v-if="loadingLogs" class="loading-state">Se încarcă jurnalele...</div>
      <div v-else-if="auditLogs.length === 0" class="empty-state glass-panel">Nu există înregistrări în jurnal.</div>
      <div v-else class="logs-list">
        <div v-for="log in auditLogs" :key="log.id" class="log-entry glass-panel">
          <div class="log-bar" :style="{ backgroundColor: getActionColor(log.action) }"></div>
          <div class="log-body">
            <div class="log-top">
              <span class="log-badge" :style="{ backgroundColor: getActionColor(log.action) + '22', color: getActionColor(log.action) }">
                {{ getActionLabel(log.action) }}
              </span>
              <span class="log-time">{{ formatDateTime(log.created_at) }}</span>
            </div>
            <div class="log-actor">
              <strong>{{ log.actor_name }}</strong>
              <span class="log-role"> ({{ log.actor_role }})</span>
            </div>
            <div v-if="log.target_type" class="log-target">
              Target: <span>{{ log.target_type }} #{{ log.target_id }}</span>
            </div>
            <div v-if="log.details && Object.keys(log.details).length" class="log-details">
              {{ formatDetails(log.details) }}
            </div>
          </div>
        </div>

        <div class="logs-pagination">
          <button @click="fetchAuditLogs(logsPage - 1)" :disabled="logsPage <= 1" class="btn-secondary btn-sm">← Anterior</button>
          <span>Pagina {{ logsPage }} / {{ logsTotalPages }}</span>
          <button @click="fetchAuditLogs(logsPage + 1)" :disabled="logsPage >= logsTotalPages" class="btn-secondary btn-sm">Următor →</button>
        </div>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- TAB 12: STATISTICI ORGANIZAȚIE                             -->
    <!-- ========================================================= -->
    <div v-if="activeTab === 'statistics'" class="tab-content">
      <div class="content-header">
        <div>
          <h3>Statistici Voluntariat</h3>
          <p class="desc">Bazat pe activitățile finalizate în perioada selectată.</p>
        </div>
        <div class="stats-period-controls">
          <select v-model="statsYear" @change="onStatsYearChange" class="year-select">
            <option v-for="y in statsYearOptions" :key="y.startYear" :value="y.startYear">
              Anul {{ y.label }}
            </option>
            <option value="all">Din Toate Timpurile</option>
          </select>

          <select
            v-if="statsYear !== 'all'"
            v-model="statsMonth"
            @change="fetchStatistics"
            class="year-select"
          >
            <option v-for="m in ACADEMIC_MONTH_OPTIONS" :key="m.value" :value="m.value">
              {{ m.label }}
            </option>
          </select>

          <button @click="fetchStatistics" class="btn-secondary btn-sm">Reîmprospătează</button>
        </div>
      </div>

      <div v-if="loadingStats" class="loading-state">Se încarcă statisticile...</div>
      <div v-else-if="statsData" class="stats-dashboard">
        <!-- KPI Cards (6) -->
        <div class="kpi-grid">
          <div class="kpi-card glass-panel">
            <span class="kpi-label">Ore Totale</span>
            <strong class="kpi-value">{{ (parseFloat(statsData.total_hours_volunteered) || 0).toFixed(1) }}</strong>
          </div>
          <div class="kpi-card glass-panel">
            <span class="kpi-label">Evenimente</span>
            <strong class="kpi-value">{{ statsData.total_events_completed || 0 }}</strong>
          </div>
          <div class="kpi-card glass-panel">
            <span class="kpi-label">Voluntari Activi</span>
            <strong class="kpi-value">{{ statsData.total_unique_volunteers || 0 }}</strong>
          </div>
          <div class="kpi-card glass-panel">
            <span class="kpi-label">Medie / Activitate</span>
            <strong class="kpi-value">{{ statsData.avg_attendees_per_event || 0 }} pers</strong>
          </div>
          <div class="kpi-card glass-panel">
            <span class="kpi-label">Voluntari Noi</span>
            <strong class="kpi-value" style="color: #34d399;">{{ statsData.new_volunteers_count || 0 }}</strong>
          </div>
          <div class="kpi-card glass-panel">
            <span class="kpi-label">Act. / Contrib.</span>
            <strong class="kpi-value" style="color: #c084fc;">
              {{ (parseFloat(statsData.activity_hours) || 0).toFixed(0) }}h / {{ (parseFloat(statsData.contribution_hours) || 0).toFixed(0) }}h
            </strong>
          </div>
        </div>

        <div class="stats-two-col">
          <!-- Category Breakdown -->
          <div class="glass-panel stats-card-box">
            <div class="stats-box-title">
              <PieChartIcon :size="18" class="text-primary" />
              <h4>Ore pe Categorie</h4>
            </div>
            <div v-if="!statsData.hours_by_category || statsData.hours_by_category.length === 0" class="empty-sub">
              Nu există date pentru perioada selectată.
            </div>
            <div v-else class="cat-bars-list">
              <div v-for="item in statsData.hours_by_category" :key="item.category" class="cat-bar-item">
                <div class="cat-bar-head">
                  <span>{{ getStatsCategoryMeta(item.category).label }}</span>
                  <strong :style="{ color: getStatsCategoryMeta(item.category).color }">
                    {{ parseFloat(item.hours || 0).toFixed(1) }}h
                  </strong>
                </div>
                <div class="cat-bar-track">
                  <div
                    class="cat-bar-fill"
                    :style="{
                      width: `${statsTotalCatHours > 0 ? ((item.hours / statsTotalCatHours) * 100) : 0}%`,
                      backgroundColor: getStatsCategoryMeta(item.category).color,
                    }"
                  ></div>
                </div>
                <span class="cat-bar-pct">
                  {{ statsTotalCatHours > 0 ? ((item.hours / statsTotalCatHours) * 100).toFixed(0) : 0 }}% din total
                </span>
              </div>
            </div>
          </div>

          <!-- Monthly Trend -->
          <div class="glass-panel stats-card-box">
            <div class="stats-box-title">
              <TrendingUpIcon :size="18" class="text-primary" />
              <h4>Activitate Lunară</h4>
            </div>
            <div v-if="!statsData.monthly_trend || statsData.monthly_trend.length === 0" class="empty-sub">
              Nu există date recente.
            </div>
            <div v-else class="trend-bars-row">
              <div v-for="(m, idx) in statsData.monthly_trend" :key="idx" class="trend-col">
                <span class="trend-val">{{ m.hours ? parseFloat(m.hours).toFixed(0) + 'h' : '0h' }}</span>
                <div class="trend-bar-track">
                  <div
                    class="trend-bar-fill"
                    :style="{ height: `${Math.max(((m.hours || 0) / statsMaxTrendHours) * 100, 6)}%` }"
                  ></div>
                </div>
                <span class="trend-month">{{ m.month }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="stats-two-col">
          <!-- Top Volunteers -->
          <div class="glass-panel stats-card-box">
            <div class="stats-box-title">
              <TrophyIcon :size="18" style="color: #fbbf24;" />
              <h4>Top Voluntari</h4>
            </div>
            <div v-if="!statsData.top_volunteers || statsData.top_volunteers.length === 0" class="empty-sub">
              Niciun voluntar activ în această perioadă.
            </div>
            <div v-else class="top-vols-list">
              <div
                v-for="(v, idx) in statsData.top_volunteers"
                :key="v.id"
                class="top-vol-row"
                @click="openPublicProfile(v.id)"
              >
                <span class="top-vol-rank">{{ ['🥇', '🥈', '🥉'][idx] || `#${idx + 1}` }}</span>
                <img v-if="v.avatar_url" :src="resolveUploadUrl(v.avatar_url)" class="top-vol-avatar" alt="Avatar" />
                <div v-else class="top-vol-placeholder">{{ (v.name || 'V').charAt(0).toUpperCase() }}</div>
                <div class="top-vol-info">
                  <strong>{{ v.name }}</strong>
                  <span>{{ v.events_attended }} activități</span>
                </div>
                <span class="hours-tag">{{ parseFloat(v.total_hours || 0).toFixed(1) }}h</span>
              </div>
            </div>
          </div>

          <!-- Most Popular Event -->
          <div class="glass-panel stats-card-box">
            <div class="stats-box-title">
              <FlameIcon :size="18" style="color: #f97316;" />
              <h4>Activitate Populară</h4>
            </div>
            <div v-if="!statsData.most_popular_event" class="empty-sub">
              Nicio activitate finalizată în perioada selectată.
            </div>
            <div v-else class="popular-event-card">
              <h4>{{ statsData.most_popular_event.title }}</h4>
              <div class="popular-meta">
                <span
                  class="badge-pill"
                  :style="{
                    backgroundColor: getStatsCategoryMeta(statsData.most_popular_event.category).color + '22',
                    color: getStatsCategoryMeta(statsData.most_popular_event.category).color,
                  }"
                >
                  {{ getStatsCategoryMeta(statsData.most_popular_event.category).label }}
                </span>
                <span class="popular-count">
                  <Users :size="14" />
                  {{ statsData.most_popular_event.attendee_count }} participanți
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- MODALS                                                    -->
    <!-- ========================================================= -->

    <!-- Verif Reject Modal -->
    <div v-if="verifRejectModal.visible" class="modal-overlay" @click.self="verifRejectModal.visible = false">
      <div class="modal-card glass-panel-elevated">
        <h3>Motiv respingere legitimație</h3>
        <p class="modal-sub">Explică utilizatorului ce trebuie corectat (acest mesaj va fi vizibil în profilul său):</p>
        <textarea v-model="verifRejectReason" class="input-field" rows="3" placeholder="Ex: Fotografia este neclară sau lipsește viza pe anul universitar curent..."></textarea>
        <div class="modal-actions" style="display:flex;gap:1rem;margin-top:1rem;">
          <button @click="verifRejectModal.visible = false" class="btn-secondary" style="flex:1;">Anulează</button>
          <button @click="handleVerifReject" class="btn-danger" style="flex:1;">Respinge</button>
        </div>
      </div>
    </div>

    <!-- Image Lightbox Modal -->
    <div v-if="lightboxImg" class="modal-overlay" @click="lightboxImg = null">
      <div class="lightbox-modal-wrap" @click.stop>
        <img :src="lightboxImg" alt="Enlarged legitimație" class="lightbox-img" />
        <button class="lightbox-close" @click="lightboxImg = null">✕</button>
      </div>
    </div>

    <!-- Badge Create / Edit Modal -->
    <div v-if="badgeModal.visible" class="modal-overlay" @click.self="badgeModal.visible = false">
      <div class="modal-card glass-panel-elevated">
        <h3>{{ badgeModal.isEdit ? 'Editează Badge' : 'Creează Badge Nou' }}</h3>
        <form @submit.prevent="saveBadge" style="display:flex;flex-direction:column;gap:1rem;margin-top:1rem;">
          <div class="form-group">
            <label>Nume Badge</label>
            <input v-model="badgeModal.form.name" type="text" class="input-field" required />
          </div>
          <div class="form-group">
            <label>Descriere</label>
            <textarea v-model="badgeModal.form.description" class="input-field" rows="2" required></textarea>
          </div>
          <div class="form-group">
            <label>Cheie Unică (Key)</label>
            <input v-model="badgeModal.form.key" type="text" class="input-field" placeholder="Ex: 50_HOURS" :disabled="badgeModal.isEdit" required />
          </div>
          <div class="form-row">
            <div class="form-group flex-1">
              <label>Tip Regulă</label>
              <select v-model="badgeModal.form.rule_type" class="input-field">
                <option value="manual">Manual / Special</option>
                <option value="total_hours">Ore totale</option>
                <option value="total_events">Activități participat</option>
                <option value="monthly_events">Activități pe lună</option>
                <option value="weekly_hours">Ore pe săptămână</option>
                <option value="perfect_streak">Serie consecutivă</option>
                <option value="evening_events">Activități de seară</option>
                <option value="diversified">Om Complet (toate categoriile)</option>
                <option value="category_count">Nr. activități categorie (ex: social:5)</option>
                <option value="category_hours">Ore categorie (ex: proiect:25)</option>
                <option value="easter_egg">Secret / Easter Egg</option>
              </select>
            </div>
            <div class="form-group flex-1">
              <label>Valoare Regulă (Rule Value)</label>
              <input v-model="badgeModal.form.rule_value" type="text" class="input-field" placeholder="Ex: 50 sau social:5" />
            </div>
          </div>
          <div class="form-group">
            <label>Icon Name (Ionicons)</label>
            <input v-model="badgeModal.form.icon_name" type="text" class="input-field" placeholder="Ex: trophy, flame, star, ribbon" required />
          </div>
          <div class="modal-actions" style="display:flex;gap:1rem;margin-top:1rem;">
            <button type="button" @click="badgeModal.visible = false" class="btn-secondary" style="flex:1;">Anulează</button>
            <button type="submit" class="btn-primary" style="flex:1;">Salvează</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Edit Contribution Modal -->
    <div v-if="editContribModal.visible" class="modal-overlay" @click.self="editContribModal.visible = false">
      <div class="modal-card glass-panel-elevated">
        <h3>Editează Contribuția</h3>
        <form @submit.prevent="saveEditContribution" style="display:flex;flex-direction:column;gap:1rem;margin-top:1rem;">
          <div class="form-group">
            <label>Titlu</label>
            <input v-model="editContribModal.form.title" type="text" class="input-field" required />
          </div>
          <div class="form-group">
            <label>Descriere</label>
            <textarea v-model="editContribModal.form.description" class="input-field" rows="3" required></textarea>
          </div>
          <div class="form-group">
            <label>Ore Acordate</label>
            <input v-model="editContribModal.form.awarded_hours" type="number" step="0.5" class="input-field" required />
          </div>
          <div class="modal-actions" style="display:flex;gap:1rem;margin-top:1rem;">
            <button type="button" @click="editContribModal.visible = false" class="btn-secondary" style="flex:1;">Anulează</button>
            <button type="submit" class="btn-primary" style="flex:1;">Actualizează</button>
          </div>
        </form>
      </div>
    </div>

  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { 
  Calendar, 
  Clock, 
  PlusCircle, 
  FileText, 
  Folder, 
  Users, 
  GraduationCap, 
  Flag, 
  Award, 
  Bell, 
  Shield,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  ZoomIn,
  BarChart3,
  PieChartIcon,
  TrendingUpIcon,
  TrophyIcon,
  FlameIcon,
  Search,
  UserCheck,
  UserX,
} from 'lucide-vue-next';
import api from '../services/api';
import EventManagement from '../components/EventManagement.vue';
import UserManagement from '../components/UserManagement.vue';
import {
  ACADEMIC_MONTH_OPTIONS,
  getDefaultAcademicYear,
  buildPeriodQuery,
  resolveMediaUrl,
} from '../utils/periodFilters';

const route = useRoute();
const router = useRouter();
const activeTab = ref(sessionStorage.getItem('adminActiveTab') || 'events');

const selectTab = (tab) => {
  activeTab.value = tab;
  sessionStorage.setItem('adminActiveTab', tab);
  if (tab === 'hour_requests') fetchHourRequests();
  else if (tab === 'verifications') {
    fetchVerifications();
    if (verifSubTab.value === 'manual') fetchManualVerifUsers();
  }
  else if (tab === 'requests') fetchRequests();
  else if (tab === 'manage_contributions') fetchAllContributions();
  else if (tab === 'reports') fetchReports();
  else if (tab === 'badges') fetchBadges();
  else if (tab === 'logs') fetchAuditLogs();
  else if (tab === 'statistics') fetchStatisticsData();
};

const currentUser = computed(() => {
  const str = localStorage.getItem('userData');
  return str ? JSON.parse(str) : null;
});

const isAdmin = computed(() => currentUser.value?.role === 'admin');

// ── Pending Counts State ─────────────────────────────
const pendingCounts = ref({
  hourRequests: 0,
  reportedComments: 0,
  contributionRequests: 0,
  studentVerifications: 0,
});

const fetchPendingCounts = async () => {
  try {
    const res = await api.get('/admin/pending-counts');
    if (res.data) pendingCounts.value = res.data;
  } catch (err) {}
};

const totalPendingCount = computed(() => {
  return (pendingCounts.value.hourRequests || 0) + 
         (pendingCounts.value.studentVerifications || 0) + 
         (pendingCounts.value.contributionRequests || 0) + 
         (pendingCounts.value.reportedComments || 0);
});

// ── 1. Hour Requests ─────────────────────────────────
const hourRequests = ref([]);
const loadingHourReqs = ref(false);
const hourInputs = ref({});
const actingHourId = ref(null);

const fetchHourRequests = async () => {
  loadingHourReqs.value = true;
  try {
    const res = await api.get('/admin/hour-requests');
    hourRequests.value = res.data;
    const inputs = {};
    res.data.forEach(r => {
      inputs[r.id] = r.requested_hours;
    });
    hourInputs.value = inputs;
    fetchPendingCounts();
  } catch (err) {
    console.error('Eroare preluare hour requests:', err);
  } finally {
    loadingHourReqs.value = false;
  }
};

const handleHourApprove = async (id) => {
  const val = parseFloat(hourInputs.value[id]);
  if (isNaN(val) || val < 0) {
    alert('Te rugăm să introduci un număr valid de ore.');
    return;
  }
  actingHourId.value = id;
  try {
    await api.post(`/admin/hour-requests/${id}/approve`, { approved_hours: val });
    alert('Cerere aprobată cu succes!');
    fetchHourRequests();
  } catch (err) {
    alert(err.response?.data?.error || 'Eroare la aprobare.');
  } finally {
    actingHourId.value = null;
  }
};

const handleHourReject = async (id) => {
  if (!confirm('Sigur dorești să respingi această cerere de ore?')) return;
  actingHourId.value = id;
  try {
    await api.post(`/admin/hour-requests/${id}/reject`);
    alert('Cerere respinsă.');
    fetchHourRequests();
  } catch (err) {
    alert(err.response?.data?.error || 'Eroare la respingere.');
  } finally {
    actingHourId.value = null;
  }
};

// ── 2. Verifications ─────────────────────────────────
const verifSubTab = ref('pending');
const verifications = ref([]);
const loadingVerif = ref(false);
const verifRejectModal = ref({ visible: false, id: null });
const verifRejectReason = ref('');
const lightboxImg = ref(null);

const manualVerifUsers = ref([]);
const manualVerifCounts = ref({ total: 0, unverified: 0, pending: 0, verified: 0 });
const manualVerifLoading = ref(false);
const manualVerifSearch = ref('');
const manualVerifStatusFilter = ref('unverified');
const manualVerifBusyId = ref(null);
let manualVerifTimer = null;

const fetchManualVerifUsers = async () => {
  manualVerifLoading.value = true;
  try {
    const res = await api.get('/verification/users', {
      params: {
        q: manualVerifSearch.value.trim() || undefined,
        status: manualVerifStatusFilter.value,
      },
    });
    manualVerifUsers.value = Array.isArray(res.data?.users) ? res.data.users : [];
    if (res.data?.counts) {
      manualVerifCounts.value = res.data.counts;
    }
  } catch (err) {
    console.error('Eroare încărcare utilizatori verificare manuală:', err);
  } finally {
    manualVerifLoading.value = false;
  }
};

const onManualVerifSearchInput = () => {
  if (manualVerifTimer) clearTimeout(manualVerifTimer);
  manualVerifTimer = setTimeout(() => {
    fetchManualVerifUsers();
  }, 300);
};

const setManualVerifStatusFilter = (status) => {
  manualVerifStatusFilter.value = status;
  fetchManualVerifUsers();
};

const switchVerifSubTab = (tab) => {
  verifSubTab.value = tab;
  if (tab === 'manual') {
    fetchManualVerifUsers();
  } else {
    fetchVerifications();
  }
};

const handleManualVerify = async (u, nextStatus) => {
  const fullName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.display_name || u.email;
  const confirmMsg =
    nextStatus === 'verified'
      ? `Marchezi manual contul #${u.id} (${fullName}) ca VERIFICAT?`
      : `Revoci verificarea de student pentru #${u.id} (${fullName})?`;
  if (!confirm(confirmMsg)) return;

  manualVerifBusyId.value = u.id;
  try {
    const res = await api.post(`/verification/manual/${u.id}`, { status: nextStatus });
    alert(res.data?.message || 'Status actualizat cu succes!');
    await Promise.all([fetchManualVerifUsers(), fetchVerifications(), fetchPendingCounts()]);
  } catch (err) {
    alert(err.response?.data?.error || 'Eroare la actualizarea statusului.');
  } finally {
    manualVerifBusyId.value = null;
  }
};

const fetchVerifications = async () => {
  loadingVerif.value = true;
  try {
    const res = await api.get('/verification/pending');
    verifications.value = res.data;
    fetchPendingCounts();
  } catch (err) {
    console.error('Eroare preluare verificări:', err);
  } finally {
    loadingVerif.value = false;
  }
};

const handleVerifApprove = async (id, name) => {
  if (!confirm(`Aprobă contul de student pentru ${name}?`)) return;
  try {
    await api.post(`/verification/${id}/approve`);
    alert('Cont verificat cu succes!');
    fetchVerifications();
  } catch (err) {
    alert(err.response?.data?.error || 'Eroare la aprobare.');
  }
};

const openVerifReject = (id) => {
  verifRejectReason.value = '';
  verifRejectModal.value = { visible: true, id };
};

const handleVerifReject = async () => {
  if (!verifRejectReason.value.trim()) {
    alert('Te rugăm să specifici un motiv.');
    return;
  }
  try {
    await api.post(`/verification/${verifRejectModal.value.id}/reject`, {
      reason: verifRejectReason.value.trim()
    });
    verifRejectModal.value.visible = false;
    alert('Cerere respinsă. Utilizatorul a fost notificat.');
    fetchVerifications();
  } catch (err) {
    alert(err.response?.data?.error || 'Eroare la respingere.');
  }
};

// ── 3. Contribution Requests ─────────────────────────
const requests = ref([]);
const loadingRequests = ref(false);

const fetchRequests = async () => {
  loadingRequests.value = true;
  try {
    const res = await api.get('/admin/contributions/pending');
    requests.value = res.data;
    fetchPendingCounts();
  } catch (err) {
    console.error(err);
  } finally {
    loadingRequests.value = false;
  }
};

const handleContributionAction = async (id, action) => {
  if (!confirm(`Sigur dorești să ${action === 'approve' ? 'aprobi' : 'respingi'} cererea?`)) return;
  try {
    await api.post(`/admin/contributions/${id}/${action}`);
    fetchRequests();
  } catch (err) {
    alert('Eroare la procesarea cererii.');
  }
};

// ── 4. All Contributions Management ──────────────────
const allContributions = ref([]);
const loadingAllContrib = ref(false);
const editContribModal = ref({ visible: false, form: { id: null, title: '', description: '', awarded_hours: 0 } });

const fetchAllContributions = async () => {
  loadingAllContrib.value = true;
  try {
    const res = await api.get('/admin/contributions/all');
    allContributions.value = res.data;
  } catch (err) {
    console.error('Eroare preluare all contributions:', err);
  } finally {
    loadingAllContrib.value = false;
  }
};

const openEditContribution = (c) => {
  editContribModal.value = {
    visible: true,
    form: { id: c.id, title: c.title, description: c.description, awarded_hours: c.awarded_hours }
  };
};

const saveEditContribution = async () => {
  try {
    await api.put(`/admin/contributions/${editContribModal.value.form.id}`, editContribModal.value.form);
    editContribModal.value.visible = false;
    alert('Contribuție actualizată!');
    fetchAllContributions();
  } catch (err) {
    alert('Eroare la actualizarea contribuției.');
  }
};

const deleteContribution = async (id) => {
  if (!confirm('Ești sigur că vrei să ștergi această contribuție? Orele vor fi deduse.')) return;
  try {
    await api.delete(`/admin/contributions/${id}`);
    fetchAllContributions();
  } catch (err) {
    alert('Eroare la ștergerea contribuției.');
  }
};

// ── 5. Assign Hours (Form) ───────────────────────────
const users = ref([]);
const submitting = ref(false);
const form = ref({ user_id: '', title: '', description: '', awarded_hours: '' });

const fetchUsers = async () => {
  try {
    const res = await api.get('/admin/users');
    users.value = res.data;
  } catch (err) {}
};

const submitContribution = async () => {
  submitting.value = true;
  try {
    await api.post('/admin/contributions', form.value);
    alert('Cerere trimisă cu succes!');
    form.value = { user_id: '', title: '', description: '', awarded_hours: '' };
    fetchPendingCounts();
  } catch (err) {
    alert(err.response?.data?.error || 'Eroare la trimitere.');
  } finally {
    submitting.value = false;
  }
};

// ── 6. Reported Comments ─────────────────────────────
const reports = ref([]);
const loadingReports = ref(false);

const fetchReports = async () => {
  loadingReports.value = true;
  try {
    const res = await api.get('/posts/reports');
    reports.value = res.data;
    fetchPendingCounts();
  } catch (err) {
    console.error(err);
  } finally {
    loadingReports.value = false;
  }
};

const handleDeleteReportedComment = async (report) => {
  if (!confirm(`Sigur dorești să ștergi comentariul lui ${report.author_name}?`)) return;
  try {
    await api.delete(`/posts/comments/${report.comment_id}`);
    alert('Comentariu șters cu succes.');
    fetchReports();
  } catch (err) {
    alert('Eroare la ștergerea comentariului.');
  }
};

const handleDismissReport = async (reportId) => {
  try {
    await api.patch(`/posts/reports/${reportId}`, { status: 'dismissed' });
    fetchReports();
  } catch (err) {
    alert('Eroare la actualizarea raportului.');
  }
};

// ── 9. Badge Management ──────────────────────────────
const badges = ref([]);
const loadingBadges = ref(false);
const badgeModal = ref({
  visible: false,
  isEdit: false,
  form: { id: null, name: '', description: '', key: '', rule_type: 'total_hours', rule_value: '10', icon_name: 'award' }
});

const fetchBadges = async () => {
  loadingBadges.value = true;
  try {
    const res = await api.get('/admin/badges');
    badges.value = res.data;
  } catch (err) {
    console.error('Eroare preluare badges:', err);
  } finally {
    loadingBadges.value = false;
  }
};

const openCreateBadge = () => {
  badgeModal.value = {
    visible: true,
    isEdit: false,
    form: { id: null, name: '', description: '', key: '', rule_type: 'total_hours', rule_value: '10', icon_name: 'award' }
  };
};

const openEditBadge = (b) => {
  badgeModal.value = {
    visible: true,
    isEdit: true,
    form: {
      id: b.id,
      name: b.name || '',
      description: b.description || '',
      key: b.key || '',
      rule_type: b.rule_type || 'manual',
      rule_value: b.rule_value ?? (b.threshold != null ? String(b.threshold) : ''),
      icon_name: b.icon_name || b.icon || 'award',
    }
  };
};

const saveBadge = async () => {
  try {
    if (badgeModal.value.isEdit) {
      await api.put(`/admin/badges/${badgeModal.value.form.id}`, badgeModal.value.form);
      alert('Badge actualizat!');
    } else {
      await api.post('/admin/badges', badgeModal.value.form);
      alert('Badge creat cu succes!');
    }
    badgeModal.value.visible = false;
    fetchBadges();
  } catch (err) {
    alert(err.response?.data?.error || 'Eroare la salvarea badge-ului.');
  }
};

const deleteBadge = async (id) => {
  if (!confirm('Ești sigur că vrei să ștergi acest badge?')) return;
  try {
    await api.delete(`/admin/badges/${id}`);
    fetchBadges();
  } catch (err) {
    alert('Eroare la ștergerea badge-ului.');
  }
};

// ── 10. Push Notifications ───────────────────────────
const submittingNotify = ref(false);
const notifyForm = ref({ title: '', message: '', roles: ['voluntar'] });

const submitNotification = async () => {
  if (notifyForm.value.roles.length === 0) {
    alert('Selectează cel puțin un rol destinatar.');
    return;
  }
  submittingNotify.value = true;
  try {
    const res = await api.post('/admin/notifications/send-all', notifyForm.value);
    alert(res.data.message || 'Notificare trimisă cu succes!');
    notifyForm.value = { title: '', message: '', roles: ['voluntar'] };
  } catch (err) {
    alert(err.response?.data?.error || 'Eroare la trimiterea notificării.');
  } finally {
    submittingNotify.value = false;
  }
};

// ── 11. Audit Logs ───────────────────────────────────
const auditLogs = ref([]);
const loadingLogs = ref(false);
const logsPage = ref(1);
const logsTotalPages = ref(1);

const ACTION_META = {
  EVENT_CREATE:                     { label: 'Creare Eveniment',       color: '#27ae60' },
  EVENT_UPDATE:                     { label: 'Editare Eveniment',      color: '#f39c12' },
  EVENT_DELETE:                     { label: 'Ștergere Eveniment',     color: '#e74c3c' },
  POST_CREATE:                      { label: 'Postare Nouă',           color: '#27ae60' },
  POST_DELETE:                      { label: 'Ștergere Postare',       color: '#e74c3c' },
  HOUR_REQUEST_COORDINATOR_APPROVE: { label: 'Aprobare Ore (Coord)',   color: '#f39c12' },
  HOUR_REQUEST_ADMIN_APPROVE:       { label: 'Aprobare Ore (Admin)',   color: '#27ae60' },
  HOUR_REQUEST_REJECT:              { label: 'Respingere Ore',         color: '#e74c3c' },
  CONTRIBUTION_APPROVE:             { label: 'Aprobare Contribuție',   color: '#27ae60' },
  CONTRIBUTION_REJECT:              { label: 'Respingere Contribuție', color: '#e74c3c' },
  NOTIFICATION_SEND:                { label: 'Notificare Trimisă',     color: '#3498db' },
  USER_ROLE_CHANGE:                 { label: 'Schimbare Rol',          color: '#9b59b6' },
  USER_DELETE:                      { label: 'Ștergere Utilizator',    color: '#e74c3c' },
  STUDENT_ID_APPROVE:               { label: 'Verificare Aprobată',    color: '#27ae60' },
  STUDENT_ID_REJECT:                { label: 'Verificare Respinsă',    color: '#e74c3c' },
};

const getActionColor = (a) => ACTION_META[a]?.color || '#94a3b8';
const getActionLabel = (a) => ACTION_META[a]?.label || a;

const fetchAuditLogs = async (page = 1) => {
  loadingLogs.value = true;
  try {
    const res = await api.get(`/admin/audit-logs?page=${page}`);
    auditLogs.value = res.data.logs;
    logsPage.value = res.data.page;
    logsTotalPages.value = res.data.totalPages;
  } catch (err) {
    console.error('Eroare preluare audit logs:', err);
  } finally {
    loadingLogs.value = false;
  }
};

// ── 12. Organization Statistics ──────────────────────
const statsData = ref(null);
const loadingStats = ref(false);
const statsAvailableYears = ref([]);
const statsYear = ref(getDefaultAcademicYear());
const statsMonth = ref('all');

const STATS_CATEGORY_META = {
  sedinta:     { label: 'Ședințe',              color: '#1C748C' },
  social:      { label: 'Social',               color: '#27ae60' },
  proiect:     { label: 'Proiecte',             color: '#f39c12' },
  contributie: { label: 'Contribuții Speciale', color: '#8e44ad' },
};

const getStatsCategoryMeta = (cat) =>
  STATS_CATEGORY_META[cat] || { label: cat || 'Altul', color: '#64748b' };

const statsYearOptions = computed(() => {
  const cur = getDefaultAcademicYear();
  const list = [...statsAvailableYears.value];
  if (!list.find((y) => y.startYear === cur)) {
    list.unshift({ startYear: cur, label: `${cur}-${cur + 1}` });
  }
  return list;
});

const statsTotalCatHours = computed(() =>
  (statsData.value?.hours_by_category || []).reduce((sum, d) => sum + (parseFloat(d.hours) || 0), 0)
);

const statsMaxTrendHours = computed(() =>
  Math.max(...(statsData.value?.monthly_trend || []).map((d) => parseFloat(d.hours) || 0), 1)
);

const fetchStatsYears = async () => {
  try {
    const res = await api.get('/leaderboard/available-years');
    statsAvailableYears.value = res.data || [];
  } catch (err) {
    console.error('Eroare preluare ani statistici:', err);
  }
};

const fetchStatistics = async () => {
  loadingStats.value = true;
  try {
    const query = buildPeriodQuery(statsYear.value, statsMonth.value);
    const res = await api.get(`/admin/statistics${query}`);
    statsData.value = res.data;
  } catch (err) {
    console.error('Eroare preluare statistici:', err);
  } finally {
    loadingStats.value = false;
  }
};

const fetchStatisticsData = async () => {
  await Promise.all([fetchStatsYears(), fetchStatistics()]);
};

const onStatsYearChange = () => {
  if (statsYear.value === 'all') {
    statsMonth.value = 'all';
  }
  fetchStatistics();
};

const openPublicProfile = (userId) => {
  if (!userId) return;
  router.push({ name: 'public-profile', params: { id: userId } });
};

// ── General Helpers ──────────────────────────────────
const resolveUploadUrl = (url) => resolveMediaUrl(url);

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleDateString('ro-RO', { year: 'numeric', month: 'short', day: 'numeric' });
};

const formatDateTime = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const formatDetails = (details) => {
  if (!details) return '';
  return Object.entries(details)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
    .join(' · ');
};

onMounted(() => {
  fetchPendingCounts();
  fetchUsers();
  const initialTab = route.query.tab || sessionStorage.getItem('adminActiveTab') || 'events';
  selectTab(initialTab);
});
</script>

<style scoped>
.admin-view {
  max-width: 1400px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 1rem;
}

.page-header h1 {
  font-size: 2rem;
  font-weight: 700;
  margin-bottom: 0.15rem;
  color: var(--color-text-primary);
}

.subtitle {
  color: var(--color-text-secondary);
  font-size: 0.95rem;
}

.header-status-badge {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.25);
  color: #f87171;
  padding: 0.4rem 0.85rem;
  border-radius: 9999px;
  font-size: 0.82rem;
  font-weight: 600;
}

.status-pulse {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ef4444;
  box-shadow: 0 0 6px #ef4444;
}

/* Categorized Admin Navigation Ribbon (Zero Horizontal Scroll) */
.admin-nav-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 1.25rem;
  align-items: stretch;
  background: rgba(15, 23, 42, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  padding: 0.85rem 1.15rem;
  backdrop-filter: blur(12px);
}

.nav-cluster {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  flex: 1 1 auto;
}

.cluster-title {
  font-size: 0.68rem;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding-left: 0.2rem;
}

.cluster-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  align-items: center;
}

.nav-chip {
  background: rgba(255, 255, 255, 0.03);
  color: #94a3b8;
  border: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 0.86rem;
  font-weight: 600;
  padding: 0.45rem 0.75rem;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.nav-chip:hover {
  background: rgba(255, 255, 255, 0.07);
  color: #f8fafc;
  border-color: rgba(255, 255, 255, 0.12);
}

.nav-chip.active {
  background: rgba(59, 130, 246, 0.14);
  color: #60a5fa;
  border-color: rgba(59, 130, 246, 0.35);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
}

.cluster-divider {
  width: 1px;
  background: rgba(255, 255, 255, 0.08);
  margin: 0 0.15rem;
  align-self: stretch;
}

@media (max-width: 1100px) {
  .cluster-divider {
    display: none;
  }
}

.content-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
  flex-wrap: wrap;
  gap: 1rem;
}

.content-header h3 {
  font-size: 1.3rem;
  margin-bottom: 0.15rem;
}

.content-header .desc {
  font-size: 0.85rem;
  color: var(--color-text-secondary);
}

/* Requests Grid */
.requests-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 1.25rem;
}

.request-card {
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.req-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.req-header h4 {
  margin: 0;
  font-size: 1.05rem;
}

.req-event-title {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-weight: 600;
  color: #60a5fa;
  font-size: 0.9rem;
}

.req-time-details {
  background: var(--color-bg-base);
  padding: 0.65rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--border-color);
  font-size: 0.8rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.time-row {
  display: flex;
  justify-content: space-between;
}

.time-row .label {
  color: var(--color-text-muted);
}

.hour-adjust-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 0.25rem;
}

.hour-adjust-row label {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.hour-input {
  width: 90px;
  padding: 0.4rem 0.6rem;
  text-align: center;
  font-weight: bold;
}

.action-buttons {
  display: flex;
  gap: 0.75rem;
  margin-top: auto;
  padding-top: 0.5rem;
}

.btn-approve, .btn-reject {
  flex: 1;
  padding: 0.55rem;
  border-radius: 6px;
  font-weight: 600;
  font-size: 0.85rem;
  border: 1px solid rgba(255, 255, 255, 0.1);
  cursor: pointer;
  transition: opacity 0.15s;
}

.btn-approve { background: #059669; color: white; }
.btn-reject { background: #dc2626; color: white; }
.btn-approve:hover, .btn-reject:hover { opacity: 0.9; }

/* Verifications Tab */
.id-image-wrapper {
  position: relative;
  cursor: pointer;
  border-radius: 8px;
  overflow: hidden;
  background: #000;
  margin: 0.5rem 0;
  border: 1px solid var(--border-color);
}

.id-thumbnail {
  width: 100%;
  max-height: 200px;
  object-fit: contain;
  display: block;
}

.zoom-hint {
  position: absolute;
  bottom: 8px;
  right: 8px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 0.75rem;
  padding: 0.2rem 0.55rem;
  border-radius: 6px;
  color: #f8fafc;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

/* Comments Tab */
.comment-preview-box {
  background: rgba(15, 23, 42, 0.6);
  padding: 0.85rem 1rem;
  border-radius: 10px;
  border-left: 3px solid #f59e0b;
}

.comment-text {
  font-style: italic;
  font-size: 0.9rem;
  line-height: 1.4;
}

.report-meta {
  font-size: 0.8rem;
  color: var(--color-text-secondary);
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

/* Badges Tab */
.badges-admin-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 1.25rem;
}

.badge-admin-card {
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.badge-admin-top {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.badge-preview-circle {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(59, 130, 246, 0.15);
  color: var(--color-primary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.badge-key-tag {
  font-size: 0.7rem;
  color: var(--color-text-muted);
  font-family: monospace;
}

.badge-admin-desc {
  font-size: 0.85rem;
  color: var(--color-text-secondary);
  line-height: 1.4;
}

.badge-admin-meta {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  display: flex;
  justify-content: space-between;
}

.badge-admin-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: auto;
}

/* Tables */
.admin-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}

.admin-table th, .admin-table td {
  padding: 0.75rem 1rem;
  text-align: left;
  border-bottom: 1px solid var(--border-color);
}

.admin-table th {
  color: var(--color-text-secondary);
  font-size: 0.8rem;
  text-transform: uppercase;
}

.desc-cell {
  max-width: 250px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.table-actions {
  display: flex;
  gap: 0.5rem;
}

.btn-danger-sm {
  background: rgba(239, 68, 68, 0.15);
  color: #f87171;
  border: 1px solid rgba(239, 68, 68, 0.3);
  padding: 0.35rem 0.75rem;
  border-radius: 8px;
  font-weight: 600;
  font-size: 0.8rem;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-danger-sm:hover {
  background: #ef4444;
  color: white;
}

/* Lightbox Modal */
.lightbox-modal-wrap {
  position: relative;
  max-width: 90vw;
  max-height: 90vh;
}

.lightbox-modal-wrap .lightbox-img {
  max-width: 90vw;
  max-height: 85vh;
  object-fit: contain;
  border-radius: 12px;
}

.lightbox-close {
  position: absolute;
  top: -15px;
  right: -15px;
  background: #1e293b;
  color: white;
  border: 1px solid rgba(255, 255, 255, 0.2);
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-weight: bold;
}

/* Common form styles */
.assign-form {
  max-width: 540px;
  padding: 2rem;
  border-radius: 18px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-bottom: 1rem;
}

.form-group label {
  font-size: 0.85rem;
  color: var(--color-text-secondary);
  font-weight: 600;
}

.form-row {
  display: flex;
  gap: 1rem;
}

.flex-1 {
  flex: 1;
}

.checkbox-group {
  display: flex;
  gap: 1.5rem;
  padding: 0.75rem;
  background: var(--color-bg-surface);
  border-radius: 10px;
  border: 1px solid var(--border-color);
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.9rem;
  cursor: pointer;
}

/* Logs */
.logs-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.log-entry {
  display: flex;
  overflow: hidden;
  border-radius: 12px;
}

.log-bar {
  width: 5px;
  flex-shrink: 0;
}

.log-body {
  padding: 0.85rem 1rem;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.log-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.log-badge {
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0.2rem 0.6rem;
  border-radius: 20px;
}

.log-time {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.log-actor {
  font-size: 0.9rem;
}

.log-role {
  color: var(--color-text-muted);
}

.log-target span {
  color: var(--color-primary);
  font-weight: 600;
}

.log-details {
  font-size: 0.75rem;
  color: var(--color-text-secondary);
}

.logs-pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 1rem;
  margin-top: 1.5rem;
  color: var(--color-text-secondary);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 3.5rem 1.5rem;
  color: var(--color-text-secondary);
  border-radius: 12px;
}

.empty-state h4 {
  font-size: 1.05rem;
  color: #f8fafc;
  margin-bottom: 0.25rem;
}

.empty-sub {
  font-size: 0.85rem;
  color: #64748b;
}

.loading-state {
  text-align: center;
  padding: 3rem;
  color: var(--color-text-secondary);
}

/* Statistics Tab */
.stats-period-controls {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}

.stats-period-controls .year-select {
  padding: 0.42rem 0.9rem;
  border-radius: 10px;
  border: 1px solid var(--border-color);
  background: var(--color-bg-base);
  color: var(--color-text-primary);
  font-weight: 600;
  font-size: 0.84rem;
}

.stats-dashboard {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  gap: 0.9rem;
}

.kpi-card {
  padding: 1.15rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  border-left: 3px solid var(--color-primary);
}

.kpi-label {
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-text-secondary);
}

.kpi-value {
  font-size: 1.75rem;
  font-weight: 800;
  font-family: var(--font-heading);
  color: var(--color-text-primary);
}

.stats-two-col {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 1.25rem;
}

.stats-card-box {
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.stats-box-title {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.stats-box-title h4 {
  font-size: 1.05rem;
  margin: 0;
}

.cat-bars-list {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.cat-bar-head {
  display: flex;
  justify-content: space-between;
  font-size: 0.88rem;
  margin-bottom: 0.35rem;
}

.cat-bar-track {
  height: 10px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.07);
  overflow: hidden;
}

.cat-bar-fill {
  height: 100%;
  border-radius: 6px;
}

.cat-bar-pct {
  display: inline-block;
  margin-top: 0.2rem;
  font-size: 0.74rem;
  color: var(--color-text-muted);
}

.trend-bars-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-around;
  gap: 0.65rem;
  height: 150px;
  padding-top: 0.5rem;
}

.trend-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
}

.trend-val {
  font-size: 0.72rem;
  color: var(--color-text-secondary);
  margin-bottom: 0.25rem;
  font-weight: 600;
}

.trend-bar-track {
  flex: 1;
  width: 65%;
  max-width: 34px;
  display: flex;
  align-items: flex-end;
  background: rgba(255, 255, 255, 0.04);
  border-radius: 6px;
  overflow: hidden;
}

.trend-bar-fill {
  width: 100%;
  background: var(--color-primary);
  border-radius: 6px 6px 0 0;
}

.trend-month {
  margin-top: 0.35rem;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--color-text-secondary);
}

.top-vols-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.top-vol-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.6rem 0.75rem;
  border-radius: 10px;
  background: var(--color-bg-base);
  border: 1px solid var(--border-color);
  cursor: pointer;
  transition: border-color 0.15s;
}

.top-vol-row:hover {
  border-color: var(--color-primary);
}

.top-vol-rank {
  font-size: 1.15rem;
  width: 26px;
  text-align: center;
}

.top-vol-avatar,
.top-vol-placeholder {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  object-fit: cover;
  flex-shrink: 0;
}

.top-vol-placeholder {
  background: rgba(59, 130, 246, 0.2);
  color: #60a5fa;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
}

.top-vol-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.top-vol-info strong {
  font-size: 0.9rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.top-vol-info span {
  font-size: 0.76rem;
  color: var(--color-text-muted);
}

.hours-tag {
  background: rgba(59, 130, 246, 0.15);
  color: #60a5fa;
  font-weight: 800;
  font-size: 0.82rem;
  padding: 0.22rem 0.6rem;
  border-radius: 8px;
}

.popular-event-card {
  padding: 1rem;
  border-radius: 12px;
  background: var(--color-bg-base);
  border: 1px solid var(--border-color);
}

.popular-event-card h4 {
  font-size: 1.05rem;
  margin-bottom: 0.65rem;
}

.popular-meta {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.popular-count {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.85rem;
  color: var(--color-text-secondary);
}

/* Verification Sub-Menu & Manual Verification */
.verif-subtabs {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-bottom: 1.15rem;
}

.verif-subtab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.5rem 0.95rem;
  border-radius: 10px;
  border: 1px solid var(--border-color);
  background: rgba(255, 255, 255, 0.04);
  color: var(--color-text-secondary);
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.verif-subtab-btn:hover {
  border-color: var(--color-accent-primary, #38bdf8);
  color: var(--color-text-primary);
}

.verif-subtab-btn.active {
  background: rgba(56, 189, 248, 0.14);
  border-color: rgba(56, 189, 248, 0.5);
  color: #38bdf8;
}

.count-bubble-muted {
  background: rgba(255, 255, 255, 0.14) !important;
  color: var(--color-text-primary) !important;
}

.manual-verif-toolbar {
  padding: 1rem;
  margin-bottom: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.manual-verif-search {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  background: var(--color-bg-base);
  border: 1px solid var(--border-color);
  border-radius: 10px;
  padding: 0.5rem 0.85rem;
}

.search-icon-muted {
  color: var(--color-text-secondary);
  flex-shrink: 0;
}

.manual-verif-input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  color: var(--color-text-primary);
  font-size: 0.9rem;
}

.clear-search-btn {
  background: transparent;
  border: none;
  color: var(--color-text-secondary);
  font-size: 1.2rem;
  line-height: 1;
  cursor: pointer;
  padding: 0 0.25rem;
}

.manual-verif-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--border-color);
  background: rgba(255, 255, 255, 0.03);
  color: var(--color-text-secondary);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.filter-chip.active {
  background: rgba(56, 189, 248, 0.16);
  border-color: rgba(56, 189, 248, 0.55);
  color: #38bdf8;
}

.filter-chip-count {
  font-size: 0.72rem;
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
}

.manual-verif-list {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.manual-verif-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 0.9rem 1.1rem;
}

.manual-verif-info {
  flex: 1;
  min-width: 220px;
}

.manual-verif-title-line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.id-chip {
  font-size: 0.75rem;
  font-weight: 800;
  color: #38bdf8;
  background: rgba(56, 189, 248, 0.14);
  padding: 0.12rem 0.45rem;
  border-radius: 6px;
}

.manual-verif-name {
  font-size: 0.95rem;
  color: var(--color-text-primary);
}

.manual-verif-handle {
  font-size: 0.8rem;
  color: var(--color-text-secondary);
}

.verif-status-pill {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
}

.verif-status-pill.status-verified {
  background: rgba(16, 185, 129, 0.18);
  color: #34d399;
}

.verif-status-pill.status-pending {
  background: rgba(245, 158, 11, 0.18);
  color: #fbbf24;
}

.verif-status-pill.status-unverified {
  background: rgba(239, 68, 68, 0.16);
  color: #f87171;
}

.manual-verif-meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-top: 0.28rem;
  font-size: 0.8rem;
  color: var(--color-text-secondary);
}

.manual-verif-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.btn-manual-action {
  flex: none !important;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.9rem !important;
}

.btn-revoke-verif {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.85rem;
  border-radius: 6px;
  border: 1px solid rgba(239, 68, 68, 0.45);
  background: rgba(239, 68, 68, 0.1);
  color: #f87171;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.btn-revoke-verif:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.2);
}

.btn-manual-action:disabled,
.btn-revoke-verif:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
