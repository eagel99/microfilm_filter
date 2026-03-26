// =====================================================
// Microfilm Archive - Parsing, Filtering & Rendering
// =====================================================

// --- Known newspapers (longest first for greedy matching) ---
const KNOWN_NEWSPAPERS = [
  'ידיעות אחרונות', 'ידעות אחרונות',
  'מעריב סופשבוע', 'מעריב',
  'הפועל הצעיר', 'הד ההגנה',
  'עלון הפלמח', 'על המשמר',
  'The Voice of Jacob', 'New York Times',
  'Jewish Chronicle',
  'הארץ', 'מחניים', 'במה',
];

// --- Known supplements / sections ---
const KNOWN_SUPPLEMENTS = [
  'המוסף לשבת', 'מוסף לשבת', 'מוסף לחג', 'מוסף חג',
  'מוסף ספרים', '7 ימים', 'שבעה ימים',
  'תרבות וספרות', 'ספרות ואמנות', 'ספרות וספרים',
  'אמנות, תרבות, ספרים', 'אמנות תרבות ספרים',
  'דה מרקר', 'גלריה', 'נשים', 'ממון',
  '24 שעות', 'עסקים', 'רק בריאות', 'מחול',
  'ספרים',
];

// --- Month name mappings ---
const HEBREW_MONTHS = {
  'ינואר': 1, 'פברואר': 2, 'מרץ': 3, 'אפריל': 4,
  'מאי': 5, 'יוני': 6, 'יולי': 7, 'אוגוסט': 8,
  'ספטמבר': 9, 'אוקטובר': 10, 'וקטובר': 10,
  'נובמבר': 11, 'דצמבר': 12,
};
const ENGLISH_MONTHS = {
  'january': 1, 'jan': 1, 'february': 2, 'feb': 2,
  'march': 3, 'april': 4, 'may': 5, 'june': 6,
  'july': 7, 'august': 8, 'september': 9,
  'october': 10, 'november': 11, 'december': 12, 'dec': 12,
};

// Date regex: D.M.YYYY or D.M.YY (dots separator)
const DATE_REGEX = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/;
// Date regex for dates embedded in a longer part
const DATE_IN_TEXT = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})/;
// Hebrew month + year pattern
const HEB_MONTH_YEAR = new RegExp(
  '(' + Object.keys(HEBREW_MONTHS).join('|') + ')\\s+(\\d{4})', 'i'
);
// Page patterns
const PAGE_REGEX = /^(עמ['\.\s]?|ע['\.\s]|p\.\s*)(.+)$/i;

function normalizeYear(y) {
  const n = parseInt(y, 10);
  if (n >= 100) return n;
  return n >= 30 ? 1900 + n : 2000 + n;
}

function parseDate(str) {
  const m = str.match(DATE_REGEX);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const year = normalizeYear(m[3]);
    return { day, month, year, raw: str, iso: `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}` };
  }
  return null;
}

function extractScanDate(folderParts) {
  let year = null, month = null;
  for (const part of folderParts) {
    const y = parseInt(part, 10);
    if (y >= 2020 && y <= 2030) { year = y; continue; }
    // "09_September" pattern
    const numMonth = part.match(/^(\d{2})\s*[_\-]\s*(\w+)$/i);
    if (numMonth) { month = parseInt(numMonth[1], 10); continue; }
    // "01 JAN" or "02 FEB" pattern
    const shortMonth = part.match(/^(\d{2})\s+(\w+)$/i);
    if (shortMonth) {
      const mn = shortMonth[2].toLowerCase();
      if (ENGLISH_MONTHS[mn]) { month = ENGLISH_MONTHS[mn]; continue; }
      // Try partial match
      for (const [k, v] of Object.entries(ENGLISH_MONTHS)) {
        if (k.startsWith(mn.toLowerCase()) || mn.toLowerCase().startsWith(k)) { month = v; break; }
      }
      continue;
    }
    const lp = part.toLowerCase();
    if (ENGLISH_MONTHS[lp]) { month = ENGLISH_MONTHS[lp]; continue; }
    if (HEBREW_MONTHS[part]) { month = HEBREW_MONTHS[part]; continue; }
  }
  if (year) {
    return { year, month, display: month ? `${month}/${year}` : `${year}` };
  }
  return null;
}

function getFileExtension(fileName) {
  const m = fileName.match(/\.([a-zA-Z0-9]+)$/);
  return m ? m[1].toLowerCase() : '';
}

