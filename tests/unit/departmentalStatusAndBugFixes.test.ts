import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createEmptyProfile, sampleDemoProfile } from '../../src/types/defaults';
import { PersonalProfileSchema, resolveCanonicalValue } from '../../src/shared/types/canonical-schema';
import { applyCanonicalProfileFieldUpdate, normalizeLoadedProfile } from '../../src/services/storage';
import { PageScanner, toCanonicalProfile } from '../../src/content/page-scanner';
import { FieldExtractor } from '../../src/content/field-extractor';
import { VerificationEngine } from '../../src/validation/verification-engine';
import { SelectHandler, CustomDropdownHandler, RadioHandler, DateHandler, ControlHandlerRouter } from '../../src/handlers';
import { OptionMatcher } from '../../src/intelligence/option-matcher';
import { matchDropdownOption } from '../../src/engine/dropdownMatcher';
import { PersonalInfoPage } from '../../src/dashboard/pages/PersonalInfoPage';

describe('Departmental Status (Not Applicable) & Autofill Bug Fixes', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = '';
  });

  it('defaults departmentalStatus to "Not Applicable" across profiles, schema, canonical mapping, and UI', () => {
    const empty = createEmptyProfile('Test User');
    expect(empty.personal.departmentalStatus).toBe('Not Applicable');
    expect(sampleDemoProfile.personal.departmentalStatus).toBe('Not Applicable');

    const parsed = PersonalProfileSchema.parse({
      fullName: { english: 'APPLICANT NAME', bangla: '' },
      fatherName: { english: 'FATHER NAME', bangla: '' },
      motherName: { english: 'MOTHER NAME', bangla: '' },
      dateOfBirth: '1998-05-15',
      gender: 'Male',
      religion: 'Islam',
      maritalStatus: 'Single',
      spouseName: { english: '', bangla: '' },
      identities: {},
      contact: { mobile: '01712345678', email: 'test@example.com' },
    });
    expect(parsed.departmentalStatus).toBe('Not Applicable');

    const blankDept = { ...sampleDemoProfile, personal: { ...sampleDemoProfile.personal, departmentalStatus: '' as const } };
    const canonical = toCanonicalProfile(blankDept);
    expect(canonical.personal.departmentalStatus).toBe('Not Applicable');
    expect(resolveCanonicalValue(canonical, 'applicant.departmentalStatus')).toBe('Not Applicable');
    expect(resolveCanonicalValue(canonical, 'employment.departmentalCandidate')).toBe('Not Applicable');
    expect(resolveCanonicalValue(canonical, 'personal.departmental_status')).toBe('Not Applicable');

    const updated = createEmptyProfile('Updater');
    expect(applyCanonicalProfileFieldUpdate(updated, 'employment.departmentalCandidate', 'Government Employee')).toBe(true);
    expect(updated.personal.departmentalStatus).toBe('Government Employee');
    expect(applyCanonicalProfileFieldUpdate(updated, 'personal.departmental_status', 'Not Applicable')).toBe(true);
    expect(updated.personal.departmentalStatus).toBe('Not Applicable');

    const html = renderToStaticMarkup(React.createElement(PersonalInfoPage, { profile: empty, onChange: () => {} }));
    expect(html).toContain('value="Not Applicable" selected=""');
    expect(html).toContain('Not Applicable (প্রযোজ্য নয়)');
    expect(html).toContain('Departmental Candidate');
    expect(html).not.toContain('No (না)');

    const legacyLoaded = normalizeLoadedProfile({
      id: 'legacy_no',
      profileName: 'Legacy Profile',
      personal: { applicantNameEn: 'TEST', departmentalStatus: 'No' },
      address: {},
      ssc: {},
    });
    expect(legacyLoaded.personal.departmentalStatus).toBe('Not Applicable');

    const legacyHtml = renderToStaticMarkup(
      React.createElement(PersonalInfoPage, {
        profile: { ...empty, personal: { ...empty.personal, departmentalStatus: 'No' } },
        onChange: () => {},
      })
    );
    expect(legacyHtml).toContain('value="Not Applicable" selected=""');
  });

  it('selects Not Applicable on Teletalk dep_status / departmental_status selects for both "Not Applicable" and legacy "No"', async () => {
    document.body.innerHTML = `
      <form>
        <label for="dep_status">Departmental Status</label>
        <select id="dep_status" name="dep_status">
          <option value="">Select</option>
          <option value="1">Govt. Employee</option>
          <option value="2">Semi Govt. Employee</option>
          <option value="3">Autonomous</option>
          <option value="4">Departmental Candidate</option>
          <option value="None">Not Applicable</option>
        </select>
      </form>
    `;
    for (const status of ['Not Applicable', 'No', ''] as const) {
      const sel = document.getElementById('dep_status') as HTMLSelectElement;
      sel.selectedIndex = 0;
      const profile = { ...sampleDemoProfile, personal: { ...sampleDemoProfile.personal, departmentalStatus: status } };
      const scan = await PageScanner.scanPage(profile);
      const item = scan.planItems.find((i) => i.selector === '#dep_status');
      expect(item).toBeDefined();
      await VerificationEngine.executePlan(`dept_${status || 'empty'}`, [item!]);
      expect(sel.value).toBe('None');
      expect(sel.options[sel.selectedIndex].text).toBe('Not Applicable');
    }
  });

  it('handles option value="0" with text "Not Applicable" as a real choice and maps Not Applicable <-> No on forms without Not Applicable', async () => {
    document.body.innerHTML = `
      <form>
        <label for="departmental_status">Departmental Status</label>
        <select id="departmental_status" name="departmental_status">
          <option value="">Select</option>
          <option value="0">Not Applicable</option>
          <option value="1">Departmental Candidate</option>
        </select>
        <label for="dept_legacy">Departmental Status</label>
        <select id="dept_legacy" name="dept_status">
          <option value="">Select</option>
          <option value="No">No</option>
          <option value="Government Employee">Government Employee</option>
        </select>
        <fieldset>
          <legend>Are you a Departmental Candidate?</legend>
          <label><input type="radio" name="dept_cand" value="Yes" id="dept_y"> Yes</label>
          <label><input type="radio" name="dept_cand" value="No" id="dept_n"> No</label>
        </fieldset>
      </form>
    `;
    const scan = await PageScanner.scanPage(sampleDemoProfile);
    await VerificationEngine.executePlan('dept_cross_forms', scan.planItems);
    expect((document.getElementById('departmental_status') as HTMLSelectElement).value).toBe('0');
    expect((document.getElementById('dept_legacy') as HTMLSelectElement).value).toBe('No');
    expect((document.getElementById('dept_n') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('dept_y') as HTMLInputElement).checked).toBe(false);
  });

  it('allows selecting "None" and Bengali "প্রযোজ্য নয়" in CustomDropdownHandler', async () => {
    document.body.innerHTML = `
      <div id="custom_dept" role="combobox" aria-expanded="false" aria-controls="dept_list">
        <span class="combobox-value">Select</span>
      </div>
      <ul id="dept_list" role="listbox">
        <li role="option" data-value="govt" aria-selected="false">Govt. Employee</li>
        <li role="option" data-value="na" aria-selected="false">প্রযোজ্য নয়</li>
      </ul>
    `;
    const combo = document.getElementById('custom_dept') as HTMLElement;
    const handler = new CustomDropdownHandler();
    const res = await handler.fill(combo, 'Not Applicable');
    expect(res.success).toBe(true);
    expect(handler.getCurrentValue(combo)).toBe('প্রযোজ্য নয়');
  });

  it('prevents GPA numeric fallback from matching unrelated years and guards substring polarity/gender collisions', () => {
    const selectHandler = new SelectHandler();

    const yearSelect = document.createElement('select');
    yearSelect.innerHTML = `
      <option value="">Select Year</option>
      <option value="1995">1995</option>
      <option value="2005">2005</option>
    `;
    expect(selectHandler.findMatchingOption(yearSelect, '2015')).toBeNull();
    expect(OptionMatcher.matchOption(yearSelect, '2015')).toBeNull();

    const gpaSelect = document.createElement('select');
    gpaSelect.innerHTML = `
      <option value="">Select Result</option>
      <option value="4">CGPA(out of 4)</option>
      <option value="5">GPA(out of 5)</option>
    `;
    expect(selectHandler.findMatchingOption(gpaSelect, 'GPA (out of 5.00)')?.value).toBe('5');
    expect(selectHandler.findMatchingOption(gpaSelect, '4.00')?.value).toBe('4');
    expect(OptionMatcher.matchOption(gpaSelect, '5.00')?.value).toBe('5');

    const deptSelect = document.createElement('select');
    deptSelect.innerHTML = `
      <option value="">Select</option>
      <option value="non_dept">Non-Departmental Candidate</option>
    `;
    expect(selectHandler.findMatchingOption(deptSelect, 'Departmental Candidate')).toBeNull();
    expect(OptionMatcher.matchOption(deptSelect, 'Departmental Candidate')).toBeNull();
    expect(matchDropdownOption(deptSelect, 'Departmental Candidate')).toBeNull();

    const districtSelect = document.createElement('select');
    districtSelect.innerHTML = `
      <option value="">Select</option>
      <option value="Noakhali">Noakhali</option>
      <option value="Dhaka">Dhaka</option>
    `;
    expect(selectHandler.findMatchingOption(districtSelect, 'No')).toBeNull();
    expect(matchDropdownOption(districtSelect, 'No')).toBeNull();

    const genderSelect = document.createElement('select');
    genderSelect.innerHTML = `
      <option value="">Select</option>
      <option value="Female">Female</option>
    `;
    expect(matchDropdownOption(genderSelect, 'Male')).toBeNull();

    const radioGroup = document.createElement('div');
    radioGroup.innerHTML = `
      <label><input type="radio" name="d" value="non_dept"> Non-Departmental Candidate</label>
    `;
    const radio = radioGroup.querySelector('input')!;
    expect(new RadioHandler().findMatchingRadio([radio], 'Departmental Candidate')).toBeNull();
  });

  it('prevents DateHandler from intercepting birth_reg_no, dob parts, and non-date placeholders', () => {
    document.body.innerHTML = `
      <input type="text" id="birth_reg_no" name="birth_reg_no" placeholder="17 digit number" />
      <input type="text" id="addr" name="addr" placeholder="Enter address" />
      <input type="text" id="comments" name="comments" placeholder="Enter comments" />
      <input type="text" id="dob_day" name="dob_day" placeholder="DD" />
      <input type="text" id="dob" name="dob" placeholder="DD-MM-YYYY" />
    `;
    const dateHandler = new DateHandler();
    expect(dateHandler.canHandle(document.getElementById('birth_reg_no')!)).toBe(false);
    expect(dateHandler.canHandle(document.getElementById('addr')!)).toBe(false);
    expect(dateHandler.canHandle(document.getElementById('comments')!)).toBe(false);
    expect(dateHandler.canHandle(document.getElementById('dob_day')!)).toBe(false);
    expect(ControlHandlerRouter.getHandler(document.getElementById('birth_reg_no')!).controlType).toBe('text');
    expect(dateHandler.canHandle(document.getElementById('dob')!)).toBe(true);
  });

  it('extracts multi-ID aria-labelledby labels cleanly', () => {
    document.body.innerHTML = `
      <span id="lbl_part1">Departmental</span>
      <span id="lbl_part2">Status</span>
      <select id="sel_aria" aria-labelledby="lbl_part1 lbl_part2">
        <option value="">Select</option>
        <option value="na">Not Applicable</option>
      </select>
    `;
    const ev = FieldExtractor.extractEvidence(document.getElementById('sel_aria')!);
    expect(ev.label).toBe('departmental status');
  });
});
