// JobFill BD - Native Select / Dropdown Control Handler
// Handles native <select> elements, bilingual Bangla-English matching,
// Examination equivalence (SSC <-> S.S.C, HSC <-> H.S.C, Dakhil, O-Level, Vocational),
// GPA scale translation, dependent cascading dropdowns, and dedicated select debug reporting.

import { ControlHandler, ControlFillResult } from './types';
import { OptionMatcher } from '../intelligence/option-matcher';
import { BILINGUAL_EQUIVALENTS, EXAMINATION_EQUIVALENTS } from '../engine/dropdownMatcher';
import { ValueNormalizer } from '../intelligence/value-normalizer';

export interface SelectDebugReportItem {
  section: string;
  field: string;
  savedValue: string;
  availableOptions: Array<{ value: string; text: string }>;
  selectedOption: string | null;
  result:
    | 'Successfully Selected'
    | 'No matching option'
    | 'Profile value missing'
    | 'Unsupported custom dropdown'
    | 'Website rejected selection'
    | 'Dependent options not loaded';
  details?: string;
}

export class SelectHandler implements ControlHandler {
  public readonly controlType = 'select';
  private static readonly noLabels = new Set(['no', 'n', 'false', 'না', 'নেই']);
  private static readonly notApplicableLabels = new Set(['notapplicable', 'notavailable', 'na', 'none', 'কোনটিইনয়', 'প্রযোজ্যনয়', 'প্রযোজ্যনয়']);
  private static readonly noQuotaLabels = new Set(['general', 'nonquota', 'noquota', 'generalnonquota', 'সাধারণ']);

  // Global debug report registry for Examination and other critical dropdowns
  public static readonly debugReports: SelectDebugReportItem[] = [];

  public static clearDebugReports(): void {
    SelectHandler.debugReports.length = 0;
  }

  public static getDebugReports(): SelectDebugReportItem[] {
    return [...SelectHandler.debugReports];
  }

  public canHandle(el: HTMLElement): boolean {
    return el instanceof HTMLSelectElement || el.tagName.toLowerCase() === 'select';
  }