function getCollectionFromPath(folderParts) {
  const skip = ['2023','2024','2025','2026','My Scans'];
  const meaningful = folderParts.filter(p => {
    if (skip.includes(p)) return false;
    if (/^\d{2}\s*[_\-]?\s*\w+$/.test(p)) return false;
    if (ENGLISH_MONTHS[p.toLowerCase()]) return false;
    if (HEBREW_MONTHS[p]) return false;
    if (/^\d{4}$/.test(p)) return false;
    return true;
  });
  return meaningful.join(' / ') || '';
}

function parseFilePath(fullPath) {
  const basePath = 'C:\\Users\\Public\\Desktop\\scan\\';
  const relativePath = fullPath.replace(basePath, '');
  const pathParts = relativePath.split('\\');
  const fileName = pathParts[pathParts.length - 1];
  const folderParts = pathParts.slice(0, -1);
  const scanDate = extractScanDate(folderParts);
  const collection = getCollectionFromPath(folderParts);
  const ext = getFileExtension(fileName);

  // Remove extension (handle double extensions like .pdf.tmp)
  let nameNoExt = fileName.replace(/\.[^.]+$/, '');
  // Also strip trailing sequence numbers like " 2" at end for duplicates like "file.png 2.png"
  nameNoExt = nameNoExt.replace(/\.png$/, '').replace(/\.jpg$/, '').replace(/\.pdf$/, '');

  const result = {
    fullPath,
    fileName,
    relativePath,
    newspaper: '',
    date: null,
    dateStr: '',
    supplement: '',
    title: '',
    author: '',
    page: '',
    scanDate: scanDate ? scanDate.display : '',
    scanYear: scanDate ? scanDate.year : null,
    fileType: ext,
    collection,
    extra: [],
  };

  // Split by underscores
  let parts = nameNoExt.split('_').map(p => p.trim()).filter(p => p.length > 0);

  // --- 1. Extract PAGE ---
  const pageParts = [];
  const remaining = [];
  for (const part of parts) {
    const pm = part.match(PAGE_REGEX);
    if (pm) {
      pageParts.push(pm[2].trim());
    } else if (/^(p|P)\.\s*\d/.test(part)) {
      pageParts.push(part.replace(/^(p|P)\.\s*/, ''));
    } else {
      remaining.push(part);
    }
  }
  result.page = pageParts.join(', ');
  parts = remaining;

  // Also extract page from last part if it has embedded page (like "ה1", "ב8")
  if (!result.page && parts.length > 0) {
    const lastPart = parts[parts.length - 1];
    const embPage = lastPart.match(/^([הבגדוזחטיכלמנסעפצקרשת]['\.]?)(\d+.*)$/);
    if (embPage && lastPart.length <= 5) {
      result.page = lastPart;
      parts.pop();
    }
  }

  // --- 2. Extract DATE ---
  let dateFound = false;
  const partsAfterDate = [];
  for (let i = 0; i < parts.length; i++) {
    if (!dateFound) {
      const d = parseDate(parts[i]);
      if (d) {
        result.date = d;
        result.dateStr = parts[i];
        dateFound = true;
        continue;
      }
      // Check for date embedded in part with trailing text
      const inText = parts[i].match(DATE_IN_TEXT);
      if (inText && !dateFound) {
        const d2 = parseDate(inText[0]);
        if (d2) {
          result.date = d2;
          result.dateStr = inText[0];
          dateFound = true;
          // Keep remaining text as a separate part
          const leftover = parts[i].replace(inText[0], '').trim();
          if (leftover) partsAfterDate.push(leftover);
          continue;
        }
      }
      // Hebrew month + year pattern (e.g., "אוקטובר 1957")
      const hm = parts[i].match(HEB_MONTH_YEAR);
      if (hm && !dateFound) {
        const monthNum = HEBREW_MONTHS[hm[1]];
        const year = parseInt(hm[2], 10);
        result.date = { day: 1, month: monthNum, year, raw: parts[i], iso: `${year}-${String(monthNum).padStart(2,'0')}-01` };
        result.dateStr = parts[i];
        dateFound = true;
        continue;
      }
    }
    partsAfterDate.push(parts[i]);
  }
  parts = partsAfterDate;

  // --- 3. Extract NEWSPAPER ---
  let newspaperFound = false;
  const partsAfterNewspaper = [];
  for (let i = 0; i < parts.length; i++) {
    if (!newspaperFound) {
      const partClean = parts[i].replace(/-$/, '').trim();
      for (const np of KNOWN_NEWSPAPERS) {
        if (partClean === np || parts[i] === np || parts[i].startsWith(np + '-') || parts[i].startsWith(np + ' ')) {
          result.newspaper = np === 'ידעות אחרונות' ? 'ידיעות אחרונות' : np;
          newspaperFound = true;
          // Keep anything after newspaper name
          const leftover = parts[i].replace(np, '').replace(/^[-\s]+/, '').trim();
          if (leftover) partsAfterNewspaper.push(leftover);
          break;
        }
      }
      if (newspaperFound) continue;
    }
    partsAfterNewspaper.push(parts[i]);
  }
  parts = partsAfterNewspaper;

  // --- 4. Extract SUPPLEMENT ---
  let supplementFound = false;
  const partsAfterSupplement = [];
  for (const part of parts) {
    if (!supplementFound) {
      let found = false;
      for (const sup of KNOWN_SUPPLEMENTS) {
        if (part === sup || part.startsWith(sup)) {
          result.supplement = sup;
          supplementFound = true;
          found = true;
          const leftover = part.replace(sup, '').trim();
          if (leftover) partsAfterSupplement.push(leftover);
          break;
        }
      }
      if (found) continue;
    }
    partsAfterSupplement.push(part);
  }
  parts = partsAfterSupplement;

  // --- 5. Remaining parts → title, author, extras ---
  // Filter out volume/issue markers like "שנת 33", "כרך 4", "חוברת ג"
  const titleParts = [];
  for (const part of parts) {
    if (/^שנת\s+\d+/.test(part) || /^כרך\s+\d+/.test(part) || /^חוברת\s+/.test(part)) {
      result.extra.push(part);
    } else if (/^תשר?[יבגדהוזחט]/.test(part) || /^תש[א-ת]{1,2}$/.test(part)) {
      result.extra.push(part);
    } else if (/^\d+$/.test(part) && part.length <= 3) {
      // Likely issue number or page sequence
      result.extra.push(part);
    } else if (/^\d+-\d+$/.test(part) && part.length <= 7) {
      result.extra.push(part);
    } else {
      titleParts.push(part);
    }
  }

  if (titleParts.length === 1) {
    result.title = titleParts[0];
  } else if (titleParts.length === 2) {
    result.title = titleParts[0];
    result.author = titleParts[1];
  } else if (titleParts.length >= 3) {
    result.title = titleParts.slice(0, -1).join(' / ');
    result.author = titleParts[titleParts.length - 1];
  }

  // If no title but we have extra, use first extra as title
  if (!result.title && result.extra.length > 0) {
    result.title = result.extra.shift();
  }

  return result;
}

// =====================================================
// State
// =====================================================
let allItems = [];
let filteredItems = [];
let currentPage = 1;
const PAGE_SIZE = 50;

// =====================================================
// Initialize
// =====================================================
function init() {
  allItems = RAW_FILE_PATHS.map(parseFilePath);
  populateFilters();
  applyFilters();
  bindEvents();
}

function populateFilters() {
  // Newspapers
  const newspapers = [...new Set(allItems.map(i => i.newspaper).filter(Boolean))].sort();
  const npSelect = document.getElementById('filter-newspaper');
  newspapers.forEach(np => {
    const opt = document.createElement('option');
    opt.value = np; opt.textContent = np;
    npSelect.appendChild(opt);
  });

  // Supplements
  const supplements = [...new Set(allItems.map(i => i.supplement).filter(Boolean))].sort();
  const supSelect = document.getElementById('filter-supplement');
  supplements.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s; opt.textContent = s;
    supSelect.appendChild(opt);
  });

  // File types
  const types = [...new Set(allItems.map(i => i.fileType).filter(Boolean))].sort();
  const ftContainer = document.getElementById('filter-filetypes');
  types.forEach(t => {
    const label = document.createElement('label');
    label.className = 'checkbox-label';
    label.innerHTML = `<input type="checkbox" value="${t}" checked> .${t}`;
    ftContainer.appendChild(label);
  });

  // Scan years
  const years = [...new Set(allItems.map(i => i.scanYear).filter(Boolean))].sort();
  const sySelect = document.getElementById('filter-scan-year');
  years.forEach(y => {
    const opt = document.createElement('option');
    opt.value = y; opt.textContent = y;
    sySelect.appendChild(opt);
  });

  // Collections
  const collections = [...new Set(allItems.map(i => i.collection).filter(Boolean))].sort();
  const colSelect = document.getElementById('filter-collection');
  collections.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c; opt.textContent = c;
    colSelect.appendChild(opt);
  });

  // Date range display
  const pubYears = allItems.map(i => i.date ? i.date.year : null).filter(Boolean);
  if (pubYears.length) {
    document.getElementById('year-from').value = Math.min(...pubYears);
    document.getElementById('year-to').value = Math.max(...pubYears);
  }
}

