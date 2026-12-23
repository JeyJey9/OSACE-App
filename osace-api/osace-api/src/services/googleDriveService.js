// src/services/googleDriveService.js
const { getDriveClient, getDriveConfig, getOAuth2Client } = require('../config/googleDrive');
const stream = require('stream');
const axios = require('axios');

/**
 * Returneaza instanta Drive sau arunca eroare daca nu este initializat
 */
function ensureDrive() {
  const drive = getDriveClient();
  if (!drive) {
    throw new Error('Google Drive API nu este configurat corespunzator sau lipsesc credidentialele.');
  }
  return drive;
}

function escapeDriveQuery(val) {
  return String(val ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Inițiază o sesiune Google Drive Resumable Upload pentru transfer direct din browser (fără a expune token-ul OAuth2).
 */
async function createResumableUploadSession({ name, mimeType, size, parentFolderId, description, properties, origin }) {
  const oauth2Client = getOAuth2Client();
  if (!oauth2Client) {
    throw new Error('Clientul OAuth2 nu este initializat.');
  }

  const tokenRes = await oauth2Client.getAccessToken();
  const accessToken = (tokenRes && typeof tokenRes === 'object' && tokenRes.token) ? tokenRes.token : tokenRes;

  const config = getDriveConfig();
  const targetParent = parentFolderId || config.rootFolderId;

  const fileMetadata = {
    name,
    parents: targetParent ? [targetParent] : undefined,
    description: description || undefined,
    properties: properties || undefined,
  };

  const initUrl =
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,size,md5Checksum,webViewLink,webContentLink,createdTime,modifiedTime,parents';

  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mimeType || 'application/octet-stream',
    'X-Upload-Content-Length': String(size),
  };

  if (origin) {
    headers.Origin = origin;
  }

  const initRes = await axios.post(initUrl, fileMetadata, {
    headers,
    timeout: 60000,
  });

  const uploadUrl = initRes.headers.location;
  if (!uploadUrl) {
    throw new Error('Google Drive API nu a returnat URL-ul de sesiune resumable (Location header lipseste).');
  }

  return {
    uploadUrl,
    targetParent,
  };
}

/**
 * Incarca un fisier mare in Google Drive folosind protocolul Resumable Upload
 * Recomandat si necesar pentru fisiere > 5MB pentru a evita "socket hang up"
 */
async function uploadFileResumable({ name, mimeType, body, size, parentFolderId, description, properties }) {
  const oauth2Client = getOAuth2Client();
  if (!oauth2Client) {
    throw new Error('Clientul OAuth2 nu este initializat.');
  }

  const tokenRes = await oauth2Client.getAccessToken();
  const accessToken = (tokenRes && typeof tokenRes === 'object' && tokenRes.token) ? tokenRes.token : tokenRes;

  const config = getDriveConfig();
  const targetParent = parentFolderId || config.rootFolderId;

  const fileMetadata = {
    name,
    parents: targetParent ? [targetParent] : undefined,
    description: description || undefined,
    properties: properties || undefined,
  };

  // 1. Initializare sesiune de upload resumable
  const initUrl = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,size,md5Checksum,webViewLink,webContentLink,createdTime,modifiedTime,parents';
  
  const initRes = await axios.post(initUrl, fileMetadata, {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType || 'application/octet-stream',
      'X-Upload-Content-Length': String(size),
    },
    timeout: 60000,
  });

  const uploadUrl = initRes.headers.location;
  if (!uploadUrl) {
    throw new Error('Google Drive API nu a returnat URL-ul de sesiune resumable (Location header lipseste).');
  }

  // 2. Transmitere date (body Buffer sau Stream) catre URL-ul sesiunii Google
  const uploadRes = await axios.put(uploadUrl, body, {
    headers: {
      'Content-Length': String(size),
      'Content-Type': mimeType || 'application/octet-stream',
    },
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
    timeout: 0, // Fara timeout la transferul fisierului mare
  });

  return uploadRes.data;
}

/**
 * Creaza un folder in Google Drive sub un folder parinte
 * @param {string} name - Numele folderului
 * @param {string} parentFolderId - ID-ul folderului parinte (sau root folder ID)
 * @returns {Promise<Object>} Metadata folder creat
 */
async function createFolder(name, parentFolderId = null) {
  const drive = ensureDrive();
  const config = getDriveConfig();
  const targetParent = parentFolderId || config.rootFolderId;

  const fileMetadata = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    parents: targetParent ? [targetParent] : undefined,
  };

  const response = await drive.files.create({
    resource: fileMetadata,
    fields: 'id, name, mimeType, parents, webViewLink, createdTime, modifiedTime',
    supportsAllDrives: true,
  });

  return response.data;
}

