// JobFill BD - Layer 2: 12-Evidence Field Extractor
// Implements Part D of Master Engineering Specification:
// Extracts 12 evidence signals per DOM element with strict safety filtering
// (excludes CAPTCHA, OTP, Password, Submit, Hidden, and Readonly inputs).

import { safeEscape } from '../utils/dom';
import { ValueNormalizer } from '../intelligence/value-normalizer';

export interface FieldEvidence {
  element: HTMLElement;
  selector: string;
  tagName: string;
  inputType: string;
  name: string;
  id: string;
  label: string;
  placeholder: string;
  ariaLabel: string;
  ariaLabelledBy: string;
  title: string;
  legend: string;
  tableHeader: string;
  parentContextText: string;
  options: Array<{ value: string; text: string }>;
  maxLength: number;
  pattern: string;
  isRequired: boolean;
  isReadOnly: boolean;
  isDisabled: boolean;
  currentValue: string;
}

export class FieldExtractor {
  public static isCaptchaInput(el: HTMLInputElement): boolean {
    if (el.type !== 'text' && el.type !== 'number' && el.type !== 'tel') return false;
    const labels = Array.from(el.labels || [], (label) => label.textContent).join(' ');
    const signature = `${el.name} ${el.id} ${el.placeholder} ${el.getAttribute('aria-label') || ''} ${labels}`;
    return /captcha|\b(?:validation|val)[_\s-]?code\b/i.test(signature);
  }

  // Checks if an element is a prohibited/unsafe field
  public static isSafeEditableField(el: HTMLElement): boolean {
    if (el.closest('[id^="jobfill-"], [data-jobfill-ext], .jobfill-modal, .jobfill-floating-widget')) {
      return false;
    }
    const tagName = el.tagName.toLowerCase();
    const role = (el.getAttribute('role') || '').toLowerCase();
    const isCustomAriaDropdown = (tagName === 'div' || tagName === 'span') && (role === 'combobox' || role === 'listbox');
    const isContentEditable = el.isContentEditable || el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '';
    if (!['input', 'select', 'textarea'].includes(tagName) && !isCustomAriaDropdown && !isContentEditable) return false;

    const inputType = (el.getAttribute('type') || (tagName === 'select' ? 'select' : tagName === 'textarea' ? 'textarea' : isCustomAriaDropdown ? 'custom-dropdown' : isContentEditable ? 'contenteditable' : 'text')).toLowerCase();

    // Absolute exclusions per safety policy
    if (['hidden', 'password', 'submit', 'button', 'reset', 'file', 'image'].includes(inputType)) {
      return false;
    }

    const name = (el.getAttribute('name') || '').toLowerCase();
    const id = (el.id || '').toLowerCase();
    const placeholder = (el.getAttribute('placeholder') || '').toLowerCase();
    const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();

    const signature = `${name} ${id} ${placeholder} ${ariaLabel}`;

    // Exclude CAPTCHA & OTP
    if ((el instanceof HTMLInputElement && this.isCaptchaInput(el)) || signature.includes('captcha') || signature.includes('otp') || signature.includes('security_code') || signature.includes('verification_code')) {
      return false;
    }

    // Exclude search bars & filters
    if (inputType === 'search' || signature.includes('search') || signature.includes('filter')) {
      return false;
    }

    // Check visibility
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }

    const rect = el.getBoundingClientRect();
    const isJSDOM = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
    if (!isJSDOM && rect.width === 0 && rect.height === 0) {
      return false;
    }