function applyFilters() {
  const keyword = document.getElementById('filter-keyword').value.trim().toLowerCase();
  const newspaper = document.getElementById('filter-newspaper').value;
  const supplement = document.getElementById('filter-supplement').value;
  const scanYear = document.getElementById('filter-scan-year').value;
  const collection = document.getElementById('filter-collection').value;
  const yearFrom = parseInt(document.getElementById('year-from').value) || 0;
  const yearTo = parseInt(document.getElementById('year-to').value) || 9999;

  const checkedTypes = [...document.querySelectorAll('#filter-filetypes input:checked')].map(cb => cb.value);

  filteredItems = allItems.filter(item => {
    // Keyword
    if (keyword) {
      const searchStr = [item.newspaper, item.title, item.author, item.supplement, item.collection, item.fileName].join(' ').toLowerCase();
      if (!searchStr.includes(keyword)) return false;
    }
    // Newspaper
    if (newspaper && item.newspaper !== newspaper) return false;
    // Supplement
    if (supplement && item.supplement !== supplement) return false;
    // Scan year
    if (scanYear && item.scanYear !== parseInt(scanYear)) return false;
    // Collection
    if (collection && item.collection !== collection) return false;
    // File type
    if (checkedTypes.length > 0 && item.fileType && !checkedTypes.includes(item.fileType)) return false;
    // Date range
    if (item.date) {
      if (item.date.year < yearFrom || item.date.year > yearTo) return false;
    }
    return true;
  });

  // Sort
  const sortBy = document.getElementById('sort-select').value;
  filteredItems.sort((a, b) => {
    if (sortBy === 'date-asc') {
      return (a.date ? a.date.iso : 'z') < (b.date ? b.date.iso : 'z') ? -1 : 1;
    } else if (sortBy === 'date-desc') {
      return (a.date ? a.date.iso : '') > (b.date ? b.date.iso : '') ? -1 : 1;
    } else if (sortBy === 'newspaper') {
      return (a.newspaper || 'ת').localeCompare(b.newspaper || 'ת', 'he');
    } else if (sortBy === 'title') {
      return (a.title || 'ת').localeCompare(b.title || 'ת', 'he');
    }
    return 0;
  });

  currentPage = 1;
  renderResults();
}