/**
 * Cauta un folder dupa nume sub un parinte anume
 * @param {string} name - Numele folderului
 * @param {string} parentFolderId - ID-ul folderului parinte
 * @returns {Promise<Object|null>}
 */
async function findFolder(name, parentFolderId = null) {
  const drive = ensureDrive();
  const config = getDriveConfig();
  const targetParent = parentFolderId || config.rootFolderId;

  let query = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapeDriveQuery(name)}' and trashed = false`;
  if (targetParent) {
    query += ` and '${escapeDriveQuery(targetParent)}' in parents`;
  }

  const response = await drive.files.list({
    q: query,
    fields: 'files(id, name, mimeType, parents, webViewLink, createdTime, modifiedTime)',
    pageSize: 1,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  if (response.data.files && response.data.files.length > 0) {
    return response.data.files[0];
  }
  return null;
}

/**
 * Asigura crearea recursiva a unei cai de foldere (ex: ['00_Governance', '01_Statut'])
 * @param {string[]} pathSegments - Lista de nume de foldere
 * @param {string} rootFolderId - ID-ul folderului de start
 * @returns {Promise<Object>} Folderul final din ierarhie
 */
async function ensureFolderPath(pathSegments, rootFolderId = null) {
  const config = getDriveConfig();
  let currentParentId = rootFolderId || config.rootFolderId;
  let lastFolder = null;

  const segments = Array.isArray(pathSegments)
    ? pathSegments
    : (typeof pathSegments === 'string' ? pathSegments.split('/').filter(Boolean) : []);

  for (const segment of segments) {
    if (!segment || !segment.trim()) continue;
    const cleanSegment = segment.trim();

    let folder = await findFolder(cleanSegment, currentParentId);
    if (!folder) {
      folder = await createFolder(cleanSegment, currentParentId);
    }
    currentParentId = folder.id;
    lastFolder = folder;
  }

  return lastFolder;
}

/**
 * Incarca un fisier in Google Drive (stream-based cu suport Resumable pentru fisiere > 5MB)
 * @param {Object} params
 * @param {string} params.name - Numele fisierului
 * @param {string} params.mimeType - Tipul MIME
 * @param {ReadableStream|Buffer} params.body - Fluxul de date sau buffer
 * @param {number} [params.size] - Dimensiunea fisierului in octeti
 * @param {string} params.parentFolderId - ID folder parinte
 * @param {string} [params.description] - Descriere optionala
 * @param {Object} [params.properties] - Metadata custom
 * @returns {Promise<Object>}
 */
async function uploadFile({ name, mimeType, body, size, parentFolderId, description, properties }) {
  const config = getDriveConfig();
  const targetParent = parentFolderId || config.rootFolderId;
  const fileSize = size || (Buffer.isBuffer(body) ? body.length : null);

  // Pentru fisiere mai mari de 5MB, folosim protocolul oficial Google Resumable Upload
  // pentru a preveni 'socket hang up' / ECONNRESET generat de limita multipart a Google.
  if (fileSize && fileSize > 5 * 1024 * 1024) {
    return uploadFileResumable({
      name,
      mimeType,
      body,
      size: fileSize,
      parentFolderId: targetParent,
      description,
      properties,
    });
  }

  const drive = ensureDrive();

  // Convertim Buffer in Readable Stream daca este necesar
  let mediaStream = body;
  if (Buffer.isBuffer(body)) {
    const bufferStream = new stream.PassThrough();
    bufferStream.end(body);
    mediaStream = bufferStream;
  }

  const fileMetadata = {
    name,
    parents: targetParent ? [targetParent] : undefined,
    description: description || undefined,
    properties: properties || undefined,
  };

  const media = {
    mimeType: mimeType || 'application/octet-stream',
    body: mediaStream,
  };

  const response = await drive.files.create({
    resource: fileMetadata,
    media,
    fields: 'id, name, mimeType, size, md5Checksum, webViewLink, webContentLink, createdTime, modifiedTime, parents, imageMediaMetadata(time)',
    supportsAllDrives: true,
  });

  return response.data;
}

/**
 * Obtine metadata pentru un fisier/folder din Drive
 * @param {string} fileId - ID-ul fisierului din Drive
 * @returns {Promise<Object>}
 */
async function getFileMetadata(fileId) {
  const drive = ensureDrive();

  const response = await drive.files.get({
    fileId,
    fields: 'id, name, mimeType, size, md5Checksum, webViewLink, webContentLink, createdTime, modifiedTime, parents, trashed, description, properties, imageMediaMetadata(time)',
    supportsAllDrives: true,
  });

  return response.data;
}

/**
 * Normalizeaza headerele returnate de gaxios/googleapis (poate fi Web Fetch Headers sau plain object)
 * intr-un obiect simplu cu chei lowercase.
 * @param {Headers|Object|null|undefined} rawHeaders
 * @returns {Record<string, string>}
 */
function normalizeResponseHeaders(rawHeaders) {
  const normalized = {};
  if (!rawHeaders) return normalized;
  if (typeof rawHeaders.forEach === 'function') {
    rawHeaders.forEach((value, key) => {
      if (key) normalized[String(key).toLowerCase()] = String(value);
    });
    return normalized;
  }
  if (typeof rawHeaders.entries === 'function') {
    for (const [key, value] of rawHeaders.entries()) {
      if (key) normalized[String(key).toLowerCase()] = String(value);
    }
    return normalized;
  }
  if (typeof rawHeaders === 'object') {
    for (const [key, value] of Object.entries(rawHeaders)) {
      if (value !== undefined && value !== null) {
        normalized[String(key).toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      }
    }
  }
  return normalized;
}

/**
 * Descarca un fisier ca stream din Google Drive
 * @param {string} fileId - ID-ul fisierului din Drive
 * @param {Object} [options] - Optiuni suplimentare (headers pentru Range requests, fullResponse)
 * @returns {Promise<ReadableStream|Object>} Fluxul de descarcare sau obiectul cu stream + headers
 */
async function downloadFileStream(fileId, options = {}) {
  const drive = ensureDrive();

  const requestOptions = {
    fileId,
    alt: 'media',
    supportsAllDrives: true,
  };

  const axiosOptions = { responseType: 'stream' };
  if (options.headers) {
    axiosOptions.headers = options.headers;
  }

  const response = await drive.files.get(
    requestOptions,
    axiosOptions
  );

  if (options.fullResponse) {
    return {
      stream: response.data,
      headers: normalizeResponseHeaders(response.headers),
      status: response.status,
    };
  }

  return response.data;
}

/**
 * Sterge un fisier (mutare in Trash sau stergere definitiva)
 * @param {string} fileId - ID-ul fisierului din Drive
 * @param {boolean} [permanent=false] - True pentru stergere permanenta
 * @returns {Promise<void>}
 */
async function deleteFile(fileId, permanent = false) {
  const drive = ensureDrive();

  if (permanent) {
    await drive.files.delete({
      fileId,
      supportsAllDrives: true,
    });
  } else {
    await drive.files.update({
      fileId,
      resource: { trashed: true },
      supportsAllDrives: true,
    });
  }
}

/**
 * Muta un fisier sau folder dintr-un parinte in altul.
 * Daca oldParentId nu este furnizat sau nu corespunde parintelui real din Drive,
 * preia parintii reali prin files.get si reincearca sigur.
 * @param {string} fileId - ID-ul fisierului/folderului
 * @param {string} newParentId - ID-ul noului folder parinte
 * @param {string} [oldParentId] - ID-ul vechiului folder parinte
 * @returns {Promise<Object>}
 */
async function moveFile(fileId, newParentId, oldParentId) {
  const drive = ensureDrive();

  const tryMove = async (removeParents) => {
    const params = {
      fileId,
      addParents: newParentId,
      fields: 'id, name, parents',
      supportsAllDrives: true,
    };
    if (removeParents) {
      params.removeParents = removeParents;
    }
    const response = await drive.files.update(params);
    return response.data;
  };

  if (oldParentId && oldParentId !== newParentId) {
    try {
      return await tryMove(oldParentId);
    } catch (err) {
      // Fallback: parintii din Drive pot diferi de DB; citim parintii reali si re-executam
      const meta = await getFileMetadata(fileId);
      const currentParents = Array.isArray(meta?.parents) ? meta.parents : [];
      const toRemove = currentParents.filter((p) => p && p !== newParentId);
      if (currentParents.includes(newParentId) && toRemove.length === 0) {
        return { id: meta.id, name: meta.name, parents: currentParents };
      }
      return await tryMove(toRemove.length > 0 ? toRemove.join(',') : undefined);
    }
  }

  const meta = await getFileMetadata(fileId);
  const currentParents = Array.isArray(meta?.parents) ? meta.parents : [];
  const toRemove = currentParents.filter((p) => p && p !== newParentId);
  if (currentParents.includes(newParentId) && toRemove.length === 0) {
    return { id: meta.id, name: meta.name, parents: currentParents };
  }
  return await tryMove(toRemove.length > 0 ? toRemove.join(',') : undefined);
}

/**
 * Copiaza un fisier server-side in Google Drive (fara a descarca continutul pe VPS).
 * @param {string} fileId - ID-ul fisierului sursa din Drive
 * @param {Object} [options]
 * @param {string} [options.name] - Numele copiei
 * @param {string} [options.parentFolderId] - ID-ul folderului destinatie din Drive
 * @param {string} [options.description] - Descriere optionala
 * @param {Object} [options.properties] - Metadata custom
 * @returns {Promise<Object>}
 */
async function copyFile(fileId, { name, parentFolderId, description, properties } = {}) {
  const drive = ensureDrive();
  const config = getDriveConfig();
  const targetParent = parentFolderId || config.rootFolderId;

  const resource = {};
  if (name) resource.name = name;
  if (targetParent) resource.parents = [targetParent];
  if (description !== undefined) resource.description = description;
  if (properties !== undefined) resource.properties = properties;

  const response = await drive.files.copy({
    fileId,
    resource,
    fields: 'id, name, mimeType, size, md5Checksum, webViewLink, webContentLink, createdTime, modifiedTime, parents, imageMediaMetadata(time)',
    supportsAllDrives: true,
  });

  return response.data;
}

/**
 * Listeaza continutul unui folder din Google Drive
 * @param {string} folderId - ID-ul folderului
 * @param {Object} [options]
 * @returns {Promise<Object>}
 */
async function listFolder(folderId, options = {}) {
  const drive = ensureDrive();
  const config = getDriveConfig();
  const targetFolder = folderId || config.rootFolderId;

  const pageSize = options.pageSize || 50;
  const pageToken = options.pageToken || undefined;
  const orderBy = options.orderBy || 'folder,name';

  const query = `'${escapeDriveQuery(targetFolder)}' in parents and trashed = false`;

  const response = await drive.files.list({
    q: query,
    pageSize,
    pageToken,
    orderBy,
    fields: 'nextPageToken, files(id, name, mimeType, size, md5Checksum, webViewLink, createdTime, modifiedTime, parents, imageMediaMetadata(time))',
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  return response.data;
}

/**
 * Preia rapid datele EXIF de capturare (imageMediaMetadata.time) pentru toate fisierele dintr-un folder
 * (1 singur apel Google Drive API per 1.000 fisiere).
 * @param {string} driveFolderId
 * @returns {Promise<Map<string, {exifTime: string|null, name: string, mimeType: string, createdTime: string|null}>>}
 */
async function listFolderCaptureTimes(driveFolderId) {
  const drive = ensureDrive();
  const result = new Map();
  if (!driveFolderId) return result;

  const query = `'${escapeDriveQuery(driveFolderId)}' in parents and trashed = false`;
  let pageToken = undefined;
  let pages = 0;

  while (pages < 10) {
    pages += 1;
    const response = await drive.files.list({
      q: query,
      pageSize: 1000,
      pageToken,
      fields: 'nextPageToken, files(id, name, mimeType, imageMediaMetadata(time), createdTime)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });

    const files = Array.isArray(response?.data?.files) ? response.data.files : [];
    for (const file of files) {
      if (!file?.id) continue;
      result.set(file.id, {
        exifTime: file.imageMediaMetadata?.time || null,
        name: file.name || '',
        mimeType: file.mimeType || '',
        createdTime: file.createdTime || null,
      });
    }

    pageToken = response?.data?.nextPageToken || undefined;
    if (!pageToken) break;
  }

  return result;
}

/**
 * Redenumeste un fisier sau folder din Google Drive
 * @param {string} fileId - ID-ul fisierului/folderului din Drive
 * @param {string} newName - Noul nume
 * @returns {Promise<Object>}
 */
async function renameFolder(folderId, newName) {
  const drive = ensureDrive();
  const response = await drive.files.update({
    fileId: folderId,
    resource: { name: newName },
    fields: 'id, name, modifiedTime',
    supportsAllDrives: true,
  });
  return response.data;
}

const renameFile = renameFolder;

/**
 * Restaureaza un fisier din Trash in Google Drive
 * @param {string} fileId - ID-ul fisierului din Drive
 * @returns {Promise<Object>}
 */
async function untrashFile(fileId) {
  const drive = ensureDrive();
  const response = await drive.files.update({
    fileId,
    resource: { trashed: false },
    fields: 'id, name, trashed',
    supportsAllDrives: true,
  });
  return response.data;
}

const THUMBNAIL_CACHE_MAX = 2000;
const PREVIEW_CACHE_MAX = 250;
const THUMBNAIL_CACHE_TTL_MS = 15 * 60 * 1000;
const thumbnailCache = new Map();
const previewCache = new Map();

/**
 * Obține thumbnail/preview generat de Google Drive (ex. s480 pentru grid sau s1600 pentru HD preview)
 * cu cache LRU separat în memorie.
 * @param {string} fileId
 * @param {number} [maxSize=480]
 * @returns {Promise<{buffer: Buffer, contentType: string}|null>}
 */
async function getFileThumbnail(fileId, maxSize = 480) {
  if (!fileId) return null;

  const sizePx = maxSize >= 1000 ? 1600 : 480;
  const cache = sizePx >= 1000 ? previewCache : thumbnailCache;
  const cacheMax = sizePx >= 1000 ? PREVIEW_CACHE_MAX : THUMBNAIL_CACHE_MAX;

  const cached = cache.get(fileId);
  if (cached && cached.expiresAt > Date.now()) {
    cache.delete(fileId);
    cache.set(fileId, cached);
    return cached.value;
  }
  if (cached) {
    cache.delete(fileId);
  }

  const drive = ensureDrive();
  const metaRes = await drive.files.get({
    fileId,
    fields: 'thumbnailLink, mimeType, size',
    supportsAllDrives: true,
  });

  const { thumbnailLink, mimeType, size } = metaRes.data || {};
  let result = null;

  if (thumbnailLink) {
    const thumbUrl = thumbnailLink.replace(/=s\d+$/, `=s${sizePx}`);
    const isPublicSignedCdn = thumbUrl.includes('googleusercontent.com');

    const fetchWithAuth = async () => {
      const oauth2Client = getOAuth2Client();
      let accessToken = null;
      if (oauth2Client) {
        const tokenRes = await oauth2Client.getAccessToken();
        accessToken = (tokenRes && typeof tokenRes === 'object' && tokenRes.token) ? tokenRes.token : tokenRes;
      }
      const res = await axios.get(thumbUrl, {
        responseType: 'arraybuffer',
        timeout: 12000,
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      });
      return {
        buffer: Buffer.from(res.data),
        contentType: res.headers['content-type'] || 'image/jpeg',
      };
    };

    const fetchNoAuth = async () => {
      const resNoAuth = await axios.get(thumbUrl, {
        responseType: 'arraybuffer',
        timeout: 12000,
      });
      return {
        buffer: Buffer.from(resNoAuth.data),
        contentType: resNoAuth.headers['content-type'] || 'image/jpeg',
      };
    };

    // Signed lh3.googleusercontent.com URLs work directly without Bearer (saves a failed round-trip)
    if (isPublicSignedCdn) {
      try {
        result = await fetchNoAuth();
      } catch (_) {
        try {
          result = await fetchWithAuth();
        } catch (__) {
          result = null;
        }
      }
    } else {
      try {
        result = await fetchWithAuth();
      } catch (_) {
        try {
          result = await fetchNoAuth();
        } catch (__) {
          result = null;
        }
      }
    }
  }

  if (!result && mimeType && mimeType.startsWith('image/') && Number(size || 0) <= 5 * 1024 * 1024) {
    try {
      const mediaRes = await drive.files.get(
        { fileId, alt: 'media', supportsAllDrives: true },
        { responseType: 'arraybuffer', timeout: 15000 }
      );
      result = {
        buffer: Buffer.from(mediaRes.data),
        contentType: mimeType || 'image/jpeg',
      };
    } catch (_) {
      result = null;
    }
  }

  if (result) {
    if (cache.size >= cacheMax) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(fileId, {
      value: result,
      expiresAt: Date.now() + THUMBNAIL_CACHE_TTL_MS,
    });
  }

  return result;
}

module.exports = {
  createResumableUploadSession,
  createFolder,
  findFolder,
  ensureFolderPath,
  uploadFile,
  getFileMetadata,
  downloadFileStream,
  getFileThumbnail,
  deleteFile,
  moveFile,
  copyFile,
  listFolder,
  listFolderCaptureTimes,
  renameFolder,
  renameFile,
  untrashFile,
};


