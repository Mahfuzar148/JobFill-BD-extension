// JobFill BD - Bangladesh Bank (erecruitment.bb.org.bd) Site Adapter
import type { FieldEvidence } from '../content/field-extractor';
import { SiteAdapter } from './types';
import { UserProfile } from '../types/profile';
import { SelectHandler } from '../handlers/select-handler';
import { VerificationEngine } from '../validation/verification-engine';
import { toCanonicalProfile } from '../content/page-scanner';
import { resolveCanonicalValue } from '../shared/types/canonical-schema';
import { ValueNormalizer } from '../intelligence/value-normalizer';

type EduLevel = 'ssc' | 'hsc' | 'graduation' | 'masters';

const BB_EDUCATION_CONTROLS: Record<string, { level: EduLevel; field: string }> = {
  cbossc: { level: 'ssc', field: 'examination' },
  cbosscgroupsubject: { level: 'ssc', field: 'group' },
  cbosscresult: { level: 'ssc', field: 'result' },
  txtsscgpa: { level: 'ssc', field: 'gpa' },
  txtsscoutof: { level: 'ssc', field: 'gpaScale' },
  txtsscboard: { level: 'ssc', field: 'board' },
  txtsscyear: { level: 'ssc', field: 'passingYear' },
  txtsscresyear: { level: 'ssc', field: 'resultPublishDate' },
  cbohsc: { level: 'hsc', field: 'examination' },
  cbohscgroupsubject: { level: 'hsc', field: 'group' },
  cbohscresult: { level: 'hsc', field: 'result' },
  txthscgpa: { level: 'hsc', field: 'gpa' },
  txthscoutof: { level: 'hsc', field: 'gpaScale' },
  txthscboard: { level: 'hsc', field: 'board' },
  txthscyear: { level: 'hsc', field: 'passingYear' },
  txthscresyear: { level: 'hsc', field: 'resultPublishDate' },
  cbograd: { level: 'graduation', field: 'degree' },
  gradnoyear: { level: 'graduation', field: 'courseDuration' },
  cbogradgroupsubject: { level: 'graduation', field: 'subject' },
  cbogradresult: { level: 'graduation', field: 'result' },
  txtgradgpa: { level: 'graduation', field: 'gpa' },
  txtgradoutof: { level: 'graduation', field: 'gpaScale' },
  txtgradboard: { level: 'graduation', field: 'institution' },
  txtgradyear: { level: 'graduation', field: 'passingYear' },
  txtgradresyear: { level: 'graduation', field: 'resultPublishDate' },
  cbopg: { level: 'masters', field: 'degree' },
  cbopggroupsubject: { level: 'masters', field: 'subject' },
  cbopgresult: { level: 'masters', field: 'result' },
  txtpggpa: { level: 'masters', field: 'gpa' },
  txtpgoutof: { level: 'masters', field: 'gpaScale' },
  txtpgboard: { level: 'masters', field: 'institution' },
  txtpgyear: { level: 'masters', field: 'passingYear' },
  txtpgresyear: { level: 'masters', field: 'resultPublishDate' },
};

function detectBbEducationRowLevel(evidence: FieldEvidence): EduLevel | null {
  const tr = evidence.element?.closest?.('tr');
  const firstCellText = (tr?.children?.[0]?.textContent || '').toLowerCase();
  const rowAndHeader = `${firstCellText} ${evidence.tableHeader} ${evidence.parentContextText} ${evidence.name} ${evidence.id}`.toLowerCase();

  // Check Post Graduation / Masters BEFORE Graduation so "Post Graduation" never matches "Graduation"
  if (
    firstCellText.includes('post graduation') ||
    firstCellText.includes('post-graduation') ||
    firstCellText.includes('post graduate') ||
    firstCellText.includes('masters')
  ) {
    return 'masters';
  }
  if (firstCellText.includes('graduation') || firstCellText.includes('bachelor')) {
    return 'graduation';
  }
  if (firstCellText.includes('hsc') || firstCellText.includes('higher secondary') || firstCellText.includes('alim')) {
    return 'hsc';
  }
  if (firstCellText.includes('ssc') || firstCellText.includes('secondary') || firstCellText.includes('dakhil')) {
    return 'ssc';
  }

  if (/\b(?:post[_\s-]?grad|masters?|msc|mas_?4?|pg_)\b/i.test(rowAndHeader)) return 'masters';
  if (/\b(?:graduation|bachelor|grad|gra_?)\b/i.test(rowAndHeader)) return 'graduation';
  if (/\b(?:hsc|alim)\b/i.test(rowAndHeader)) return 'hsc';
  if (/\b(?:ssc|dakhil)\b/i.test(rowAndHeader)) return 'ssc';
  return null;
}