function renderResults() {
  const container = document.getElementById('results-grid');
  const countEl = document.getElementById('results-count');
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredItems.slice(start, start + PAGE_SIZE);

  countEl.textContent = `${filteredItems.length} תוצאות`;

  if (filteredItems.length === 0) {
    container.innerHTML = '<div class="no-results">לא נמצאו תוצאות</div>';
    document.getElementById('pagination').innerHTML = '';
    return;
  }

  const viewMode = document.querySelector('.view-btn.active')?.dataset.view || 'grid';
  container.className = viewMode === 'list' ? 'results-container list-view' : 'results-container grid-view';

  container.innerHTML = pageItems.map((item, idx) => {
    const fileIcon = getFileIcon(item.fileType);
    const dateDisplay = item.date ? formatDate(item.date) : '';

    return `
      <div class="result-card" data-index="${start + idx}">
        <div class="card-icon">${fileIcon}</div>
        <div class="card-body">
          ${item.newspaper ? `<div class="card-newspaper">${escHtml(item.newspaper)}</div>` : ''}
          ${dateDisplay ? `<div class="card-date">📅 ${escHtml(dateDisplay)}</div>` : ''}
          ${item.supplement ? `<div class="card-supplement">📑 ${escHtml(item.supplement)}</div>` : ''}
          ${item.title ? `<div class="card-title">${escHtml(item.title)}</div>` : ''}
          ${item.author ? `<div class="card-author">✍️ ${escHtml(item.author)}</div>` : ''}
          ${item.page ? `<div class="card-page">עמ׳ ${escHtml(item.page)}</div>` : ''}
          ${item.collection ? `<div class="card-collection">📁 ${escHtml(item.collection)}</div>` : ''}
          ${item.scanDate ? `<div class="card-scan-date">🗓️ נסרק: ${escHtml(item.scanDate)}</div>` : ''}
          <div class="card-file">${escHtml(item.fileName)}</div>
        </div>
      </div>`;
  }).join('');

  renderPagination();
}