    return true;
  }

  // Generates unique CSS selector
  public static computeUniqueSelector(el: HTMLElement): string {
    if (el.id) return `#${safeEscape(el.id)}`;
    if (el.getAttribute('name')) return `[name="${safeEscape(el.getAttribute('name')!)}"]`;

    let path = el.tagName.toLowerCase();
    let parent = el.parentElement;
    while (parent && parent !== document.body) {
      if (parent.id) {
        path = `#${safeEscape(parent.id)} > ${path}`;
        break;
      }
      const idx = Array.from(parent.children).indexOf(el) + 1;
      path = `${parent.tagName.toLowerCase()} > ${path}:nth-child(${idx})`;
      parent = parent.parentElement;
    }
    return path;
  }

  // Extracts all 12 evidence signals from an element
  public static extractEvidence(el: HTMLElement): FieldEvidence {
    const tagName = el.tagName.toLowerCase();
    const isContentEditable = el.isContentEditable || el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '';
    const inputType = (el.getAttribute('type') || (tagName === 'select' ? 'select' : tagName === 'textarea' ? 'textarea' : isContentEditable ? 'contenteditable' : 'text')).toLowerCase();
    const name = el.getAttribute('name') || '';
    const id = el.id || '';
    const placeholder = el.getAttribute('placeholder') || '';
    const ariaLabel = el.getAttribute('aria-label') || '';
    const ariaLabelledBy = el.getAttribute('aria-labelledby') || '';
    const title = el.getAttribute('title') || '';
    const maxLength = parseInt(el.getAttribute('maxlength') || '0', 10);
    const pattern = el.getAttribute('pattern') || '';
    const isRequired = el.hasAttribute('required') || el.getAttribute('aria-required') === 'true';
    const isReadOnly = (el as HTMLInputElement).readOnly || el.hasAttribute('readonly');
    const isDisabled = (el as HTMLInputElement).disabled || el.hasAttribute('disabled');
    const currentValue = (el as HTMLInputElement).value || (isContentEditable ? (el.textContent || '') : '');

    // Evidence 1: Label
    let label = '';
    if (id) {
      const lblEl = document.querySelector(`label[for="${safeEscape(id)}"]`);
      if (lblEl) label = lblEl.textContent || '';
    }
    if (!label) {
      const parentLabel = el.closest('label');
      if (parentLabel) label = parentLabel.textContent || '';
    }
    if (!label && ariaLabelledBy) {
      const labelledText = ariaLabelledBy
        .split(/\s+/)
        .map((refId) => document.getElementById(refId)?.textContent?.trim() || '')
        .filter(Boolean)
        .join(' ');
      if (labelledText) label = labelledText;
    }
    if (!label) {
      const prevEl = el.previousElementSibling;
      if (prevEl && prevEl.tagName.toLowerCase() === 'label') {
        const prevFor = prevEl.getAttribute('for');
        if (!prevFor || prevFor === id) {
          label = prevEl.textContent || '';
        }
      }
    }
    if (!label) {
      // Modern Bootstrap/Tailwind/React wrapper fallback when container wraps a single field control
      const fieldGroup = el.closest('.form-group, .mb-3, .form-field, .field-wrapper, .field-row, .input-group, .control-group');
      if (fieldGroup) {
        const groupControls = fieldGroup.querySelectorAll('input:not([type="hidden"]), select, textarea');
        if (groupControls.length === 1) {
          const groupLabel = fieldGroup.querySelector('label, .field-label, .control-label, .col-form-label');
          if (groupLabel && !groupLabel.contains(el)) {
            const lblFor = groupLabel.getAttribute('for');
            if (!lblFor || !id || lblFor === id) {
              label = groupLabel.textContent || '';
            }
          }
        }
      }
    }

    // Evidence 8: Fieldset Legend
    let legend = '';
    const fieldset = el.closest('fieldset');
    if (fieldset) {
      const legendEl = fieldset.querySelector('legend');
      if (legendEl) legend = legendEl.textContent || '';
    }

    // Evidence 9: Table Header (handles both two-column Label:Control tables and multi-column colspan/rowspan grids)
    let tableHeader = '';
    const td = el.closest('td');
    if (td) {
      const tr = td.closest('tr');
      // Only treat previous sibling TD as field label when it directly precedes the cell
      // (skipping at most punctuation/colon spacer cells) and does NOT contain or sit after other form controls.
      let prevTd = td.previousElementSibling;
      while (prevTd) {
        if (prevTd.querySelector('input:not([type="hidden"]), select, textarea')) {
          prevTd = null;
          break;
        }
        if (/[a-zA-Z0-9\u0980-\u09FF]/.test(prevTd.textContent || '')) {
          break;
        }
        prevTd = prevTd.previousElementSibling;
      }
      const hasExplicitFieldLabel = Boolean(label);
      if (prevTd) {
        tableHeader = (prevTd.textContent || '').trim();
        if (!hasExplicitFieldLabel) label = tableHeader;
      }

      // Compute 2D header grid accounting for colSpan / rowSpan (e.g. Grade colspan="2" over GPA/CGPA & Out of)
      const table = el.closest('table');
      if (table && tr) {
        const rows = Array.from(table.querySelectorAll('tr')).filter((row) => row.closest('table') === table);
        const grid: Array<Array<HTMLTableCellElement | null>> = [];
        let targetVisualCol = -1;
        let targetRowIdx = -1;

        for (let rIdx = 0; rIdx < rows.length; rIdx++) {
          if (!grid[rIdx]) grid[rIdx] = [];
          let cIdx = 0;
          const cells = Array.from(rows[rIdx].children).filter(
            (c): c is HTMLTableCellElement => c.tagName === 'TD' || c.tagName === 'TH'
          );
          for (const cell of cells) {
            while (grid[rIdx][cIdx]) cIdx++;
            const rowSpan = Math.max(1, Number(cell.getAttribute('rowspan') || 1));
            const colSpan = Math.max(1, Number(cell.getAttribute('colspan') || 1));
            if (cell === td) {
              targetVisualCol = cIdx;
              targetRowIdx = rIdx;
            }
            for (let dr = 0; dr < rowSpan; dr++) {
              if (!grid[rIdx + dr]) grid[rIdx + dr] = [];
              for (let dc = 0; dc < colSpan; dc++) {
                grid[rIdx + dr][cIdx + dc] = cell;
              }
            }
            cIdx += colSpan;
          }
        }

        const rowHasInteractiveControl = (rowEl: HTMLTableRowElement): boolean =>
          Array.from(rowEl.children).some((c) =>
            Boolean(c.querySelector('input:not([type="hidden"]), select, textarea'))
          );

        const colHeaders: string[] = [];
        if (targetVisualCol >= 0 && targetRowIdx > 0) {
          const seenHeaderCells = new Set<HTMLTableCellElement>();
          for (let r = 0; r < targetRowIdx; r++) {
            const headerCell = grid[r]?.[targetVisualCol];
            if (!headerCell || seenHeaderCells.has(headerCell)) continue;
            const hasControl = Boolean(headerCell.querySelector('input:not([type="hidden"]), select, textarea'));
            const isExplicitHeaderRow =
              headerCell.tagName === 'TH' ||
              Boolean(headerCell.closest('thead')) ||
              !rowHasInteractiveControl(rows[r]);
            // Stop treating rows below the first data row as column headers unless marked with <th>/<thead>
            const allRowsAboveControlFree = rows.slice(0, r + 1).every((aboveRow) => !rowHasInteractiveControl(aboveRow));
            const inHeaderSection =
              Boolean(headerCell.closest('thead')) || headerCell.tagName === 'TH' || r <= 1 || allRowsAboveControlFree;
            if (inHeaderSection && !hasControl && isExplicitHeaderRow) {
              const txt = (headerCell.textContent || '').replace(/\s+/g, ' ').trim();
              if (txt && !colHeaders.includes(txt)) {
                colHeaders.push(txt);
              }
              seenHeaderCells.add(headerCell);
            }
          }
        }

        // First cell in same row as level/row context (e.g. "SSC/Equivalent", "Post Graduation"),
        // ONLY when table has column headers (matrix table) or no earlier control sits before `td` in the row.
        const rowCells = Array.from(tr.children).filter(
          (c): c is HTMLTableCellElement => c.tagName === 'TD' || c.tagName === 'TH'
        );
        const tdRowPos = rowCells.indexOf(td as HTMLTableCellElement);
        const hasEarlierControlInRow =
          tdRowPos > 1 &&
          rowCells.slice(1, tdRowPos).some((c) => Boolean(c.querySelector('input:not([type="hidden"]), select, textarea')));
        const firstCell = tr.children[0] as HTMLElement | undefined;
        let rowLevelLabel = '';
        if (
          firstCell &&
          firstCell !== td &&
          !firstCell.querySelector('input, select, textarea') &&
          (colHeaders.length > 0 || !hasEarlierControlInRow)
        ) {
          rowLevelLabel = (firstCell.textContent || '').replace(/\s+/g, ' ').trim();
        }

        if (colHeaders.length > 0) {
          const combinedHeader = [rowLevelLabel, ...colHeaders].filter(Boolean).join(' ');
          tableHeader =
            tableHeader && !combinedHeader.toLowerCase().includes(tableHeader.toLowerCase())
              ? `${tableHeader} ${combinedHeader}`.trim()
              : combinedHeader;
          // In a matrix table with explicit column headers, the column header is the specific field label
          if (!hasExplicitFieldLabel) {
            label = colHeaders[colHeaders.length - 1];
          }
        } else if (rowLevelLabel && !tableHeader.includes(rowLevelLabel)) {
          tableHeader = `${tableHeader} ${rowLevelLabel}`.trim();
        }
      }
    }

    // Evidence 10: Parent Context (walk up ancestors to find nearest section heading or sibling header bar)
    let parentContextText = '';
    const headingSelector =
      'legend, .edu-header, .address-col-title, .card-title, .card-header, .section-title, .form-header-bar, .form-section-title, caption, h1, h2, h3, h4, h5, h6';
    const siblingHeadingSelector =
      'legend, .edu-header, .address-col-title, .card-title, .card-header, .section-title, .form-header-bar, .form-section-title, h1, h2, h3, h4, h5, h6';

    let current: HTMLElement | null = el.parentElement;
    for (let depth = 0; depth < 8 && current && current !== document.body && current !== document.documentElement; depth++) {
      // 1. Check previous sibling of current container (e.g. <div class="form-header-bar">Title</div><table>...</table>)
      const prevSib = current.previousElementSibling;
      if (prevSib && prevSib.matches(siblingHeadingSelector)) {
        const txt = (prevSib.textContent || '').trim();
        if (txt) {
          parentContextText = txt;
          break;
        }
      }

      // 2. Check heading within current container, provided current isn't a multi-section form wrapper
      const subBlocks = current.querySelectorAll('.edu-block, .address-col, fieldset');
      if (subBlocks.length <= 1) {
        const heading = current.querySelector(headingSelector);
        if (heading) {
          const txt = (heading.textContent || '').trim();
          if (txt) {
            parentContextText = txt;
            break;
          }
        }
      }

      current = current.parentElement;
    }

    // Evidence 12: Select Options
    const options: Array<{ value: string; text: string }> = [];
    if (tagName === 'select') {
      const select = el as HTMLSelectElement;
      for (const opt of Array.from(select.options)) {
        if (!opt.disabled && opt.value !== '') {
          options.push({ value: opt.value, text: opt.text });
        }
      }
    }

    return {
      element: el,
      selector: this.computeUniqueSelector(el),
      tagName,
      inputType,
      name,
      id,
      label: ValueNormalizer.cleanText(label),
      placeholder: ValueNormalizer.cleanText(placeholder),
      ariaLabel: ValueNormalizer.cleanText(ariaLabel),
      ariaLabelledBy,
      title: ValueNormalizer.cleanText(title),
      legend: ValueNormalizer.cleanText(legend),
      tableHeader: ValueNormalizer.cleanText(tableHeader),
      parentContextText: ValueNormalizer.cleanText(parentContextText),
      options,
      maxLength,
      pattern,
      isRequired,
      isReadOnly,
      isDisabled,
      currentValue,
    };
  }
}