  // Normalizes options by stripping dots, dashes, slashes, whitespace, and parentheses
  public static normalizeOptionKey(s: string): string {
    return (s || '')
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[\s\-_.\/():,;|]+/g, '')
      .trim();
  }

  public static isAbsenceLabel(label: string, isQuota = false): boolean {
    const key = this.normalizeOptionKey(label);
    return this.noLabels.has(key) || this.notApplicableLabels.has(key) || (isQuota && this.noQuotaLabels.has(key));
  }

  public static findAbsenceOption(select: HTMLSelectElement, isQuota = false): HTMLOptionElement | undefined {
    const options = Array.from(select.options).filter((option) =>
      option.value.trim() && !option.disabled && !option.closest('optgroup[disabled]')
    );
    const preferredLabels = isQuota ? this.notApplicableLabels : this.noLabels;
    return options.find((option) => preferredLabels.has(this.normalizeOptionKey(option.text))) ??
      options.find((option) => this.isAbsenceLabel(option.text, isQuota));
  }

  // Detects if all non-placeholder options are strictly boolean Yes/No equivalents
  public static isYesNoSelect(select: HTMLSelectElement): boolean {
    if (!select || !select.options) return false;
    const handler = new SelectHandler();
    const validOpts = Array.from(select.options).filter(
      (o) => !o.disabled && !handler.isPlaceholderOption(o, o.index)
    );
    if (validOpts.length < 2 || validOpts.length > 3) return false;

    const yesTokens = new Set(['yes', 'y', '1', 'true', 'হ্যাঁ', 'আছে', 'have']);
    const noTokens = new Set(['0', '2']);

    let sawYes = false;
    let sawNo = false;
    for (const o of validOpts) {
      const t = (o.text || '').trim().toLowerCase();
      const v = (o.value || '').trim().toLowerCase();
      const isYes = yesTokens.has(t) || yesTokens.has(v);
      const isNo = this.isAbsenceLabel(t) || this.isAbsenceLabel(v) || noTokens.has(v);
      if (!isYes && !isNo) return false;
      if (isYes) sawYes = true;
      if (isNo) sawNo = true;
    }
    return sawYes && sawNo;
  }

  // Detects if the currently selected option is merely a default placeholder (e.g. "Select", "--Select--", "0", "-1", "")
  public isPlaceholderOption(opt: HTMLOptionElement | undefined, index: number): boolean {
    if (!opt || opt.disabled) return true;
    if (opt.value.trim() && SelectHandler.isAbsenceLabel(opt.text)) return false;

    const val = (opt.value || '').trim().toLowerCase();
    const text = (opt.text || '').trim().toLowerCase();

    const optIndex = index >= 0 ? index : opt.index;
    if (optIndex === 0 && (!val || val === '0' || val === '-1' || val === '-')) return true;
    if (
      optIndex === 0 &&
      /^(?:[-–—\s]*(?:select|choose|please\s*select|নির্বাচন\s*করুন|বাছাই\s*করুন)(?:\s+(?:one|option|any))?[-–—\s]*|[-–—]{2,})$/i.test(
        text
      )
    ) {
      return true;
    }

    const placeholderWords = ['select', 'choose', 'none', '--', 'নির্বাচন', 'বাছাই', 'প্রযোজ্য নয়'];
    const isValPlaceholder = val === '' || val === '0' || val === '-1' || val === '-' || placeholderWords.some((w) => val === w);
    const isTextPlaceholder = placeholderWords.some((w) => text.startsWith(w) || text === w);

    return isValPlaceholder && isTextPlaceholder;
  }

  public getCurrentValue(el: HTMLElement): string {
    const select = el as HTMLSelectElement;
    if (!select || !select.options) return '';

    const selectedOpt =
      select.selectedIndex >= 0 && select.options[select.selectedIndex]
        ? select.options[select.selectedIndex]
        : select.selectedOptions?.[0];
    if (!selectedOpt || this.isPlaceholderOption(selectedOpt, select.selectedIndex)) {
      return '';
    }

    return (selectedOpt.text || selectedOpt.value || '').trim();
  }

  public isAlreadyCorrect(el: HTMLElement, proposedValue: string): boolean {
    const select = el as HTMLSelectElement;
    if (!select || !select.options || select.selectedIndex < 0) return false;

    const currentOpt = select.options[select.selectedIndex] || select.selectedOptions?.[0];
    if (this.isPlaceholderOption(currentOpt, select.selectedIndex)) {
      return false; // Not filled yet
    }

    const matched = this.findMatchingOption(select, proposedValue);
    if (!matched) return false;

    return select.selectedIndex === matched.index || select.value === matched.value;
  }

  public findMatchingOption(
    select: HTMLSelectElement,
    targetValue: string
  ): HTMLOptionElement | null {
    if (!targetValue) return null;

    const options = Array.from(select.options).filter((o) => !o.disabled && !this.isPlaceholderOption(o, o.index));
    const rawTarget = targetValue.trim();
    const normTarget = ValueNormalizer.cleanText(targetValue);
    const keyTarget = SelectHandler.normalizeOptionKey(targetValue);
    const englishTarget = ValueNormalizer.toEnglishNumerals(normTarget);
    const isQuota = /quota/i.test(`${select.name} ${select.id}`);

    // 1. Exact case-insensitive value or text match
    for (const opt of options) {
      const valTrim = opt.value.trim();
      const textTrim = opt.text.trim();
      if (
        valTrim.toLowerCase() === rawTarget.toLowerCase() ||
        textTrim.toLowerCase() === rawTarget.toLowerCase()
      ) {
        return opt;
      }
    }

    // 2. Strict stripped-punctuation key match (e.g. "SSC" matches "S.S.C", "HSC" matches "H.S.C")
    for (const opt of options) {
      const valKey = SelectHandler.normalizeOptionKey(opt.value);
      const textKey = SelectHandler.normalizeOptionKey(opt.text);
      if (valKey === keyTarget || textKey === keyTarget) {
        return opt;
      }
    }

    // 3. Strict Examination Equivalents matching
    // (Ensures SSC matches S.S.C, but NOT S.S.C Vocational or Dakhil or O-Level)
    for (const [, aliases] of Object.entries(EXAMINATION_EQUIVALENTS)) {
      const targetMatchesGroup = aliases.some(
        (a) => SelectHandler.normalizeOptionKey(a) === keyTarget || ValueNormalizer.cleanText(a) === normTarget
      );
      if (targetMatchesGroup) {
        for (const opt of options) {
          const optValKey = SelectHandler.normalizeOptionKey(opt.value);
          const optTextKey = SelectHandler.normalizeOptionKey(opt.text);
          if (
            aliases.some(
              (a) =>
                SelectHandler.normalizeOptionKey(a) === optValKey ||
                SelectHandler.normalizeOptionKey(a) === optTextKey
            )
          ) {
            return opt;
          }
        }
      }
    }

    // 4. Bilingual dictionary equivalence (Boards, Religions, Genders, Quotas, etc.)
    for (const [group, aliases] of Object.entries(BILINGUAL_EQUIVALENTS)) {
      if (group === 'general_quota' && !isQuota) continue;
      const targetMatchesGroup = aliases.some(
        (a) =>
          ValueNormalizer.cleanText(a) === normTarget ||
          SelectHandler.normalizeOptionKey(a) === keyTarget
      );
      if (targetMatchesGroup) {
        for (const opt of options) {
          const normVal = ValueNormalizer.cleanText(opt.value);
          const normText = ValueNormalizer.cleanText(opt.text);
          const valKey = SelectHandler.normalizeOptionKey(opt.value);
          const textKey = SelectHandler.normalizeOptionKey(opt.text);
          if (
            aliases.some(
              (a) =>
                ValueNormalizer.cleanText(a) === normVal ||
                ValueNormalizer.cleanText(a) === normText ||
                SelectHandler.normalizeOptionKey(a) === valKey ||
                SelectHandler.normalizeOptionKey(a) === textKey
            )
          ) {
            return opt;
          }
        }
      }
    }

    // Quota choices can have similar wording and different eligibility criteria.
    if (isQuota) return null;

    // 5. GPA / Numeric scales (e.g. "GPA 5" or "5.00" matches "GPA (out of 5)")
    // Guarded so years/numbers like "2015" or "2024" never accidentally match GPA scale options.
    const isGpaKeywordTarget = /(?:c?gpa|scale|out of|জিপিএ|সিজিপিএ)/i.test(englishTarget);
    const isGpaScale5 =
      /^5(?:\s+0+)?$/.test(englishTarget) ||
      (isGpaKeywordTarget && /(?:^|\s)5(?:\s+0+)?(?:\s|$)/.test(englishTarget));
    const isGpaScale4 =
      /^4(?:\s+0+)?$/.test(englishTarget) ||
      (isGpaKeywordTarget && /(?:^|\s)4(?:\s+0+)?(?:\s|$)/.test(englishTarget));
    const matchesScaleOption = (o: HTMLOptionElement, digit: '4' | '5') => {
      const txt = ValueNormalizer.toEnglishNumerals(ValueNormalizer.cleanText(o.text));
      const val = ValueNormalizer.toEnglishNumerals(ValueNormalizer.cleanText(o.value));
      const hasScaleWord = /(?:c?gpa|scale|out of|জিপিএ|সিজিপিএ)/i.test(txt) || /(?:c?gpa|scale|out of)/i.test(val);
      const exactScale = new RegExp(`^${digit}(?:\\s+0+)?$`);
      const scaleWithDigit = new RegExp(`(?:^|\\s)${digit}(?:\\s+0+)?(?:\\s|$)`);
      return exactScale.test(txt) || exactScale.test(val) || (hasScaleWord && (scaleWithDigit.test(txt) || scaleWithDigit.test(val)));
    };
    if (isGpaScale5) {
      const opt5 = options.find((o) => matchesScaleOption(o, '5'));
      if (opt5) return opt5;
    }
    if (isGpaScale4) {
      const opt4 = options.find((o) => matchesScaleOption(o, '4'));
      if (opt4) return opt4;
    }

    // 6. Substring inclusion match (guarded against cross-examination, short-token, gender, and polarity mismatches)
    const isExamTarget = ['ssc', 'hsc', 'dakhil', 'alim'].includes(keyTarget);
    if (!isExamTarget && normTarget.length >= 3) {
      const hasNegPolarity = (s: string) =>
        /\b(?:non|not|unmarried)\b|\bnon(?=departmental|quota|govt|government|cadre)/i.test(s);
      const hasGenderConflict = (a: string, b: string) =>
        (a === 'male' && b.includes('female')) || (b === 'male' && a.includes('female'));
      for (const opt of options) {
        const normVal = ValueNormalizer.cleanText(opt.value);
        const normText = ValueNormalizer.cleanText(opt.text);
        const valMatch =
          normVal.length >= 3 &&
          !hasGenderConflict(normTarget, normVal) &&
          hasNegPolarity(normTarget) === hasNegPolarity(normVal) &&
          (normVal.includes(normTarget) || normTarget.includes(normVal));
        const textMatch =
          normText.length >= 3 &&
          !hasGenderConflict(normTarget, normText) &&
          hasNegPolarity(normTarget) === hasNegPolarity(normText) &&
          (normText.includes(normTarget) || normTarget.includes(normText));
        if (valMatch || textMatch) {
          return opt;
        }
      }
    }

    return null;
  }

  // Extracts contextual section name for debugging
  private inferSectionName(select: HTMLSelectElement): string {
    const nameId = `${select.name} ${select.id}`.toLowerCase();
    if (nameId.includes('ssc')) return 'SSC';
    if (nameId.includes('hsc')) return 'HSC';
    if (nameId.includes('grad') || nameId.includes('gra')) return 'Graduation';
    if (nameId.includes('mast') || nameId.includes('mas')) return 'Masters';

    const sectionEl = select.closest('.edu-block, fieldset, table, .section');
    if (sectionEl) {
      const heading = sectionEl.querySelector('.edu-header, legend, h1, h2, h3, h4, h5, .section-title');
      if (heading) {
        const txt = (heading.textContent || '').toUpperCase();
        if (txt.includes('SSC')) return 'SSC';
        if (txt.includes('HSC')) return 'HSC';
        if (txt.includes('GRADUATION')) return 'Graduation';
        if (txt.includes('MASTERS')) return 'Masters';
      }
    }
    return 'General';
  }

  public async fill(
    el: HTMLElement,
    proposedValue: string,
    sectionHint?: string
  ): Promise<ControlFillResult> {
    const select = el as HTMLSelectElement;
    if (!select || !select.options) {
      return {
        success: false,
        element: el,
        status: 'Fill Failed',
        message: 'Element is not an HTMLSelectElement.',
        appliedValue: proposedValue,
      };
    }

    const sectionName = sectionHint || this.inferSectionName(select);
    const fieldName = (select.labels?.[0]?.textContent || select.name || select.id || 'Dropdown').trim();
    const availableOpts = Array.from(select.options).map((o) => ({ value: o.value, text: o.text }));

    if (!proposedValue || proposedValue.trim() === '') {
      SelectHandler.debugReports.push({
        section: sectionName,
        field: fieldName,
        savedValue: '',
        availableOptions: availableOpts,
        selectedOption: null,
        result: 'Profile value missing',
        details: 'PROFILE_DATA_MISSING: No examination or select value saved in the active user profile.',
      });
      return {
        success: false,
        element: select,
        status: 'Fill Failed',
        message: 'PROFILE_DATA_MISSING: No value found in active profile.',
        appliedValue: '',
      };
    }

    // Bounded wait for dependent options if select currently has only placeholder/empty options
    if (select.options.length <= 1) {
      await SelectHandler.waitForOptions(select, select.options.length, 1200);
    }

    // Re-snapshot available options after potential async population
    const currentOptions = Array.from(select.options).map((o) => ({ value: o.value, text: o.text }));

    if (select.options.length <= 1 && this.isPlaceholderOption(select.options[0], 0)) {
      SelectHandler.debugReports.push({
        section: sectionName,
        field: fieldName,
        savedValue: proposedValue,
        availableOptions: currentOptions,
        selectedOption: null,
        result: 'Dependent options not loaded',
        details: `OPTIONS_NOT_LOADED: Dropdown options did not load within timeout (count: ${select.options.length}).`,
      });
      return {
        success: false,
        element: select,
        status: 'Fill Failed',
        message: `OPTIONS_NOT_LOADED: Dropdown options failed to load within timeout.`,
        appliedValue: '',
      };
    }

    const matchedOpt = this.findMatchingOption(select, proposedValue);
    if (!matchedOpt) {
      SelectHandler.debugReports.push({
        section: sectionName,
        field: fieldName,
        savedValue: proposedValue,
        availableOptions: currentOptions,
        selectedOption: null,
        result: 'No matching option',
        details: `OPTION_NOT_FOUND: Available options: ${currentOptions.map((o) => o.text).join(', ')}`,
      });

      return {
        success: false,
        element: select,
        status: 'Fill Failed',
        message: `OPTION_NOT_FOUND: No matching option found for "${proposedValue}" among ${select.options.length} options.`,
        appliedValue: proposedValue,
      };
    }

    try {
      try {
        const prototype = window.HTMLSelectElement?.prototype;
        const descriptor = prototype ? Object.getOwnPropertyDescriptor(prototype, 'value') : null;
        if (descriptor && descriptor.set) {
          descriptor.set.call(select, matchedOpt.value);
        } else {
          select.value = matchedOpt.value;
        }
      } catch {
        select.value = matchedOpt.value;
      }

      select.selectedIndex = matchedOpt.index;
      for (const opt of Array.from(select.options)) {
        opt.selected = opt === matchedOpt;
      }

      // Dispatch standard DOM events to trigger any cascading listeners
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      select.dispatchEvent(new Event('blur', { bubbles: true }));

      // Host page jQuery compatibility (used widely across Teletalk portals)
      try {
        if (typeof (window as any).$ === 'function') {
          (window as any).$(select).trigger('change');
        }
      } catch {
        // Safe ignore in isolated/test environments
      }

      // Short tick wait for reactive framework sync / cascading listeners
      await new Promise((r) => setTimeout(r, 8));

      const isVerified = this.verify(select, proposedValue);
      if (isVerified) {
        SelectHandler.debugReports.push({
          section: sectionName,
          field: fieldName,
          savedValue: proposedValue,
          availableOptions: availableOpts,
          selectedOption: matchedOpt.text,
          result: 'Successfully Selected',
          details: `Selected option index ${matchedOpt.index} (value: "${matchedOpt.value}", text: "${matchedOpt.text}").`,
        });

        return {
          success: true,
          element: select,
          status: 'Filled',
          message: `FILLED_VERIFIED: Option "${matchedOpt.text}" successfully selected.`,
          appliedValue: matchedOpt.text || matchedOpt.value,
        };
      } else {
        SelectHandler.debugReports.push({
          section: sectionName,
          field: fieldName,
          savedValue: proposedValue,
          availableOptions: availableOpts,
          selectedOption: select.value,
          result: 'Website rejected selection',
          details: `FRAMEWORK_UPDATE_FAILED: Selection reverted by host page scripts. Expected: "${matchedOpt.text}", got: "${select.value}".`,
        });

        return {
          success: false,
          element: select,
          status: 'Fill Failed',
          message: 'FRAMEWORK_UPDATE_FAILED: Selected dropdown option reverted by host website.',
          appliedValue: select.value,
        };
      }
    } catch (err: any) {
      SelectHandler.debugReports.push({
        section: sectionName,
        field: fieldName,
        savedValue: proposedValue,
        availableOptions: availableOpts,
        selectedOption: null,
        result: 'Unsupported custom dropdown',
        details: `Exception: ${err.message}`,
      });

      return {
        success: false,
        element: select,
        status: 'Fill Failed',
        message: `Select fill error: ${err.message}`,
        appliedValue: proposedValue,
      };
    }
  }

  public verify(el: HTMLElement, proposedValue: string): boolean {
    const select = el as HTMLSelectElement;
    if (!select || !select.options) return false;

    const matched = this.findMatchingOption(select, proposedValue);
    if (!matched) return false;

    return select.selectedIndex === matched.index || select.value === matched.value;
  }

  // Observable wait for dependent dropdown options to populate
  public static async waitForOptions(
    select: HTMLSelectElement,
    initialCount: number,
    timeoutMs: number = 800
  ): Promise<boolean> {
    if (select.options.length > initialCount && select.options.length > 1) {
      return true;
    }

    return new Promise<boolean>((resolve) => {
      let done = false;
      const obs = new MutationObserver(() => {
        if (select.options.length !== initialCount && select.options.length > 1) {
          cleanup(true);
        }
      });
      obs.observe(select, { childList: true, subtree: true });

      // Polling fallback for frameworks that mutate select options directly without childList mutations
      const interval = setInterval(() => {
        if (select.options.length !== initialCount && select.options.length > 1) {
          cleanup(true);
        }
      }, 50);

      const timer = setTimeout(() => cleanup(false), timeoutMs);

      const cleanup = (res: boolean) => {
        if (!done) {
          done = true;
          obs.disconnect();
          clearInterval(interval);
          clearTimeout(timer);
          resolve(res);
        }
      };
    });
  }

  // Cascading dependent dropdown runner
  public static async fillCascadingPair(
    parentSelect: HTMLSelectElement,
    parentVal: string,
    childSelect: HTMLSelectElement,
    childVal: string,
    timeoutMs: number = 1000
  ): Promise<boolean> {
    const handler = new SelectHandler();
    const parentRes = await handler.fill(parentSelect, parentVal);
    if (!parentRes.success) return false;

    // Observable wait for child dropdown options to load
    await SelectHandler.waitForOptions(childSelect, childSelect.options.length, timeoutMs);

    const childRes = await handler.fill(childSelect, childVal);
    return childRes.success;
  }
}