/**
 * Fallback column-index mapping for Bangladesh Bank's 10-column Educational Qualification table
 * when custom markup prevents header resolution.
 */
function inferBbEduColumnByCellIndex(el: HTMLElement | null, level: EduLevel): string | null {
  const td = el?.closest?.('td');
  const tr = td?.closest?.('tr');
  if (!td || !tr) return null;
  const cells = Array.from(tr.children).filter(
    (c): c is HTMLTableCellElement => c.tagName === 'TD' || c.tagName === 'TH'
  );
  const colIdx = cells.indexOf(td as HTMLTableCellElement);
  const isHigher = level === 'graduation' || level === 'masters';
  const inputType = (el?.getAttribute('type') || el?.tagName || '').toLowerCase();

  if (colIdx === 1 && inputType === 'select') {
    return isHigher ? `education.${level}.degree` : `education.${level}.examination`;
  }
  if (colIdx === 2 && isHigher && (inputType === 'select' || inputType === 'text')) {
    return `education.${level}.courseDuration`;
  }
  if (colIdx === 3 && (inputType === 'select' || inputType === 'text')) {
    return isHigher ? `education.${level}.subject` : `education.${level}.group`;
  }
  if (colIdx === 4 && inputType === 'select') {
    return `education.${level}.result`;
  }
  if (colIdx === 5 && inputType !== 'select') {
    return `education.${level}.gpa`;
  }
  if (colIdx === 6 && inputType !== 'select') {
    return `education.${level}.gpaScale`;
  }
  if (colIdx === 7) {
    return isHigher ? `education.${level}.institution` : `education.${level}.board`;
  }
  if (colIdx === 8) {
    return `education.${level}.passingYear`;
  }
  if (colIdx === 9) {
    return `education.${level}.resultPublishDate`;
  }
  return null;
}

function getBbEduRowElements(doc: Document): Map<EduLevel, HTMLTableRowElement> {
  const rowsByLevel = new Map<EduLevel, HTMLTableRowElement>();
  const rows = Array.from(doc.querySelectorAll<HTMLTableRowElement>('table tr'));
  for (const tr of rows) {
    // Skip outer layout wrapper rows that contain nested tables/rows (e.g. BB's 3 ancestor layout tables)
    if (tr.querySelector('table, tr')) continue;
    const firstCell = tr.children?.[0] as HTMLElement | undefined;
    if (!firstCell || firstCell.querySelector('select, input, textarea, table')) continue;
    const firstCellText = (firstCell.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!firstCellText || !tr.querySelector('select, input')) continue;
    if (
      firstCellText.includes('post graduation') ||
      firstCellText.includes('post-graduation') ||
      firstCellText.includes('post graduate')
    ) {
      if (!rowsByLevel.has('masters')) rowsByLevel.set('masters', tr);
    } else if (firstCellText.includes('graduation') || firstCellText.includes('bachelor')) {
      if (!rowsByLevel.has('graduation')) rowsByLevel.set('graduation', tr);
    } else if (firstCellText.includes('hsc') || firstCellText.includes('higher secondary') || firstCellText.includes('alim')) {
      if (!rowsByLevel.has('hsc')) rowsByLevel.set('hsc', tr);
    } else if (firstCellText.includes('ssc') || firstCellText.includes('secondary') || firstCellText.includes('dakhil')) {
      if (!rowsByLevel.has('ssc')) rowsByLevel.set('ssc', tr);
    }
  }
  return rowsByLevel;
}