function renderPagination() {
  const totalPages = Math.ceil(filteredItems.length / PAGE_SIZE);
  const container = document.getElementById('pagination');
  if (totalPages <= 1) { container.innerHTML = ''; return; }

  let html = '';
  if (currentPage > 1) html += `<button class="page-btn" data-page="${currentPage-1}">→</button>`;
  const start = Math.max(1, currentPage - 3);
  const end = Math.min(totalPages, currentPage + 3);
  for (let i = start; i <= end; i++) {
    html += `<button class="page-btn ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
  }
  if (currentPage < totalPages) html += `<button class="page-btn" data-page="${currentPage+1}">←</button>`;
  container.innerHTML = html;
}

function formatDate(d) {
  return `${d.day}.${d.month}.${d.year}`;
}

function getFileIcon(ext) {
  const icons = { pdf: '📄', png: '🖼️', jpg: '🖼️', jpeg: '🖼️', tif: '🖼️', tiff: '🖼️', pptx: '📊', xlsx: '📊', lnk: '🔗' };
  return icons[ext] || '📁';
}

function escHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// =====================================================
// Event Binding
// =====================================================
function bindEvents() {
  document.getElementById('filter-keyword').addEventListener('input', debounce(applyFilters, 300));
  document.getElementById('filter-newspaper').addEventListener('change', applyFilters);
  document.getElementById('filter-supplement').addEventListener('change', applyFilters);
  document.getElementById('filter-scan-year').addEventListener('change', applyFilters);
  document.getElementById('filter-collection').addEventListener('change', applyFilters);
  document.getElementById('year-from').addEventListener('change', applyFilters);
  document.getElementById('year-to').addEventListener('change', applyFilters);
  document.getElementById('sort-select').addEventListener('change', applyFilters);

  document.getElementById('filter-filetypes').addEventListener('change', applyFilters);

  document.getElementById('btn-clear').addEventListener('click', () => {
    document.getElementById('filter-keyword').value = '';
    document.getElementById('filter-newspaper').value = '';
    document.getElementById('filter-supplement').value = '';
    document.getElementById('filter-scan-year').value = '';
    document.getElementById('filter-collection').value = '';
    const pubYears = allItems.map(i => i.date ? i.date.year : null).filter(Boolean);
    document.getElementById('year-from').value = pubYears.length ? Math.min(...pubYears) : '';
    document.getElementById('year-to').value = pubYears.length ? Math.max(...pubYears) : '';
    document.querySelectorAll('#filter-filetypes input').forEach(cb => cb.checked = true);
    applyFilters();
  });

  // Pagination
  document.getElementById('pagination').addEventListener('click', e => {
    if (e.target.dataset.page) {
      currentPage = parseInt(e.target.dataset.page);
      renderResults();
      document.getElementById('results-grid').scrollIntoView({ behavior: 'smooth' });
    }
  });

  // View toggle
  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderResults();
    });
  });

  // Sidebar toggle on mobile
  document.getElementById('sidebar-toggle')?.addEventListener('click', () => {
    document.querySelector('.sidebar').classList.toggle('open');
  });

  // Export CSV
  document.getElementById('btn-export')?.addEventListener('click', exportCSV);
}

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

function exportCSV() {
  const BOM = '\uFEFF';
  const header = 'עיתון,תאריך,מוסף,כותרת,מחבר,עמוד,סוג קובץ,תאריך סריקה,אוסף,שם קובץ,נתיב מלא\n';
  const rows = filteredItems.map(i =>
    [i.newspaper, i.dateStr, i.supplement, i.title, i.author, i.page, i.fileType, i.scanDate, i.collection, i.fileName, i.fullPath]
      .map(v => `"${(v || '').replace(/"/g, '""')}"`)
      .join(',')
  ).join('\n');
  const blob = new Blob([BOM + header + rows], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'microfilm_archive.csv';
  a.click();
}

// =====================================================
// Boot
// =====================================================
document.addEventListener('DOMContentLoaded', init);