function normalizeBbGradeValue(proposedValue: string, select: HTMLSelectElement): string {
  const handler = new SelectHandler();
  // If option already matches directly (e.g. First Division / Second Division / GPA(out of 5)), preserve it
  if (handler.findMatchingOption(select, proposedValue)) {
    return proposedValue;
  }

  const lowerVal = proposedValue.trim().toLowerCase();
  const looksLikeGpaOrGrade =
    lowerVal.includes('gpa') ||
    lowerVal.includes('cgpa') ||
    lowerVal.includes('grade') ||
    lowerVal.includes('appeared') ||
    /^[1-5](?:\.\d+)?$/.test(lowerVal);
  if (looksLikeGpaOrGrade) {
    const opts = Array.from(select.options).filter((o) => !o.disabled && !handler.isPlaceholderOption(o, o.index));
    const exactGrade = opts.find((o) => o.text.trim().toLowerCase() === 'grade' || o.value.trim().toLowerCase() === 'grade');
    if (exactGrade) return exactGrade.text.trim() || exactGrade.value;

    const gradeLike = opts.find((o) => /\bgrade\b|\bgpa\b|\bcgpa\b/i.test(o.text) || /^(?:grade|gpa|cgpa)$/i.test(o.value.trim()));
    if (gradeLike) return gradeLike.text.trim() || gradeLike.value;
  }

  return proposedValue;
}

function normalizeBbEducationTarget(canonicalId: string, proposedValue: string): string {
  if (proposedValue.trim() !== '1') return proposedValue;

  if (canonicalId === 'education.ssc.group' || canonicalId === 'education.hsc.group') {
    return 'Science';
  }
  if (canonicalId === 'education.graduation.degree') {
    return 'B.Sc. Eng.';
  }
  return proposedValue;
}

async function waitForInputEnabled(el: HTMLInputElement, timeoutMs: number = 600): Promise<boolean> {
  if (!el.disabled && !el.readOnly) return true;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 40));
    if (!el.disabled && !el.readOnly) return true;
  }
  return !el.disabled && !el.readOnly;
}

async function waitForBbMatchingOption(
  select: HTMLSelectElement,
  targetValue: string,
  handler: SelectHandler,
  timeoutMs: number = 2500
): Promise<boolean> {
  const hasMatch = () => handler.findMatchingOption(select, targetValue) !== null;
  if (hasMatch()) return true;

  return new Promise<boolean>((resolve) => {
    let done = false;
    const observer = new MutationObserver(() => {
      if (hasMatch()) cleanup(true);
    });
    observer.observe(select, { childList: true, subtree: true, characterData: true });

    const interval = setInterval(() => {
      if (hasMatch()) cleanup(true);
    }, 40);
    const timer = setTimeout(() => cleanup(false), timeoutMs);

    const cleanup = (matched: boolean) => {
      if (done) return;
      done = true;
      observer.disconnect();
      clearInterval(interval);
      clearTimeout(timer);
      resolve(matched);
    };
  });
}

export const BangladeshBankAdapter: SiteAdapter = {
  id: 'bangladesh_bank',
  name: 'Bangladesh Bank e-Recruitment',
  description: 'Specialized for erecruitment.bb.org.bd & state-owned bank recruitment portals',

  matchesUrl(url: string): boolean {
    if (!url) return false;
    try {
      const host = new URL(url).hostname.toLowerCase().replace(/\.+$/, '');
      return host === 'bb.org.bd' || host.endsWith('.bb.org.bd');
    } catch {
      return false;
    }
  },

  detectSite(document: Document): boolean {
    const text = (document.body?.textContent || '').toLowerCase();
    const hasBbEduMatrix =
      document.querySelector('select#cboSSC') !== null &&
      document.querySelector('select#cboGrad') !== null &&
      document.querySelector('select[id$="Result" i][onchange*="setCGPA" i]') !== null;
    return (
      hasBbEduMatrix ||
      (text.includes('bangladesh bank') && (text.includes('erecruitment') || text.includes('e-recruitment'))) ||
      text.includes('bankers selection committee') ||
      document.querySelector('form[action*="erecruitment.bb.org.bd" i], form[action*="/onlineapp/" i]') !== null
    );
  },

  preProcessForm(document: Document) {
    const collapsed = document.querySelectorAll<HTMLElement>('.collapse:not(.show), .panel-collapse:not(.in)');
    collapsed.forEach((el) => {
      el.classList.add('show', 'in');
    });
  },

  resolveFieldKey(evidence: FieldEvidence): string | null {
    const label = (evidence.label || '').toLowerCase();
    const header = (evidence.tableHeader || '').toLowerCase();
    const nameId = `${evidence.name || ''} ${evidence.id || ''}`.toLowerCase();
    const combined = `${label} ${header} ${nameId}`;
    const inputType = (evidence.inputType || '').toLowerCase();

    // Never touch passwords, captchas, or tracking passwords
    if (inputType === 'password' || /\b(?:password|retype\s*password|pass1|pass2|cpass)\b/i.test(combined)) {
      return null;
    }

    // 1. Educational Qualification Table (SSC, HSC, Graduation, Post Graduation)
    const eduLevel = detectBbEducationRowLevel(evidence);
    const mappedEducationControl = [evidence.id, evidence.name]
      .map((controlName) => BB_EDUCATION_CONTROLS[controlName.toLowerCase()])
      .find((mapping) => mapping && (!eduLevel || mapping.level === eduLevel));
    if (mappedEducationControl) {
      return `education.${mappedEducationControl.level}.${mappedEducationControl.field}`;
    }

    if (eduLevel) {
      if (/(?:result\s*published|controller\s*of\s*exam|publish.*date|pub_?date|dd\/mm\/yyyy)/i.test(combined)) {
        return `education.${eduLevel}.resultPublishDate`;
      }
      if (/(?:year\s*of\s*passing|passing\s*year|pass_?year|\byear\b.*yyyy)/i.test(combined)) {
        return `education.${eduLevel}.passingYear`;
      }
      if (/(?:board|university|institute)/i.test(combined)) {
        return eduLevel === 'ssc' || eduLevel === 'hsc'
          ? `education.${eduLevel}.board`
          : `education.${eduLevel}.institution`;
      }
      if (/(?:\bout\s*of\b|scale|gpa_?out|out_?of)/i.test(combined)) {
        return `education.${eduLevel}.gpaScale`;
      }
      if (/(?:division|class|div_?class|result_?type)/i.test(combined) && inputType === 'select') {
        return `education.${eduLevel}.result`;
      }
      if (/(?:gpa|cgpa)/i.test(combined) && inputType !== 'select') {
        return `education.${eduLevel}.gpa`;
      }
      if (/(?:year\s*of\s*study|study\s*year|duration)/i.test(combined) && (eduLevel === 'graduation' || eduLevel === 'masters')) {
        return `education.${eduLevel}.courseDuration`;
      }
      if (/(?:group|subject|major|discipline)/i.test(combined)) {
        return eduLevel === 'ssc' || eduLevel === 'hsc'
          ? `education.${eduLevel}.group`
          : `education.${eduLevel}.subject`;
      }
      if (/(?:name\s*of\s*examination|examination|\bexam\b|degree)/i.test(combined)) {
        return eduLevel === 'ssc' || eduLevel === 'hsc'
          ? `education.${eduLevel}.examination`
          : `education.${eduLevel}.degree`;
      }

      const cellFallback = inferBbEduColumnByCellIndex(evidence.element, eduLevel);
      if (cellFallback) {
        return cellFallback;
      }
    }

    // 2. Bangladesh Bank Separate Quota Yes/No Radio Groups
    if (inputType === 'radio' || inputType === 'select') {
      if (/freedom\s*fighter|son\/?daughter\s*of\s*freedom/i.test(combined)) {
        return 'bb.quota.freedomFighterChild';
      }
      if (/\btribal\b|ethnic\s*minority/i.test(combined)) {
        return 'bb.quota.tribal';
      }
      if (/\bhandicapped\b|disabled|disability/i.test(combined)) {
        return 'bb.quota.handicapped';
      }
    }

    // 3. Top Personal / Identity / Contact / Composite Address Fields
    // Match primarily against the control's own label/name/id so multi-column form rows never bleed across pairs.
    const ownTarget = `${label} ${nameId}`;
    if (/(?:nid.*birth|birth.*nid|nid_?breg|nid_?birth|\btxtnid\b)/i.test(ownTarget)) {
      return 'identity.nationalIdOrBirthReg';
    }
    if (/(?:present\s*address|p_?address|pres_?addr|\btxtpresadd\b)/i.test(ownTarget) && (inputType === 'textarea' || inputType === 'text')) {
      return 'address.present.full';
    }
    if (/(?:permanent\s*address|per_?address|perm_?addr|\btxtpermadd\b)/i.test(ownTarget) && (inputType === 'textarea' || inputType === 'text')) {
      // Distinguish "District * (Mentioned in the Permanent Address.)" from Permanent Address textarea
      if (/\bdistrict\b/i.test(ownTarget)) {
        return 'address.permanent.district';
      }
      return 'address.permanent.full';
    }
    if ((/\bdistrict\b/i.test(ownTarget) && inputType === 'select') || /\bcbodistrict\b/i.test(nameId)) {
      return 'address.permanent.district';
    }
    if (/\bemail\b|\btxtemail\b/i.test(ownTarget)) {
      return 'contact.email';
    }
    if (/(?:contact\s*number|mobile|phone|\btxtphone\b)/i.test(ownTarget)) {
      return 'contact.mobile';
    }
    if (/\bspouse|\btxthusbandname\b/i.test(ownTarget)) {
      return 'family.spouse.name.english';
    }
    if (/\bmother|\btxtmothername\b/i.test(ownTarget)) {
      return 'family.mother.name.english';
    }
    if (/\bfather|\btxtfathername\b/i.test(ownTarget)) {
      return 'family.father.name.english';
    }
    if (/(?:date\s*of\s*birth|\bdob\b|birth_?date|\btxtdatefrom\b)/i.test(ownTarget)) {
      return 'applicant.dateOfBirth';
    }
    if (/\bmarital|\bcbomarital\b/i.test(ownTarget)) {
      return 'applicant.maritalStatus';
    }
    if (/\b(?:sex|gender)\b|\brdogender\b/i.test(ownTarget)) {
      return 'applicant.gender';
    }
    if (/\bnationality\b|\btxtnationality\b/i.test(ownTarget)) {
      return 'applicant.nationality';
    }
    if (/(?:^|\b)(?:applicant'?s?\s*)?name\b/i.test(label) && !/position|father|mother|spouse|exam/i.test(label)) {
      return 'applicant.fullName.english';
    }

    return null;
  },

  resolveFieldValue(canonicalId: string, profile: UserProfile): string | undefined {
    const quota = (profile.personal?.quota || '').trim().toLowerCase();
    if (canonicalId === 'bb.quota.freedomFighterChild') {
      if (!quota) return '';
      if (quota.includes('freedom fighter') && !quota.includes('grandchild')) {
        return 'Yes';
      }
      return 'No';
    }
    if (canonicalId === 'bb.quota.tribal') {
      if (!quota) return '';
      return quota === 'tribal' ? 'Yes' : 'No';
    }
    if (canonicalId === 'bb.quota.handicapped') {
      if (!quota) return '';
      return quota === 'disabled' ? 'Yes' : 'No';
    }
    return undefined;
  },

  transformProposedValue(canonicalId: string, proposedValue: string, element: HTMLElement): string {
    if (!proposedValue) return proposedValue;

    const normalizedEducationTarget = normalizeBbEducationTarget(canonicalId, proposedValue);
    if (normalizedEducationTarget !== proposedValue) return normalizedEducationTarget;

    // BB's Division/Class/Grade dropdown uses "Grade" when result is GPA/CGPA
    if (/^education\.(?:ssc|hsc|graduation|masters)\.result$/i.test(canonicalId) && element instanceof HTMLSelectElement) {
      return normalizeBbGradeValue(proposedValue, element);
    }

    // BB Graduation/Masters generic "Honours" / "Equivalent" fallbacks when exact degree select lacks them
    if (canonicalId === 'education.graduation.degree' && element instanceof HTMLSelectElement) {
      const handler = new SelectHandler();
      if (!handler.findMatchingOption(element, proposedValue)) {
        const lower = proposedValue.trim().toLowerCase();
        if (lower === 'honours' || lower === 'hons') {
          const honsOpt = Array.from(element.options).find((o) => /\bhons\b/i.test(o.value) || /\bhons\b/i.test(o.text));
          if (honsOpt) return honsOpt.value;
        }
        if (lower === 'equivalent') {
          const othersOpt = Array.from(element.options).find((o) => o.value.toLowerCase() === 'others');
          if (othersOpt) return othersOpt.value;
        }
      }
    }

    // BB's "Out of" scale input expects single digit "5" or "4" rather than "5.00" / "4.00"
    if (/^education\.(?:ssc|hsc|graduation|masters)\.gpaScale$/i.test(canonicalId)) {
      const trimmed = proposedValue.trim();
      const scaleMatch = trimmed.match(/^([45])(?:\.0+)?$/);
      if (scaleMatch) {
        return scaleMatch[1];
      }
    }

    return proposedValue;
  },

  async resolveCascadingFields(doc: Document, profile: UserProfile): Promise<{ addressResolved: boolean; educationResolved: boolean }> {
    let educationResolved = false;
    const rowsByLevel = getBbEduRowElements(doc);
    const canonical = toCanonicalProfile(profile);
    const selectHandler = new SelectHandler();

    for (const [level, tr] of rowsByLevel.entries()) {
      const examCanonicalId =
        level === 'ssc' || level === 'hsc' ? `education.${level}.examination` : `education.${level}.degree`;
      const groupCanonicalId =
        level === 'ssc' || level === 'hsc' ? `education.${level}.group` : `education.${level}.subject`;
      const examVal = normalizeBbEducationTarget(
        examCanonicalId,
        resolveCanonicalValue(canonical, examCanonicalId)
      );
      const groupVal = normalizeBbEducationTarget(
        groupCanonicalId,
        resolveCanonicalValue(canonical, groupCanonicalId)
      );
      const resultVal = resolveCanonicalValue(canonical, `education.${level}.result`);
      const gpaVal = resolveCanonicalValue(canonical, `education.${level}.gpa`);
      const rawScaleVal = resolveCanonicalValue(canonical, `education.${level}.gpaScale`);
      const scaleMatch = rawScaleVal.trim().match(/^([45])(?:\.0+)?$/);
      const scaleVal = scaleMatch ? scaleMatch[1] : rawScaleVal;

      if (!examVal && !groupVal && !resultVal && !gpaVal) continue;

      const cells = Array.from(tr.children).filter(
        (c): c is HTMLTableCellElement => c.tagName === 'TD' || c.tagName === 'TH'
      );

      const examSelect = cells[1]?.querySelector<HTMLSelectElement>('select') || null;
      const durationSelect = cells[2]?.querySelector<HTMLSelectElement>('select') || null;
      const groupSelect = cells[3]?.querySelector<HTMLSelectElement>('select') || null;
      const resultSelect = cells[4]?.querySelector<HTMLSelectElement>('select') || null;
      const gpaInput = cells[5]?.querySelector<HTMLInputElement>('input:not([type="hidden"])') || null;
      const outOfInput = cells[6]?.querySelector<HTMLInputElement>('input:not([type="hidden"])') || null;
      const durationVal =
        level === 'graduation' || level === 'masters'
          ? resolveCanonicalValue(canonical, `education.${level}.courseDuration`)
          : '';

      // Step 1: Name of Examination -> dependent Group /Subject
      if (examSelect && examVal && !selectHandler.isAlreadyCorrect(examSelect, examVal)) {
        const examOptionReady = await waitForBbMatchingOption(examSelect, examVal, selectHandler);
        if (examOptionReady) {
          const examRes = await selectHandler.fill(examSelect, examVal, level.toUpperCase());
          if (examRes.success) {
            educationResolved = true;
          }
        }
      }

      if (durationSelect && durationVal && !selectHandler.isAlreadyCorrect(durationSelect, durationVal)) {
        const durRes = await selectHandler.fill(durationSelect, durationVal, level.toUpperCase());
        if (durRes.success) educationResolved = true;
      }

      // Step 2: Group /Subject (after Exam options load)
      if (groupSelect && groupVal && !selectHandler.findMatchingOption(groupSelect, groupVal)) {
        await waitForBbMatchingOption(groupSelect, groupVal, selectHandler);
      }
      if (groupSelect && groupVal && !selectHandler.isAlreadyCorrect(groupSelect, groupVal)) {
        const grpRes = await selectHandler.fill(groupSelect, groupVal, level.toUpperCase());
        if (grpRes.success) educationResolved = true;
      }

      // Step 3: Division/Class/Grade -> unlocks GPA/CGPA & Out of inputs
      if (resultSelect && resultVal) {
        const targetResult = normalizeBbGradeValue(resultVal, resultSelect);
        if (!selectHandler.isAlreadyCorrect(resultSelect, targetResult)) {
          const resFill = await selectHandler.fill(resultSelect, targetResult, level.toUpperCase());
          if (resFill.success) educationResolved = true;
        } else if ((gpaInput?.disabled || outOfInput?.disabled) && /grade|gpa|cgpa/i.test(targetResult)) {
          // Ensure host page onchange handler (e.g. setCGPA) ran if Grade was already selected
          resultSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }

      // Step 4: Fill GPA/CGPA and Out of once enabled
      if (gpaInput && gpaVal && (await waitForInputEnabled(gpaInput, 400))) {
        const engGpa = ValueNormalizer.toEnglishNumerals(gpaVal.trim());
        if (gpaInput.value.trim() !== engGpa) {
          VerificationEngine.setNativeInputValue(gpaInput, engGpa);
          educationResolved = true;
        }
      }
      if (outOfInput && scaleVal && (await waitForInputEnabled(outOfInput, 400))) {
        if (outOfInput.value.trim() !== scaleVal) {
          VerificationEngine.setNativeInputValue(outOfInput, scaleVal);
          educationResolved = true;
        }
      }
    }

    return { addressResolved: false, educationResolved };
  },

  postFill(document: Document, profile: UserProfile) {
    // Dispatch change events on dependent permanent/present district selectors common on BB forms
    const selects = document.querySelectorAll<HTMLSelectElement>('select[name*="district" i], select[id*="district" i]');
    selects.forEach((sel) => {
      if (sel.value) sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    void profile;
  },

  documentMappings: [
    {
      canonicalKey: 'profile.documents.photo',
      documentType: 'photo',
      fieldNames: ['photo', 'applicant_photo', 'candidate_photo', 'filePhoto', 'upload_photo'],
      fieldIds: ['photo', 'applicant_photo', 'filePhoto', 'upload_photo'],
      labelKeywords: ['Photo', 'Photograph', 'ছবি'],
      previewSelectors: ['#imgPhoto', '#photoPreview'],
      errorSelectors: ['#photoError'],
    },
    {
      canonicalKey: 'profile.documents.signature',
      documentType: 'signature',
      fieldNames: ['signature', 'sign', 'candidate_sign', 'fileSignature', 'upload_sign'],
      fieldIds: ['signature', 'sign', 'fileSignature', 'upload_sign'],
      labelKeywords: ['Signature', 'স্বাক্ষর'],
      previewSelectors: ['#imgSignature', '#signaturePreview'],
      errorSelectors: ['#sigError'],
    },
    {
      canonicalKey: 'profile.documents.cv',
      documentType: 'cv',
      fieldNames: ['cv', 'resume', 'cv_file', 'fileCv'],
      fieldIds: ['cv', 'resume', 'cv_file'],
      labelKeywords: ['CV', 'Resume', 'Curriculum Vitae'],
    },
  ],
};
