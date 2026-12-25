// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { resolveSiteAdapter, BangladeshBankAdapter, TeletalkAdapter } from '../../src/adapters/adapter-registry';
import { UniversalPageScanner } from '../../src/content/scanner/page-scanner';
import { PageScanner } from '../../src/content/page-scanner';
import { FormDetector } from '../../src/content/scanner/form-detector';
import { VerificationEngine } from '../../src/validation/verification-engine';
import { ControlHandlerRouter } from '../../src/handlers';
import { DocumentFieldDetector } from '../../src/documents/document-field-detector';
import { MappingRepository } from '../../src/database/mapping-repository';
import { sampleDemoProfile } from '../../src/types/defaults';
import type { SiteAdapter } from '../../src/adapters/types';

function failedItemsFor(report: Awaited<ReturnType<typeof VerificationEngine.executePlan>>) {
  return report.items
    .filter((i) => i.status === 'Fill Failed')
    .map((i) => ({
      selector: i.selector,
      canonicalId: i.canonicalId,
      proposed: i.proposedValue,
      reason: i.verificationMessage || i.statusReason,
    }));
}

function setUrl(url: string) {
  window.history.replaceState({}, '', '/');
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: new URL(url),
  });
}

describe('Bangladesh Bank adapter isolation and URL-first routing', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = '';
    setUrl('https://erecruitment.bb.org.bd/onlineapp/appform.php');
    vi.restoreAllMocks();
  });

  it('keeps URL-matched Teletalk/PSC routing even when page text mentions Bangladesh Bank', () => {
    document.body.innerHTML = `
      <div>
        <p>Previous experience at Bangladesh Bank or Bankers Selection Committee welcomed.</p>
        <form action="submit.php">
          <input type="text" name="applicant_name" />
        </form>
      </div>
    `;
    const pscUrl =
      'https://ndr.teletalk.com.bd/application.php?post_code=xZsN&info=lc4PaG%2BbajECBmapQJEf4EXQnXIfusP0Levlk2Qjo6O0wXZZ&alljobs_id=&nid=2&submitPremium=';

    const adapter = resolveSiteAdapter(pscUrl, document);
    expect(adapter.id).toBe(TeletalkAdapter.id);
    expect(adapter.id).not.toBe(BangladeshBankAdapter.id);
  });

  it('strictly validates Bangladesh Bank hostnames without substring false positives', () => {
    expect(BangladeshBankAdapter.matchesUrl('https://erecruitment.bb.org.bd/onlineapp/appform.php')).toBe(true);
    expect(BangladeshBankAdapter.matchesUrl('https://www.bb.org.bd/')).toBe(true);
    expect(BangladeshBankAdapter.matchesUrl('https://example.com/?next=https://erecruitment.bb.org.bd/')).toBe(false);
    expect(BangladeshBankAdapter.matchesUrl('https://fakebb.org.bd/onlineapp/appform.php')).toBe(false);
    expect(BangladeshBankAdapter.matchesUrl('not-a-url')).toBe(false);
  });

  it('requires strong Bangladesh Bank recruitment signals in detectSite fallback', () => {
    document.body.innerHTML = '<p>News article mentioning Bangladesh Bank interest rates.</p>';
    expect(BangladeshBankAdapter.detectSite(document)).toBe(false);

    document.body.innerHTML = '<p>Bangladesh Bank e-Recruitment Online Application</p>';
    expect(BangladeshBankAdapter.detectSite(document)).toBe(true);

    document.body.innerHTML = '<form action="/onlineapp/appform.php"></form>';
    expect(BangladeshBankAdapter.detectSite(document)).toBe(true);
  });

  it('reports Bangladesh Bank labels in UniversalPageScanner and FormDetector without affecting Teletalk', async () => {
    document.title = 'Online Application Form';
    document.body.innerHTML = `
      <form id="frmAppForm" name="frmAppForm" action="/onlineapp/appform_special.php">
        <label for="a">Applicant Name</label><input id="a" name="applicant_name" type="text" />
        <label for="b">Father Name</label><input id="b" name="father_name" type="text" />
        <label for="c">Mother Name</label><input id="c" name="mother_name" type="text" />
        <label for="d">Date of Birth</label><input id="d" name="dob" type="text" />
      </form>
    `;

    setUrl('https://erecruitment.bb.org.bd/onlineapp/appform_special.php');
    const bbScan = await UniversalPageScanner.scanPage(sampleDemoProfile, document);
    expect(bbScan.organization).toBe('Bangladesh Bank e-Recruitment');
    expect(bbScan.platform).toBe('Bangladesh Bank / BSC');
    const bbDetect = FormDetector.analyze(document);
    expect(bbDetect.hasJobForm).toBe(true);
    expect(bbDetect.isSupportedPlatform).toBe(true);
    expect(bbDetect.platformName).toBe('Bangladesh Bank e-Recruitment');

    setUrl('https://ndr.teletalk.com.bd/application.php?post_code=xZsN');
    const ttScan = await UniversalPageScanner.scanPage(sampleDemoProfile, document);
    expect(ttScan.organization).toBe('Teletalk Alljobs Recruitment Portal');
    expect(ttScan.platform).toBe('Teletalk Bangladesh');
    const ttDetect = FormDetector.analyze(document);
    expect(ttDetect.platformName).toBe('Teletalk Bangladesh');
  });

  it('applies adapter fieldMappings strictly when the matched adapter provides them', async () => {
    document.body.innerHTML = `
      <form action="/onlineapp/appform.php">
        <fieldset>
          <legend>Present Address</legend>
          <input id="custom_bb_code" name="custom_bb_code" type="text" />
        </fieldset>
        <fieldset>
          <legend>Permanent Address</legend>
          <input id="custom_bb_perm_skip" name="custom_bb_perm_skip" type="text" />
        </fieldset>
      </form>
    `;

    const origFieldMappings = BangladeshBankAdapter.fieldMappings;
    const origResolveFieldKey = BangladeshBankAdapter.resolveFieldKey;
    const origResolveCascading = BangladeshBankAdapter.resolveCascadingFields;
    const cascadeSpy: NonNullable<SiteAdapter['resolveCascadingFields']> = vi.fn(async () => ({
      addressResolved: true,
      educationResolved: false,
    }));

    BangladeshBankAdapter.resolveFieldKey = undefined;
    BangladeshBankAdapter.fieldMappings = [
      {
        canonicalKey: 'address.present.postCode',
        fieldNames: ['custom_bb_code'],
        fieldIds: ['custom_bb_code'],
        labelKeywords: [],
        sectionHint: 'address_present',
        inputType: 'text',
      },
      {
        canonicalKey: 'address.present.village',
        fieldNames: ['custom_bb_perm_skip'],
        fieldIds: ['custom_bb_perm_skip'],
        labelKeywords: [],
        sectionHint: 'address_present',
        inputType: 'text',
      },
    ];
    BangladeshBankAdapter.resolveCascadingFields = cascadeSpy;

    try {
      setUrl('https://erecruitment.bb.org.bd/onlineapp/appform.php');
      const bbScan = await PageScanner.scanPage(sampleDemoProfile);
      const matchedItem = bbScan.planItems.find((i) => i.selector === '#custom_bb_code');
      const skippedItem = bbScan.planItems.find((i) => i.selector === '#custom_bb_perm_skip');
      expect(matchedItem?.canonicalId).toBe('address.present.postCode');
      expect(bbScan.explanations.get('#custom_bb_code')?.supportingEvidence).toContain('Adapter Rule (bangladesh_bank)');
      expect(skippedItem?.canonicalId).not.toBe('address.present.village');

      const cascadeRes = await PageScanner.resolveCascadingFields(document, sampleDemoProfile);
      expect(cascadeSpy).toHaveBeenCalledTimes(1);
      expect(cascadeRes.addressResolved).toBe(true);

      setUrl('https://ndr.teletalk.com.bd/application.php?post_code=xZsN');
      const ttScan = await PageScanner.scanPage(sampleDemoProfile);
      const ttItem = ttScan.planItems.find((i) => i.selector === '#custom_bb_code');
      expect(ttItem?.canonicalId).not.toBe('address.present.postCode');
      await PageScanner.resolveCascadingFields(document, sampleDemoProfile);
      expect(cascadeSpy).toHaveBeenCalledTimes(1);
    } finally {
      BangladeshBankAdapter.fieldMappings = origFieldMappings;
      BangladeshBankAdapter.resolveFieldKey = origResolveFieldKey;
      BangladeshBankAdapter.resolveCascadingFields = origResolveCascading;
    }
  });

  it('prefers Bangladesh Bank education rules over stale learned mappings', async () => {
    const profile = structuredClone(sampleDemoProfile);
    profile.ssc = {
      examination: 'Dakhil',
      board: 'Madrasah',
      institution: 'Madrasah',
      rollNumber: '111111',
      registrationNumber: '222222',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2018',
      resultPublishDate: '',
    };
    profile.hsc = {
      examination: 'Alim',
      board: 'Madrasah',
      institution: 'Madrasah',
      rollNumber: '333333',
      registrationNumber: '444444',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2020',
      resultPublishDate: '',
    };
    profile.hasGraduation = true;
    profile.graduation = {
      examination: 'B.Sc Engineering',
      subjectDegree: 'Economics',
      universityInstitute: 'Rajshahi University',
      college: '',
      studentId: '',
      registrationNumber: '',
      rollNumber: '',
      session: '',
      resultType: 'CGPA (out of 4)',
      gpa: '3.51',
      gpaScale: '4.00',
      passingYear: '2024',
      courseDuration: '4',
      appearedStatus: false,
      examStartDate: '',
      examEndDate: '',
      resultPublishDate: '',
    };
    profile.hasMasters = false;
    document.body.innerHTML = `
      <form action="/onlineapp/appform_special.php">
        <table>
          <tbody>
            <tr>
              <td>SSC/Equivalent</td>
              <td><select id="cboSSC" name="cboSSC"><option value="-1">--Select--</option><option value="SSC">SSC</option><option value="Dakhil">Dakhil</option></select></td>
              <td></td>
              <td><select id="cboSSCGroupSubject" name="cboSSCGroupSubject"><option value="-1">--Select--</option><option value="Science">Science</option><option value="Arts">Arts</option></select></td>
              <td><select id="cboSSCResult" name="cboSSCResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Second">Second</option><option value="Third">Third</option><option value="Grade">Grade</option></select></td>
            </tr>
            <tr>
              <td>HSC/Equivalent</td>
              <td><select id="cboHSC" name="cboHSC"><option value="-1">--Select--</option><option value="HSC">HSC</option><option value="Alim">Alim</option></select></td>
              <td></td>
              <td><select id="cboHSCGroupSubject" name="cboHSCGroupSubject"><option value="-1">--Select--</option><option value="Science">Science</option><option value="Arts">Arts</option></select></td>
              <td><select id="cboHSCResult" name="cboHSCResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Second">Second</option><option value="Third">Third</option><option value="Grade">Grade</option></select></td>
            </tr>
            <tr>
              <td>Graduation</td>
              <td><select id="cboGrad" name="cboGrad"><option value="-1">--Select--</option><option value="B.Sc. Hons">B.Sc. Hons</option><option value="B.Sc.">B.Sc.</option></select></td>
              <td><select id="Gradnoyear" name="Gradnoyear"><option value="-1">--Select--</option><option value="3">3</option><option value="4">4</option></select></td>
              <td><select id="cboGradGroupSubject" name="cboGradGroupSubject"><option value="-1">--Select--</option><option value="Economics">Economics</option></select></td>
              <td><select id="cboGradResult" name="cboGradResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Second">Second</option><option value="Third">Third</option><option value="Grade">Grade</option></select></td>
            </tr>
          </tbody>
        </table>
      </form>
    `;
    setUrl('https://erecruitment.bb.org.bd/onlineapp/appform_special.php');
    const learnedMapping = vi.spyOn(MappingRepository, 'findMapping').mockResolvedValue({
      fingerprintHash: 'stale-bb-education-mapping',
      domain: 'erecruitment.bb.org.bd',
      canonicalKey: 'education.ssc.board',
      confirmationCount: 1,
      lastConfirmedAt: new Date().toISOString(),
      accuracyScore: 95,
    });

    const scan = await PageScanner.scanPage(profile);
    const item = scan.planItems.find((planItem) => planItem.selector === '#cboSSC');
    const dropdownSelectors = [
      '#cboSSC',
      '#cboSSCGroupSubject',
      '#cboSSCResult',
      '#cboHSC',
      '#cboHSCGroupSubject',
      '#cboHSCResult',
      '#cboGrad',
      '#Gradnoyear',
      '#cboGradGroupSubject',
      '#cboGradResult',
    ];
    const dropdownItems = scan.planItems.filter((planItem) =>
      dropdownSelectors.includes(planItem.selector)
    );
    const report = await VerificationEngine.executePlan(
      'bb_dropdown_regression',
      dropdownItems.filter((planItem) => planItem.status === 'Matched' && planItem.isApproved)
    );

    expect(item?.canonicalId).toBe('education.ssc.examination');
    expect(scan.explanations.get('#cboSSC')?.supportingEvidence).toContain(
      'Adapter Rule (bangladesh_bank)'
    );
    expect(learnedMapping).not.toHaveBeenCalled();
    expect(report.failedVerification).toBe(0);
    expect(dropdownSelectors.map((selector) => (document.querySelector(selector) as HTMLSelectElement).value)).toEqual([
      'Dakhil',
      'Science',
      'Grade',
      'Alim',
      'Science',
      'Grade',
      'B.Sc.',
      '4',
      'Economics',
      'Grade',
    ]);
  });

  it('fills complete Bangladesh Bank appform.php layout accurately including colspan Education table, composite addresses, quotas, and iframe Photo/Signature', async () => {
    setUrl('https://erecruitment.bb.org.bd/onlineapp/appform.php');

    const profile = structuredClone(sampleDemoProfile);
    profile.personal.applicantNameEn = 'MD. DEMO APPLICANT';
    profile.personal.gender = 'Male';
    profile.personal.maritalStatus = 'Married';
    profile.personal.dob = '2002-09-01';
    profile.personal.fatherNameEn = 'MD. DEMO FATHER';
    profile.personal.motherNameEn = 'DEMO MOTHER BEGUM';
    profile.personal.spouseNameEn = 'DEMO SPOUSE';
    profile.personal.mobile = '01700000001';
    profile.personal.nationality = 'Bangladeshi';
    profile.personal.nid = '1999123456';
    profile.personal.email = 'applicant@example.com';
    profile.personal.quota = 'General';
    profile.address.present = {
      careOf: '',
      village: 'Demo Village, Sector 4',
      road: '',
      house: '',
      flat: '',
      division: 'Rangpur',
      district: 'Rangpur',
      upazila: 'Rangpur Sadar',
      postOffice: '',
      postCode: '',
    };
    profile.address.permanent = structuredClone(profile.address.present);
    profile.ssc = {
      examination: 'Dakhil',
      board: 'Madrasah',
      institution: 'Madrasah',
      rollNumber: '111111',
      registrationNumber: '222222',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2018',
      resultPublishDate: '2018-05-06',
    };
    profile.hsc = {
      examination: 'Alim',
      board: 'Madrasah',
      institution: 'Madrasah',
      rollNumber: '333333',
      registrationNumber: '444444',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2020',
      resultPublishDate: '2021-01-30',
    };
    profile.hasGraduation = true;
    profile.graduation = {
      examination: 'B.Sc Engineering',
      subjectDegree: 'Computer Science & Engineering',
      universityInstitute: 'Rajshahi University',
      college: '',
      studentId: '',
      registrationNumber: '',
      rollNumber: '',
      session: '',
      resultType: 'CGPA (out of 4)',
      gpa: '3.51',
      gpaScale: '4.00',
      passingYear: '2024',
      courseDuration: '4 Years',
      appearedStatus: false,
      examStartDate: '',
      examEndDate: '',
      resultPublishDate: '2026-09-22',
    };
    profile.hasMasters = false;

    document.body.innerHTML = `
      <form action="/onlineapp/appform.php" method="post">
        <table>
          <tr>
            <td>Name *</td><td>:</td><td><input id="bb_name" name="name" type="text" /></td>
            <td>Nationality *</td><td>:</td><td><input id="bb_nat" name="nationality" type="text" /></td>
          </tr>
          <tr>
            <td>Sex *</td><td>:</td>
            <td>
              <label><input type="radio" name="sex" value="F" /> Female</label>
              <label><input type="radio" name="sex" value="M" /> Male</label>
              <label><input type="radio" name="sex" value="T" /> Third</label>
            </td>
            <td>NID/Birth Reg*</td><td>:</td><td><input id="bb_nid" name="nid_breg" type="text" /></td>
          </tr>
          <tr>
            <td>Marital Status*</td><td>:</td>
            <td>
              <select id="bb_marital" name="marital">
                <option value="">--Select--</option>
                <option value="Single">Single</option>
                <option value="Married">Married</option>
              </select>
            </td>
            <td>Present Address*</td><td>:</td><td><textarea id="bb_pres" name="pres_addr"></textarea></td>
          </tr>
          <tr>
            <td>Date of Birth *</td><td>:</td><td><input id="bb_dob" name="dob" type="text" /></td>
            <td>Permanent Address* (Supported by relevant documents.)</td><td>:</td><td><textarea id="bb_perm" name="perm_addr"></textarea></td>
          </tr>
          <tr>
            <td>Father's Name *</td><td>:</td><td><input id="bb_father" name="father" type="text" /></td>
            <td>District* (Mentioned in the Permanent Address.)</td><td>:</td>
            <td>
              <select id="bb_dist" name="district">
                <option value="">--Select--</option>
                <option value="1">DHAKA</option>
                <option value="55">RANGPUR</option>
              </select>
            </td>
          </tr>
          <tr>
            <td>Mother's Name*</td><td>:</td><td><input id="bb_mother" name="mother" type="text" /></td>
            <td>Email Address (if any)</td><td>:</td><td><input id="bb_email" name="email" type="text" /></td>
          </tr>
          <tr>
            <td>Spouse's Name</td><td>:</td><td><input id="bb_spouse" name="spouse" type="text" /></td>
            <td></td><td></td><td></td>
          </tr>
          <tr>
            <td>Contact Number*</td><td>:</td><td><input id="bb_mobile" name="mobile" type="text" /></td>
            <td></td><td></td><td></td>
          </tr>
          <tr>
            <td>Photo* -&gt;File format must be .gif, .jpg or .png -&gt;Size should not exceed 100KB -&gt;Dimension preferable 600 X 600 px</td>
            <td>:</td>
            <td><iframe id="frmPhoto" name="frmPhoto"></iframe></td>
            <td>Signature* -&gt;File format must be .gif, .jpg or .png -&gt;Size should not exceed 60KB -&gt;Dimension preferable 300 X 80 px</td>
            <td>:</td>
            <td><iframe id="frmSign" name="frmSign"></iframe></td>
          </tr>
        </table>

        <div>Educational Qualification: *</div>
        <table id="eduTable">
          <thead>
            <tr>
              <th rowspan="2">Level</th>
              <th rowspan="2">Name of Examination</th>
              <th rowspan="2">Year of Study</th>
              <th rowspan="2">Group /Subject</th>
              <th rowspan="2">Division/Class/Grade</th>
              <th colspan="2">Grade</th>
              <th rowspan="2">Board /University/Institute</th>
              <th rowspan="2">Year of Passing [yyyy]</th>
              <th rowspan="2">Result Published by Controller of Exam [dd/mm/yyyy]</th>
            </tr>
            <tr>
              <th>GPA /CGPA</th>
              <th>Out of</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>SSC/Equivalent</td>
              <td><select id="e1" name="e1"><option value="">--Select--</option><option value="SSC">SSC</option><option value="Dakhil">Dakhil</option></select></td>
              <td></td>
              <td><select id="g1" name="g1"><option value="">--Select--</option><option value="Science">Science</option></select></td>
              <td><select id="r1" name="r1"><option value="">--Select--</option><option value="1">First Division</option><option value="4">Grade</option></select></td>
              <td><input id="gpa1" name="gpa1" type="text" /></td>
              <td><input id="out1" name="out1" type="text" /></td>
              <td><input id="brd1" name="brd1" type="text" /></td>
              <td><input id="yr1" name="yr1" type="text" /></td>
              <td><input id="pub1" name="pub1" type="text" /></td>
            </tr>
            <tr>
              <td>HSC/Equivalent</td>
              <td><select id="e2" name="e2"><option value="">--Select--</option><option value="HSC">HSC</option><option value="Alim">Alim</option></select></td>
              <td></td>
              <td><select id="g2" name="g2"><option value="">--Select--</option><option value="Science">Science</option></select></td>
              <td><select id="r2" name="r2"><option value="">--Select--</option><option value="1">First Division</option><option value="4">Grade</option></select></td>
              <td><input id="gpa2" name="gpa2" type="text" /></td>
              <td><input id="out2" name="out2" type="text" /></td>
              <td><input id="brd2" name="brd2" type="text" /></td>
              <td><input id="yr2" name="yr2" type="text" /></td>
              <td><input id="pub2" name="pub2" type="text" /></td>
            </tr>
            <tr>
              <td>Graduation</td>
              <td><select id="e3" name="e3"><option value="">--Select--</option><option value="B.Sc. Eng">B.Sc. Eng</option></select></td>
              <td><select id="dur3" name="dur3"><option value="">--Select--</option><option value="3">3</option><option value="4">4</option></select></td>
              <td><select id="sub3" name="sub3"><option value="">--Select--</option><option value="Computer Science & Engineering">Computer Science & Engineering</option></select></td>
              <td><select id="r3" name="r3"><option value="">--Select--</option><option value="Grade">Grade</option></select></td>
              <td><input id="gpa3" name="gpa3" type="text" /></td>
              <td><input id="out3" name="out3" type="text" /></td>
              <td><input id="uni3" name="uni3" type="text" /></td>
              <td><input id="yr3" name="yr3" type="text" /></td>
              <td><input id="pub3" name="pub3" type="text" /></td>
            </tr>
            <tr>
              <td>Post Graduation</td>
              <td><select id="e4" name="e4"><option value="">--Select--</option><option value="M.Sc. Eng">M.Sc. Eng</option></select></td>
              <td><select id="dur4" name="dur4"><option value="">--Select--</option><option value="1">1</option><option value="2">2</option></select></td>
              <td><select id="sub4" name="sub4"><option value="">--Select--</option><option value="Computer Science & Engineering">Computer Science & Engineering</option></select></td>
              <td><select id="r4" name="r4"><option value="">--Select--</option><option value="Grade">Grade</option></select></td>
              <td><input id="gpa4" name="gpa4" type="text" /></td>
              <td><input id="out4" name="out4" type="text" /></td>
              <td><input id="uni4" name="uni4" type="text" /></td>
              <td><input id="yr4" name="yr4" type="text" /></td>
              <td><input id="pub4" name="pub4" type="text" /></td>
            </tr>
          </tbody>
        </table>

        <table>
          <tr>
            <td>Son/Daughter of Freedom Fighter?</td><td>:</td>
            <td><label><input type="radio" name="ff_child" value="Y" /> Yes</label><label><input type="radio" name="ff_child" value="N" /> No</label></td>
          </tr>
          <tr>
            <td>Whether Tribal?</td><td>:</td>
            <td><label><input type="radio" name="tribal" value="Y" /> Yes</label><label><input type="radio" name="tribal" value="N" /> No</label></td>
          </tr>
          <tr>
            <td>Is Handicapped?</td><td>:</td>
            <td><label><input type="radio" name="handicapped" value="Y" /> Yes</label><label><input type="radio" name="handicapped" value="N" /> No</label></td>
          </tr>
          <tr>
            <td>Password *</td><td>:</td><td><input id="pass1" name="password" type="password" /></td>
          </tr>
          <tr>
            <td>Retype Password *</td><td>:</td><td><input id="pass2" name="retype_password" type="password" /></td>
          </tr>
        </table>
      </form>
    `;

    // Populate same-origin photo & signature iframe docs
    const frmPhoto = document.getElementById('frmPhoto') as HTMLIFrameElement;
    const frmSign = document.getElementById('frmSign') as HTMLIFrameElement;
    Object.defineProperty(frmPhoto, 'contentDocument', {
      value: (() => {
        const d = document.implementation.createHTMLDocument('photo');
        d.body.innerHTML = '<input id="filePhoto" name="filePhoto" type="file" />';
        return d;
      })(),
    });
    Object.defineProperty(frmSign, 'contentDocument', {
      value: (() => {
        const d = document.implementation.createHTMLDocument('sign');
        d.body.innerHTML = '<input id="fileSign" name="fileSign" type="file" />';
        return d;
      })(),
    });

    const scan = await PageScanner.scanPage(profile);
    const approved = scan.planItems.filter((i) => i.status === 'Matched' && i.isApproved);
    const report = await VerificationEngine.executePlan('bb_test_session', approved);

    expect(failedItemsFor(report)).toEqual([]);
    expect(report.failedVerification).toBe(0);
    await PageScanner.resolveCascadingFields(document, profile);
    expect((document.getElementById('bb_name') as HTMLInputElement).value).toBe('MD. DEMO APPLICANT');
    expect((document.querySelector('input[name="sex"][value="M"]') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('bb_marital') as HTMLSelectElement).value).toBe('Married');
    expect((document.getElementById('bb_dob') as HTMLInputElement).value).toBe('01-09-2002');
    expect((document.getElementById('bb_father') as HTMLInputElement).value).toBe('MD. DEMO FATHER');
    expect((document.getElementById('bb_mother') as HTMLInputElement).value).toBe('DEMO MOTHER BEGUM');
    expect((document.getElementById('bb_spouse') as HTMLInputElement).value).toBe('DEMO SPOUSE');
    expect((document.getElementById('bb_mobile') as HTMLInputElement).value).toBe('01700000001');
    expect((document.getElementById('bb_nat') as HTMLInputElement).value).toBe('Bangladeshi');
    expect((document.getElementById('bb_nid') as HTMLInputElement).value).toBe('1999123456');
    expect((document.getElementById('bb_email') as HTMLInputElement).value).toBe('applicant@example.com');
    expect((document.getElementById('bb_pres') as HTMLTextAreaElement).value).toContain('Demo Village, Sector 4');
    expect((document.getElementById('bb_pres') as HTMLTextAreaElement).value).toContain('Rangpur Sadar');
    expect((document.getElementById('bb_perm') as HTMLTextAreaElement).value).toContain('Demo Village, Sector 4');
    expect((document.getElementById('bb_dist') as HTMLSelectElement).value).toBe('55');

    // SSC row
    expect((document.getElementById('e1') as HTMLSelectElement).value).toBe('Dakhil');
    expect((document.getElementById('g1') as HTMLSelectElement).value).toBe('Science');
    expect((document.getElementById('r1') as HTMLSelectElement).value).toBe('4');
    expect((document.getElementById('gpa1') as HTMLInputElement).value).toBe('5.0');
    expect((document.getElementById('out1') as HTMLInputElement).value).toBe('5');
    expect((document.getElementById('brd1') as HTMLInputElement).value).toBe('Madrasah');
    expect((document.getElementById('yr1') as HTMLInputElement).value).toBe('2018');
    expect((document.getElementById('pub1') as HTMLInputElement).value).toBe('06/05/2018');

    // HSC row
    expect((document.getElementById('e2') as HTMLSelectElement).value).toBe('Alim');
    expect((document.getElementById('r2') as HTMLSelectElement).value).toBe('4');
    expect((document.getElementById('out2') as HTMLInputElement).value).toBe('5');
    expect((document.getElementById('pub2') as HTMLInputElement).value).toBe('30/01/2021');

    // Graduation row
    expect((document.getElementById('e3') as HTMLSelectElement).value).toBe('B.Sc. Eng');
    expect((document.getElementById('dur3') as HTMLSelectElement).value).toBe('4');
    expect((document.getElementById('sub3') as HTMLSelectElement).value).toBe('Computer Science & Engineering');
    expect((document.getElementById('r3') as HTMLSelectElement).value).toBe('Grade');
    expect((document.getElementById('gpa3') as HTMLInputElement).value).toBe('3.51');
    expect((document.getElementById('out3') as HTMLInputElement).value).toBe('4');
    expect((document.getElementById('uni3') as HTMLInputElement).value).toBe('Rajshahi University');
    expect((document.getElementById('yr3') as HTMLInputElement).value).toBe('2024');
    expect((document.getElementById('pub3') as HTMLInputElement).value).toBe('22/09/2026');

    // Post Graduation row MUST NOT be polluted by Graduation values
    expect((document.getElementById('e4') as HTMLSelectElement).value).toBe('');
    expect((document.getElementById('gpa4') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('yr4') as HTMLInputElement).value).toBe('');

    // Separate Yes/No Quotas
    expect((document.querySelector('input[name="ff_child"][value="N"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[name="tribal"][value="N"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[name="handicapped"][value="N"]') as HTMLInputElement).checked).toBe(true);

    // Passwords untouched
    expect((document.getElementById('pass1') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('pass2') as HTMLInputElement).value).toBe('');

    // Same-origin iframe Photo & Signature detected with BB size & dimension requirements
    const docFields = DocumentFieldDetector.scanDocumentFields(document);
    const photoField = docFields.find((f) => f.documentType === 'photo');
    const signField = docFields.find((f) => f.documentType === 'signature');
    expect(photoField).toBeDefined();
    expect(photoField?.requirements.maxSizeBytes).toBe(100 * 1024);
    expect(photoField?.requirements.requiredWidth).toBe(600);
    expect(photoField?.requirements.requiredHeight).toBe(600);
    expect(signField).toBeDefined();
    expect(signField?.requirements.maxSizeBytes).toBe(60 * 1024);
    expect(signField?.requirements.requiredWidth).toBe(300);
    expect(signField?.requirements.requiredHeight).toBe(80);
  });

  it('fills real live ndr.teletalk.com.bd PSC application form controls cleanly with zero regression', async () => {
    setUrl('https://ndr.teletalk.com.bd/application.php?post_code=demo');

    const profile = structuredClone(sampleDemoProfile);
    profile.personal.applicantNameEn = 'MD. DEMO APPLICANT';
    profile.personal.applicantNameBn = 'মোঃ ডেমো আবেদনকারী';
    profile.personal.fatherNameEn = 'MD. DEMO FATHER';
    profile.personal.fatherNameBn = 'মোঃ ডেমো পিতা';
    profile.personal.motherNameEn = 'DEMO MOTHER BEGUM';
    profile.personal.motherNameBn = 'ডেমো মাতা বেগম';
    profile.personal.dob = '2002-09-01';
    profile.personal.nationality = 'Bangladeshi';
    profile.personal.religion = 'Islam';
    profile.personal.gender = 'Male';
    profile.personal.maritalStatus = 'Married';
    profile.personal.mobile = '01700000001';
    profile.personal.email = 'applicant@example.com';
    profile.personal.quota = 'General';
    profile.personal.departmentalStatus = 'Not Applicable';
    profile.personal.nid = '1999123456';
    profile.personal.noBirthRegistration = true;
    profile.personal.noPassport = true;
    profile.address.present.district = 'Rangpur';
    profile.address.permanent.district = 'Rangpur';
    profile.address.present.village = 'Demo Village';
    profile.address.permanent.village = 'Demo Village';
    profile.address.sameAsPresent = true;
    profile.ssc.examination = 'Dakhil';
    profile.ssc.board = 'Madrasah';
    profile.ssc.passingYear = '2018';
    profile.ssc.resultType = 'GPA (out of 5)';
    profile.hsc.examination = 'Alim';
    profile.hsc.board = 'Madrasah';
    profile.hsc.passingYear = '2020';
    profile.hsc.resultType = 'GPA (out of 5)';
    profile.hasGraduation = true;
    profile.graduation.examination = 'B.Sc Engineering';
    profile.graduation.resultType = 'CGPA (out of 4)';
    profile.graduation.passingYear = '2024';
    profile.graduation.courseDuration = '4 Years';
    profile.hasMasters = false;

    document.body.innerHTML = `
      <form action="application.php" method="post">
        <fieldset><legend>Basic Information</legend>
          <label for="name">Applicant's Name</label><input id="name" name="name" type="text" />
          <label for="name_bn">আবেদনকারীর নাম (বাংলায়)</label><input id="name_bn" name="name_bn" type="text" />
          <label for="father">Father's Name</label><input id="father" name="father" type="text" />
          <label for="father_bn">পিতার নাম (বাংলায়)</label><input id="father_bn" name="father_bn" type="text" />
          <label for="mother">Mother's Name</label><input id="mother" name="mother" type="text" />
          <label for="mother_bn">মাতার নাম (বাংলায়)</label><input id="mother_bn" name="mother_bn" type="text" />
          <label for="dob">Date of Birth</label><input id="dob" name="dob" type="date" />
          <label for="nationality">Nationality</label><select id="nationality" name="nationality"><option value="">Select</option><option value="Bangladeshi">Bangladeshi</option></select>
          <label for="religion">Religion</label><select id="religion" name="religion"><option value="">Select</option><option value="1">Islam</option></select>
          <label for="gender">Gender</label><select id="gender" name="gender"><option value="">Select</option><option value="Male">Male</option><option value="Female">Female</option></select>
          <label for="nid">National ID</label><select id="nid" name="nid"><option value="">Select</option><option value="1">Yes</option><option value="0">No</option></select>
          <label for="breg">Birth Registration</label><select id="breg" name="breg"><option value="">Select</option><option value="1">Yes</option><option value="0">No</option></select>
          <label for="passport">Passport ID</label><select id="passport" name="passport"><option value="">Select</option><option value="1">Yes</option><option value="0">No</option></select>
          <label for="marital_status">Marital Status</label><select id="marital_status" name="marital_status"><option value="">Select</option><option value="Single">Single</option><option value="Married">Married</option></select>
          <label for="mobile">Mobile Number</label><input id="mobile" name="mobile" type="tel" />
          <label for="confirm_mobile">Confirm Mobile Number</label><input id="confirm_mobile" name="confirm_mobile" type="tel" />
          <label for="email">Email</label><input id="email" name="email" type="email" />
          <label for="quota">Quota</label><select id="quota" name="quota"><option value="">Select</option><option value="1">Child of Freedom Fighter</option><option value="8">Not Applicable</option></select>
          <label for="dep_status">Departmental Status</label><select id="dep_status" name="dep_status"><option value="">Select</option><option value="4">Departmental Candidate</option><option value="5">Not Applicable</option></select>
        </fieldset>
        <fieldset><legend>Present Address (বর্তমান ঠিকানা)</legend>
          <label for="present_village">Village/ Road/ House/ Flat</label><textarea id="present_village" name="present_village"></textarea>
          <label for="present_district">District</label><select id="present_district" name="present_district"><option value="">Select</option><option value="55">Rangpur</option></select>
        </fieldset>
        <fieldset><legend>Permanent Address (স্থায়ী ঠিকানা)</legend>
          <label for="same_as_present">Same as Present Address</label><input id="same_as_present" name="same_as_present" type="checkbox" />
          <label for="permanent_village">Village/ Road/ House/ Flat</label><textarea id="permanent_village" name="permanent_village"></textarea>
          <label for="permanent_district">District</label><select id="permanent_district" name="permanent_district"><option value="">Select</option><option value="55">Rangpur</option></select>
        </fieldset>
        <fieldset><legend>SSC/Equivalent Level</legend>
          <label for="ssc_exam">Examination</label><select id="ssc_exam" name="ssc_exam"><option value="">Select</option><option value="1">S.S.C</option><option value="2">Dakhil</option></select>
          <label for="ssc_board">Board</label><select id="ssc_board" name="ssc_board"><option value="">Select</option><option value="17">Madrasah</option></select>
          <label for="ssc_result_type">Result</label><select id="ssc_result_type" name="ssc_result_type"><option value="">Select</option><option value="5">GPA(out of 5)</option></select>
          <label for="ssc_year">Passing Year</label><select id="ssc_year" name="ssc_year"><option value="">Select</option><option value="2018">2018</option></select>
        </fieldset>
        <fieldset><legend>HSC/Equivalent Level</legend>
          <label for="hsc_exam">Examination</label><select id="hsc_exam" name="hsc_exam"><option value="">Select</option><option value="1">H.S.C</option><option value="2">Alim</option></select>
          <label for="hsc_board">Board</label><select id="hsc_board" name="hsc_board"><option value="">Select</option><option value="17">Madrasah</option></select>
          <label for="hsc_result_type">Result</label><select id="hsc_result_type" name="hsc_result_type"><option value="">Select</option><option value="5">GPA(out of 5)</option></select>
          <label for="hsc_year">Passing Year</label><select id="hsc_year" name="hsc_year"><option value="">Select</option><option value="2020">2020</option></select>
        </fieldset>
        <fieldset><legend>Graduation/Equivalent Level</legend>
          <label for="gra_exam">Examination</label><select id="gra_exam" name="gra_exam"><option value="">Select</option><option value="1">B.Sc Engineering</option></select>
          <label for="gra_result_type">Result</label><select id="gra_result_type" name="gra_result_type"><option value="">Select</option><option value="4">CGPA(out of 4)</option></select>
          <label for="gra_year">Passing Year</label><select id="gra_year" name="gra_year"><option value="">Select</option><option value="2024">2024</option></select>
          <label for="gra_duration">Course Duration</label><select id="gra_duration" name="gra_duration"><option value="">Select</option><option value="04">04 Years</option></select>
        </fieldset>
        <fieldset><legend>Masters/Equivalent Level</legend>
          <label for="if_applicable_mas">If Applicable</label><input id="if_applicable_mas" name="if_applicable_mas" type="checkbox" />
          <label for="mas_duration">Course Duration</label><select id="mas_duration" name="mas_duration"><option value="">Select</option><option value="1.5">1.5 Years</option></select>
        </fieldset>
        <label for="captcha">Enter the Verification Code</label><input id="captcha" name="captcha" type="text" />
        <label for="agree">I declare that the information provided above are correct</label><input id="agree" name="agree" type="checkbox" />
      </form>
    `;

    expect(resolveSiteAdapter(window.location.href, document).id).toBe(TeletalkAdapter.id);
    const scan = await PageScanner.scanPage(profile);
    const approved = scan.planItems.filter((i) => i.status === 'Matched' && i.isApproved);
    const report = await VerificationEngine.executePlan('ndr_live_dom_test', approved);

    const ndrFailed = report.items
      .filter((i) => i.status === 'Fill Failed')
      .map((i) => ({
        selector: i.selector,
        canonicalId: i.canonicalId,
        proposed: i.proposedValue,
        reason: i.verificationMessage || i.statusReason,
      }));
    expect(ndrFailed).toEqual([]);
    expect(report.failedVerification).toBe(0);
    expect((document.getElementById('name') as HTMLInputElement).value).toBe('MD. DEMO APPLICANT');
    expect((document.getElementById('name_bn') as HTMLInputElement).value).toBe('মোঃ ডেমো আবেদনকারী');
    expect((document.getElementById('dob') as HTMLInputElement).value).toBe('2002-09-01');
    expect((document.getElementById('nid') as HTMLSelectElement).value).toBe('1');
    expect((document.getElementById('breg') as HTMLSelectElement).value).toBe('0');
    expect((document.getElementById('passport') as HTMLSelectElement).value).toBe('0');
    expect((document.getElementById('mobile') as HTMLInputElement).value).toBe('01700000001');
    expect((document.getElementById('confirm_mobile') as HTMLInputElement).value).toBe('01700000001');
    expect((document.getElementById('quota') as HTMLSelectElement).value).toBe('8');
    expect((document.getElementById('dep_status') as HTMLSelectElement).value).toBe('5');
    expect((document.getElementById('same_as_present') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('ssc_exam') as HTMLSelectElement).value).toBe('2');
    expect((document.getElementById('hsc_exam') as HTMLSelectElement).value).toBe('2');
    expect((document.getElementById('gra_exam') as HTMLSelectElement).value).toBe('1');
    expect((document.getElementById('gra_duration') as HTMLSelectElement).value).toBe('04');
    // Masters untouched when hasMasters is false, captcha & agree untouched
    expect((document.getElementById('if_applicable_mas') as HTMLInputElement).checked).toBe(false);
    expect((document.getElementById('mas_duration') as HTMLSelectElement).value).toBe('');
    expect((document.getElementById('captcha') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('agree') as HTMLInputElement).checked).toBe(false);
  });

  it('handles BB cascading Exam -> Group, Grade unlocking disabled GPA/Out of, and unusual placeholder option values', async () => {
    setUrl('https://erecruitment.bb.org.bd/onlineapp/appform.php');

    const profile = structuredClone(sampleDemoProfile);
    profile.ssc = {
      ...profile.ssc,
      examination: 'Dakhil',
      board: 'Madrasah',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2018',
    };
    profile.hasMasters = false;

    document.body.innerHTML = `
      <form action="/onlineapp/appform.php">
        <table id="eduTable">
          <tr>
            <td rowspan="2">Level</td>
            <td rowspan="2">Name of Examination</td>
            <td rowspan="2">Year of Study</td>
            <td rowspan="2">Group /Subject</td>
            <td rowspan="2">Division/Class/Grade</td>
            <td colspan="2">Grade</td>
            <td rowspan="2">Board /University/Institute</td>
            <td rowspan="2">Year of Passing [yyyy]</td>
            <td rowspan="2">Result Published by Controller of Exam [dd/mm/yyyy]</td>
          </tr>
          <tr>
            <td>GPA /CGPA</td>
            <td>Out of</td>
          </tr>
          <tr>
            <td>SSC/Equivalent</td>
            <td><select id="s_exam"><option value="00">--Select--</option><option value="1">SSC</option><option value="4">Dakhil</option></select></td>
            <td></td>
            <td><select id="s_group"><option value="-">--Select--</option></select></td>
            <td><select id="s_res"><option value="Select">--Select--</option><option value="1">First Division</option><option value="GPA">Grade</option></select></td>
            <td><input id="s_gpa" type="text" disabled /></td>
            <td><input id="s_out" type="text" disabled /></td>
            <td><input id="s_board" type="text" /></td>
            <td><input id="s_year" type="text" value="0" /></td>
            <td><input id="s_pub" type="text" /></td>
          </tr>
        </table>
      </form>
    `;

    const sExam = document.getElementById('s_exam') as HTMLSelectElement;
    const sGroup = document.getElementById('s_group') as HTMLSelectElement;
    const sRes = document.getElementById('s_res') as HTMLSelectElement;
    const sGpa = document.getElementById('s_gpa') as HTMLInputElement;
    const sOut = document.getElementById('s_out') as HTMLInputElement;

    sExam.addEventListener('change', () => {
      if (sExam.value === '4') {
        sGroup.innerHTML = '<option value="-">--Select--</option><option value="SCI">Science</option><option value="HUM">General</option>';
      }
    });
    sRes.addEventListener('change', () => {
      const enable = sRes.value === 'GPA';
      sGpa.disabled = !enable;
      sOut.disabled = !enable;
    });

    const scan = await PageScanner.scanPage(profile);
    const approved = scan.planItems.filter((i) => i.status === 'Matched' && i.isApproved);
    const report = await VerificationEngine.executePlan('bb_dynamic_test', approved);
    expect(failedItemsFor(report)).toEqual([]);

    const cascadeRes = await PageScanner.resolveCascadingFields(document, profile);
    expect(cascadeRes.educationResolved).toBe(true);
    expect(sExam.value).toBe('4');
    expect(sGroup.value).toBe('SCI');
    expect(sRes.value).toBe('GPA');
    expect(sGpa.disabled).toBe(false);
    expect(sGpa.value).toBe('5.0');
    expect(sOut.disabled).toBe(false);
    expect(sOut.value).toBe('5');
    expect((document.getElementById('s_year') as HTMLInputElement).value).toBe('2018');
  });

  it('waits for delayed exam and Group /Subject options when the option count stays unchanged', async () => {
    const profile = structuredClone(sampleDemoProfile);
    profile.ssc = {
      ...profile.ssc,
      examination: 'Dakhil',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
    };
    profile.hasMasters = false;

    document.body.innerHTML = `
      <form action="/onlineapp/appform.php">
        <table>
          <tr>
            <td>SSC/Equivalent</td>
            <td><select id="async_exam"><option value="">--Select--</option></select></td>
            <td></td>
            <td><select id="async_group"><option value="">--Select--</option><option value="ARTS">Arts</option></select></td>
            <td><select id="async_result"><option value="">--Select--</option><option value="Grade">Grade</option></select></td>
            <td><input id="async_gpa" disabled /></td>
            <td><input id="async_out" disabled /></td>
          </tr>
        </table>
      </form>
    `;

    const exam = document.getElementById('async_exam') as HTMLSelectElement;
    const group = document.getElementById('async_group') as HTMLSelectElement;
    exam.addEventListener('change', () => {
      setTimeout(() => {
        group.innerHTML = '<option value="">--Select--</option><option value="SCI">Science</option>';
      }, 1300);
    });
    setTimeout(() => {
      exam.innerHTML = '<option value="">--Select--</option><option value="Dakhil">Dakhil</option>';
    }, 1300);
    document.getElementById('async_result')!.addEventListener('change', () => {
      (document.getElementById('async_gpa') as HTMLInputElement).disabled = false;
      (document.getElementById('async_out') as HTMLInputElement).disabled = false;
    });

    const result = await BangladeshBankAdapter.resolveCascadingFields!(document, profile);
    expect(result.educationResolved).toBe(true);
    expect(exam.value).toBe('Dakhil');
    expect(group.value).toBe('SCI');
    expect((document.getElementById('async_result') as HTMLSelectElement).value).toBe('Grade');
  });

  it('maps saved numeric education choices to the manually selected Bangladesh Bank options', async () => {
    const profile = structuredClone(sampleDemoProfile);
    profile.ssc = { ...profile.ssc, examination: 'Dakhil', groupSubject: '1' };
    profile.hsc = { ...profile.hsc, examination: 'Alim', groupSubject: '1' };
    profile.graduation = { ...profile.graduation!, examination: '1' };

    document.body.innerHTML = `
      <table>
        <tr>
          <td>SSC/Equivalent</td>
          <td><select id="cboSSC"><option value="-1">--Select--</option><option value="Dakhil">Dakhil</option></select></td>
          <td></td>
          <td><select id="cboSSCGroupSubject"><option value="-1">--Select--</option><option value="SCI">Science</option></select></td>
        </tr>
        <tr>
          <td>HSC/Equivalent</td>
          <td><select id="cboHSC"><option value="-1">--Select--</option><option value="Alim">Alim</option></select></td>
          <td></td>
          <td><select id="cboHSCGroupSubject"><option value="-1">--Select--</option><option value="SCI">Science</option></select></td>
        </tr>
        <tr>
          <td>Graduation</td>
          <td><select id="cboGrad"><option value="-1">--Select--</option><option value="B.Sc. Eng.">B.Sc. Eng.</option></select></td>
          <td><select id="Gradnoyear"><option value="-1">--Select--</option><option value="4">4</option></select></td>
          <td><select id="cboGradGroupSubject"><option value="-1">--Select--</option><option value="CSE">Computer Science &amp; Engineering</option></select></td>
        </tr>
      </table>
    `;

    expect(
      BangladeshBankAdapter.transformProposedValue(
        'education.ssc.group',
        '1',
        document.getElementById('cboSSCGroupSubject')!
      )
    ).toBe('Science');

    await BangladeshBankAdapter.resolveCascadingFields!(document, profile);

    expect((document.getElementById('cboSSCGroupSubject') as HTMLSelectElement).value).toBe('SCI');
    expect((document.getElementById('cboHSCGroupSubject') as HTMLSelectElement).value).toBe('SCI');
    expect((document.getElementById('cboGrad') as HTMLSelectElement).value).toBe('B.Sc. Eng.');
  });

  it('matches exact live erecruitment.bb.org.bd/onlineapp/appform.php DOM (no thead/th, rdoGender duplicate ID, Unmarried, GOPALGONJ, setCGPA, dd/mm/yyyy result publish date)', async () => {
    setUrl('https://erecruitment.bb.org.bd/onlineapp/appform.php');

    const profile = structuredClone(sampleDemoProfile);
    profile.personal.applicantNameEn = 'MD. MAHFUZAR RAHMAN';
    profile.personal.gender = 'Male';
    profile.personal.maritalStatus = 'Single';
    profile.personal.dob = '2002-09-01';
    profile.address.permanent.district = 'Gopalganj';
    profile.ssc = {
      ...profile.ssc,
      examination: 'Dakhil',
      board: 'Madrasah',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2018',
      resultPublishDate: '2018-05-06',
    };
    profile.hsc = {
      ...profile.hsc,
      examination: 'Alim',
      board: 'Madrasah',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2020',
      resultPublishDate: '2021-01-30',
    };
    profile.hasGraduation = true;
    profile.graduation = {
      ...profile.graduation!,
      examination: 'B.Sc Engineering',
      subjectDegree: 'Computer Science and Engineering',
      universityInstitute: 'Rajshahi University',
      resultType: 'CGPA (out of 4)',
      gpa: '3.51',
      gpaScale: '4.00',
      passingYear: '2024',
      courseDuration: '4 Years',
      resultPublishDate: '2026-09-22',
    };
    profile.hasMasters = false;

    let checkNeedCalls = 0;

    document.body.innerHTML = `
      <form action="appform.php" method="post">
        <table>
          <tr><td>Name *</td><td>:</td><td><input id="txtName" name="txtName" type="text" /></td><td>Nationality *</td><td>:</td><td><input id="txtNationality" name="txtNationality" type="text" /></td></tr>
          <tr>
            <td>Sex *</td><td>:</td>
            <td>
              <label><input type="radio" name="rdoGender" id="rdoGender_0" /> Female</label>
              <label><input type="radio" name="rdoGender" id="rdoGender_1" /> Male</label>
              <label><input type="radio" name="rdoGender" id="rdoGender_1" /> Third</label>
            </td>
            <td>NID/Birth Reg*</td><td>:</td><td><input id="txtNid" name="txtNid" type="text" /></td>
          </tr>
          <tr>
            <td>Marital Status*</td><td>:</td>
            <td>
              <select id="cboMarital" name="cboMarital">
                <option value="-1">--Select--</option>
                <option value="Unmarried">Unmarried</option>
                <option value="Married">Married</option>
              </select>
            </td>
            <td>Present Address*</td><td>:</td><td><textarea id="txtPresAdd" name="txtPresAdd"></textarea></td>
          </tr>
          <tr><td>Father's Name *</td><td>:</td><td><input id="txtFatherName" name="txtFatherName" type="text" /></td><td>Mother's Name*</td><td>:</td><td><input id="txtMotherName" name="txtMotherName" type="text" /></td></tr>
          <tr><td>Contact Number*</td><td>:</td><td><input id="txtPhone" name="txtPhone" type="text" /></td><td>Email Address (if any)</td><td>:</td><td><input id="txtEmail" name="txtEmail" type="text" /></td></tr>
          <tr><td>Date of Birth *</td><td>:</td><td><input id="txtDateFrom" name="txtDateFrom" type="text" /></td></tr>
          <tr><td>Age as on 01/11/2026</td><td>:</td><td><input id="txtAge" name="txtAge" type="text" /></td></tr>
          <tr>
            <td>District* (Mentioned in the Permanent Address.)</td><td>:</td>
            <td>
              <select id="cboDistrict" name="cboDistrict">
                <option value="0">--Please Select--</option>
                <option value="DHAKA">DHAKA</option>
                <option value="GOPALGONJ">GOPALGONJ</option>
              </select>
            </td>
          </tr>
        </table>
        <table id="liveEdu">
          <tr>
            <td rowspan="2">Level</td>
            <td rowspan="2">Name of Examination</td>
            <td rowspan="2">Year of Study</td>
            <td rowspan="2">Group /Subject</td>
            <td rowspan="2">Division/Class/Grade</td>
            <td colspan="2">Grade</td>
            <td rowspan="2">Board /University/Institute</td>
            <td rowspan="2">Year of Passing [yyyy]</td>
            <td rowspan="2">Result Published by Controller of Exam [dd/mm/yyyy]</td>
          </tr>
          <tr>
            <td>GPA/CGPA</td>
            <td>Out of</td>
          </tr>
          <tr>
            <td>SSC/Equivalent</td>
            <td><select name="cboSSC" id="cboSSC"><option value="-1">--Select--</option><option value="SSC">SSC</option><option value="Dakhil">Dakhil</option><option value="O Level">O Level</option></select></td>
            <td></td>
            <td><select name="cboSSCGroupSubject" id="cboSSCGroupSubject"><option value="-1">--Select--</option><option value="Science">Science</option><option value="Humanities">Humanities</option></select></td>
            <td><select name="cboSSCResult" id="cboSSCResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Grade">Grade</option></select></td>
            <td><input type="text" name="txtSSCGPA" id="txtSSCGPA" disabled maxlength="4" /></td>
            <td><input type="text" name="txtSSCOutOf" id="txtSSCOutOf" disabled maxlength="4" /></td>
            <td><input type="text" name="txtSSCBoard" id="txtSSCBoard" /></td>
            <td><input type="text" name="txtSSCYear" id="txtSSCYear" maxlength="4" /></td>
            <td><input type="text" name="txtSSCResYear" id="txtSSCResYear" maxlength="10" /></td>
          </tr>
          <tr>
            <td>HSC/Equivalent</td>
            <td><select name="cboHSC" id="cboHSC"><option value="-1">--Select--</option><option value="HSC">HSC</option><option value="Alim">Alim</option></select></td>
            <td></td>
            <td><select name="cboHSCGroupSubject" id="cboHSCGroupSubject"><option value="-1">--Select--</option><option value="Science">Science</option></select></td>
            <td><select name="cboHSCResult" id="cboHSCResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Grade">Grade</option></select></td>
            <td><input type="text" name="txtHSCGPA" id="txtHSCGPA" disabled maxlength="4" /></td>
            <td><input type="text" name="txtHSCOutOf" id="txtHSCOutOf" disabled maxlength="4" /></td>
            <td><input type="text" name="txtHSCBoard" id="txtHSCBoard" /></td>
            <td><input type="text" name="txtHSCYear" id="txtHSCYear" maxlength="4" /></td>
            <td><input type="text" name="txtHSCResYear" id="txtHSCResYear" maxlength="10" /></td>
          </tr>
          <tr>
            <td>Graduation</td>
            <td><select name="cboGrad" id="cboGrad"><option value="-1">--Select--</option><option value="B.Sc. Eng.">B.Sc. Eng.</option><option value="B.Sc. Hons">B.Sc. Hons</option></select></td>
            <td><select name="Gradnoyear" id="Gradnoyear"><option value="-1">--Select--</option><option value="3">3</option><option value="4">4</option><option value="5">5</option></select></td>
            <td><select name="cboGradGroupSubject" id="cboGradGroupSubject"><option value="-1">--Select--</option><option value="Computer Science &amp; Engineering">Computer Science &amp; Engineering</option></select></td>
            <td><select name="cboGradResult" id="cboGradResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Grade">Grade</option></select></td>
            <td><input type="text" name="txtGradGPA" id="txtGradGPA" disabled maxlength="5" /></td>
            <td><input type="text" name="txtGradOutOf" id="txtGradOutOf" disabled maxlength="4" /></td>
            <td><input type="text" name="txtGradBoard" id="txtGradBoard" /></td>
            <td><input type="text" name="txtGradYear" id="txtGradYear" maxlength="4" /></td>
            <td><input type="text" name="txtGradResYear" id="txtGradResYear" maxlength="10" /></td>
          </tr>
          <tr>
            <td>Post Graduation</td>
            <td><select name="cboPG" id="cboPG"><option value="-1">--Select--</option><option value="M.Sc.">M.Sc.</option><option value="M.Sc. Eng.">M.Sc. Eng.</option></select></td>
            <td></td>
            <td><select name="cboPGGroupSubject" id="cboPGGroupSubject"><option value="-1">--Select--</option><option value="Computer Science &amp; Engineering">Computer Science &amp; Engineering</option></select></td>
            <td><select name="cboPGResult" id="cboPGResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Grade">Grade</option></select></td>
            <td><input type="text" name="txtPGGPA" id="txtPGGPA" disabled maxlength="5" /></td>
            <td><input type="text" name="txtPGOutOf" id="txtPGOutOf" disabled maxlength="4" /></td>
            <td><input type="text" name="txtPGBoard" id="txtPGBoard" /></td>
            <td><input type="text" name="txtPGYear" id="txtPGYear" value="0" maxlength="4" /></td>
            <td><input type="text" name="txtPGResYear" id="txtPGResYear" maxlength="10" /></td>
          </tr>
        </table>
      </form>
    `;

    const bindSetCGPA = (resId: string, gpaId: string, outId: string) => {
      document.getElementById(resId)!.addEventListener('change', (e) => {
        const isGrade = (e.target as HTMLSelectElement).value === 'Grade';
        (document.getElementById(gpaId) as HTMLInputElement).disabled = !isGrade;
        (document.getElementById(outId) as HTMLInputElement).disabled = !isGrade;
      });
    };
    bindSetCGPA('cboSSCResult', 'txtSSCGPA', 'txtSSCOutOf');
    bindSetCGPA('cboHSCResult', 'txtHSCGPA', 'txtHSCOutOf');
    bindSetCGPA('cboGradResult', 'txtGradGPA', 'txtGradOutOf');
    bindSetCGPA('cboPGResult', 'txtPGGPA', 'txtPGOutOf');

    document.querySelectorAll('input[name="rdoGender"]').forEach((r) =>
      r.addEventListener('click', () => {
        checkNeedCalls++;
      })
    );
    document.getElementById('cboMarital')!.addEventListener('change', () => {
      checkNeedCalls++;
    });

    const scan = await PageScanner.scanPage(profile);
    const approved = scan.planItems.filter((i) => i.status === 'Matched' && i.isApproved);
    const report = await VerificationEngine.executePlan('live_bb_appform_test', approved);
    expect(failedItemsFor(report)).toEqual([]);

    await PageScanner.resolveCascadingFields(document, profile);

    const radios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="rdoGender"]'));
    expect(radios[0].checked).toBe(false);
    expect(radios[1].checked).toBe(true);
    expect(radios[2].checked).toBe(false);
    expect(checkNeedCalls).toBeGreaterThanOrEqual(1);

    expect((document.getElementById('cboMarital') as HTMLSelectElement).value).toBe('Unmarried');
    expect((document.getElementById('txtFatherName') as HTMLInputElement).value).toBe(profile.personal.fatherNameEn);
    expect((document.getElementById('txtMotherName') as HTMLInputElement).value).toBe(profile.personal.motherNameEn);
    expect((document.getElementById('txtPhone') as HTMLInputElement).value).toBe(profile.personal.mobile);
    expect((document.getElementById('txtEmail') as HTMLInputElement).value).toBe(profile.personal.email);
    expect((document.getElementById('txtNid') as HTMLInputElement).value).toBe(profile.personal.nid);
    expect((document.getElementById('txtDateFrom') as HTMLInputElement).value).toBe('01-09-2002');
    expect((document.getElementById('txtAge') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('cboDistrict') as HTMLSelectElement).value).toBe('GOPALGONJ');

    expect((document.getElementById('cboSSC') as HTMLSelectElement).value).toBe('Dakhil');
    expect((document.getElementById('cboSSCGroupSubject') as HTMLSelectElement).value).toBe('Science');
    expect((document.getElementById('cboSSCResult') as HTMLSelectElement).value).toBe('Grade');
    expect((document.getElementById('txtSSCGPA') as HTMLInputElement).value).toBe('5.0');
    expect((document.getElementById('txtSSCOutOf') as HTMLInputElement).value).toBe('5');
    expect((document.getElementById('txtSSCBoard') as HTMLInputElement).value).toBe('Madrasah');
    expect((document.getElementById('txtSSCYear') as HTMLInputElement).value).toBe('2018');
    expect((document.getElementById('txtSSCResYear') as HTMLInputElement).value).toBe('06/05/2018');

    expect((document.getElementById('cboHSC') as HTMLSelectElement).value).toBe('Alim');
    expect((document.getElementById('cboHSCGroupSubject') as HTMLSelectElement).value).toBe('Science');
    expect((document.getElementById('cboHSCResult') as HTMLSelectElement).value).toBe('Grade');
    expect((document.getElementById('txtHSCGPA') as HTMLInputElement).value).toBe('5.0');
    expect((document.getElementById('txtHSCOutOf') as HTMLInputElement).value).toBe('5');
    expect((document.getElementById('txtHSCResYear') as HTMLInputElement).value).toBe('30/01/2021');

    expect((document.getElementById('cboGrad') as HTMLSelectElement).value).toBe('B.Sc. Eng.');
    expect((document.getElementById('Gradnoyear') as HTMLSelectElement).value).toBe('4');
    expect((document.getElementById('cboGradGroupSubject') as HTMLSelectElement).value).toBe('Computer Science & Engineering');
    expect((document.getElementById('cboGradResult') as HTMLSelectElement).value).toBe('Grade');
    expect((document.getElementById('txtGradGPA') as HTMLInputElement).value).toBe('3.51');
    expect((document.getElementById('txtGradOutOf') as HTMLInputElement).value).toBe('4');
    expect((document.getElementById('txtGradBoard') as HTMLInputElement).value).toBe('Rajshahi University');
    expect((document.getElementById('txtGradYear') as HTMLInputElement).value).toBe('2024');
    expect((document.getElementById('txtGradResYear') as HTMLInputElement).value).toBe('22/09/2026');

    expect((document.getElementById('cboPG') as HTMLSelectElement).value).toBe('-1');
    expect((document.getElementById('txtPGYear') as HTMLInputElement).value).toBe('0');
  });

  it('handles 3 wrapping layout tables, Post Graduation M.Sc Engineering -> M.Sc. Eng., and placeholder -1 select filtering', async () => {
    setUrl('https://erecruitment.bb.org.bd/onlineapp/appform.php');

    const profile = structuredClone(sampleDemoProfile);
    profile.personal.applicantNameEn = 'MD. MAHFUZAR RAHMAN';
    profile.ssc = {
      ...profile.ssc,
      examination: 'Dakhil',
      board: 'Madrasah',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2018',
      resultPublishDate: '2018-05-06',
    };
    profile.hsc = {
      ...profile.hsc,
      examination: 'Alim',
      board: 'Madrasah',
      groupSubject: 'Science',
      resultType: 'GPA (out of 5)',
      gpa: '5.0',
      gpaScale: '5.00',
      passingYear: '2020',
      resultPublishDate: '2021-01-30',
    };
    profile.hasGraduation = true;
    profile.graduation = {
      ...profile.graduation!,
      examination: 'B.Sc Engineering',
      subjectDegree: 'Computer Science and Engineering',
      universityInstitute: 'Rajshahi University',
      resultType: 'CGPA (out of 4)',
      gpa: '3.51',
      gpaScale: '4.00',
      passingYear: '2024',
      courseDuration: '4 Years',
      resultPublishDate: '2026-09-22',
    };
    profile.hasMasters = true;
    profile.masters = {
      examination: 'M.Sc Engineering',
      subjectDegree: 'Computer Science & Engineering',
      universityInstitute: 'Rajshahi University',
      resultType: 'CGPA (out of 4)',
      gpa: '3.85',
      gpaScale: '4.00',
      passingYear: '2025',
      courseDuration: '1.5 Years',
      resultPublishDate: '2025-11-15',
    };

    document.body.innerHTML = `
      <form id="frmAppForm" name="frmAppForm" method="post" enctype="multipart/form-data">
        <table border="0" width="100%"><tr><td>
          <table border="1"><tr><td>
            <table border="0"><tr><td>
              <table border="1" style="border-collapse:collapse">
                <tbody>
                  <tr class="tableSubHeader">
                    <td rowspan="2">Level</td>
                    <td rowspan="2">Name ofExamination&nbsp;</td>
                    <td rowspan="2">Year of Study </td>
                    <td rowspan="2">Group /Subject  </td>
                    <td rowspan="2">Division/Class/Grade&nbsp;</td>
                    <td colspan="2">Grade</td>
                    <td rowspan="2">Board /University/Institute  </td>
                    <td rowspan="2" align="center">Year of Passing[yyyy]</td>
                    <td rowspan="2" align="center">Result Published byController of Exam[dd/mm/yyyy]</td>
                  </tr>
                  <tr>
                    <td>GPA/CGPA</td>
                    <td>Out of</td>
                  </tr>
                  <tr>
                    <td align="left" class="breadcrumbcombo1">SSC/Equivalent</td>
                    <td align="left"><select name="cboSSC" id="cboSSC"><option value="-1">--Select--</option><option value="SSC">SSC</option><option value="Dakhil">Dakhil</option><option value="O Level">O Level</option></select></td>
                    <td></td>
                    <td align="left"><select name="cboSSCGroupSubject" id="cboSSCGroupSubject"><option value="-1">--Select--</option><option value="Science">Science</option><option value="Arts">Arts</option></select></td>
                    <td align="left"><select name="cboSSCResult" id="cboSSCResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Grade">Grade</option></select></td>
                    <td align="centre"><input type="text" name="txtSSCGPA" id="txtSSCGPA" value="" disabled="disabled"></td>
                    <td align="centre"><input type="text" name="txtSSCOutOf" id="txtSSCOutOf" value="" disabled="disabled"></td>
                    <td align="centre"><input type="text" name="txtSSCBoard" id="txtSSCBoard" value=""></td>
                    <td align="centre"><input type="text" name="txtSSCYear" id="txtSSCYear" value=""></td>
                    <td align="centre"><input type="text" name="txtSSCResYear" id="txtSSCResYear" value=""></td>
                  </tr>
                  <tr>
                    <td align="left" class="breadcrumb">HSC/Equivalent</td>
                    <td align="left"><select name="cboHSC" id="cboHSC"><option value="-1">--Select--</option><option value="HSC">HSC</option><option value="Alim">Alim</option></select></td>
                    <td></td>
                    <td align="left"><select name="cboHSCGroupSubject" id="cboHSCGroupSubject"><option value="-1">--Select--</option><option value="Science">Science</option></select></td>
                    <td align="left"><select name="cboHSCResult" id="cboHSCResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Grade">Grade</option></select></td>
                    <td align="centre"><input type="text" name="txtHSCGPA" id="txtHSCGPA" value="" disabled="disabled"></td>
                    <td align="centre"><input type="text" name="txtHSCOutOf" id="txtHSCOutOf" value="" disabled="disabled"></td>
                    <td align="centre"><input type="text" name="txtHSCBoard" id="txtHSCBoard" value=""></td>
                    <td align="centre"><input type="text" name="txtHSCYear" id="txtHSCYear" value=""></td>
                    <td align="centre"><input type="text" name="txtHSCResYear" id="txtHSCResYear" value=""></td>
                  </tr>
                  <tr>
                    <td align="left" class="breadcrumb">Graduation</td>
                    <td align="left">
                      <select name="cboGrad" id="cboGrad">
                        <option value="-1">--Select--</option>
                        <option value="B.Sc. Eng.">B.Sc. Eng.</option>
                        <option value="B.Sc. Hons">B.Sc. Hons</option>
                        <option value="B.Sc.">B.Sc.</option>
                      </select>
                    </td>
                    <td><select name="Gradnoyear" id="Gradnoyear"><option value="-1" selected="selected">--Select--</option><option value="3">3</option><option value="4">4</option><option value="5">5</option></select></td>
                    <td align="left"><select name="cboGradGroupSubject" id="cboGradGroupSubject"><option value="-1">--Select--</option><option value="Computer Science &amp; Engineering">Computer Science &amp; Engineering</option></select></td>
                    <td align="left"><select name="cboGradResult" id="cboGradResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Grade">Grade</option></select></td>
                    <td align="centre"><input type="text" name="txtGradGPA" id="txtGradGPA" value="" disabled="disabled"></td>
                    <td align="centre"><input type="text" name="txtGradOutOf" id="txtGradOutOf" value="" disabled="disabled"></td>
                    <td align="centre"><input type="text" name="txtGradBoard" id="txtGradBoard" value=""></td>
                    <td align="centre"><input type="text" name="txtGradYear" id="txtGradYear" value=""></td>
                    <td align="centre"><input type="text" name="txtGradResYear" id="txtGradResYear" value=""></td>
                  </tr>
                  <tr>
                    <td align="left" class="breadcrumb">Post Graduation</td>
                    <td align="left">
                      <select name="cboPG" id="cboPG">
                        <option value="-1">--Select--</option>
                        <option value="M.Sc.">M.Sc.</option>
                        <option value="M.A.">M.A.</option>
                        <option value="MBA">MBA</option>
                        <option value="M.Sc. Eng.">M.Sc. Eng.</option>
                      </select>
                    </td>
                    <td></td>
                    <td align="left"><select name="cboPGGroupSubject" id="cboPGGroupSubject"><option value="-1">--Select--</option><option value="Computer Science &amp; Engineering">Computer Science &amp; Engineering</option></select></td>
                    <td align="left"><select name="cboPGResult" id="cboPGResult"><option value="-1">--Select--</option><option value="First">First</option><option value="Grade">Grade</option></select></td>
                    <td align="centre"><input type="text" name="txtPGGPA" id="txtPGGPA" value="" disabled="disabled"></td>
                    <td align="centre"><input type="text" name="txtPGOutOf" id="txtPGOutOf" value="" disabled="disabled"></td>
                    <td align="centre"><input type="text" name="txtPGBoard" id="txtPGBoard" value=""></td>
                    <td align="centre"><input type="text" name="txtPGYear" id="txtPGYear" value="0"></td>
                    <td align="centre"><input type="text" name="txtPGResYear" id="txtPGResYear" value=""></td>
                  </tr>
                </tbody>
              </table>
            </td></tr></table>
          </td></tr></table>
        </td></tr></table>
      </form>
    `;

    const bindSetCGPA = (resultId: string, gpaId: string, outId: string) => {
      document.getElementById(resultId)?.addEventListener('change', (ev) => {
        const isGrade = (ev.target as HTMLSelectElement).value === 'Grade';
        (document.getElementById(gpaId) as HTMLInputElement).disabled = !isGrade;
        (document.getElementById(outId) as HTMLInputElement).disabled = !isGrade;
      });
    };
    bindSetCGPA('cboSSCResult', 'txtSSCGPA', 'txtSSCOutOf');
    bindSetCGPA('cboHSCResult', 'txtHSCGPA', 'txtHSCOutOf');
    bindSetCGPA('cboGradResult', 'txtGradGPA', 'txtGradOutOf');
    bindSetCGPA('cboPGResult', 'txtPGGPA', 'txtPGOutOf');

    // Placeholder selects (-1) must read as empty via ControlHandlerRouter.selectHandler
    expect(ControlHandlerRouter.selectHandler.getCurrentValue(document.getElementById('cboSSC')!)).toBe('');

    const scan = await PageScanner.scanPage(profile);
    const approved = scan.planItems.filter((i) => i.status === 'Matched' && i.isApproved);
    const report = await VerificationEngine.executePlan('bb_nested_tables_test', approved);
    expect(failedItemsFor(report)).toEqual([]);

    await PageScanner.resolveCascadingFields(document, profile);

    expect((document.getElementById('cboSSC') as HTMLSelectElement).value).toBe('Dakhil');
    expect((document.getElementById('cboSSCGroupSubject') as HTMLSelectElement).value).toBe('Science');
    expect((document.getElementById('cboSSCResult') as HTMLSelectElement).value).toBe('Grade');
    expect((document.getElementById('txtSSCGPA') as HTMLInputElement).value).toBe('5.0');
    expect((document.getElementById('txtSSCOutOf') as HTMLInputElement).value).toBe('5');
    expect((document.getElementById('txtSSCResYear') as HTMLInputElement).value).toBe('06/05/2018');

    expect((document.getElementById('cboHSC') as HTMLSelectElement).value).toBe('Alim');
    expect((document.getElementById('cboHSCGroupSubject') as HTMLSelectElement).value).toBe('Science');
    expect((document.getElementById('cboHSCResult') as HTMLSelectElement).value).toBe('Grade');
    expect((document.getElementById('txtHSCGPA') as HTMLInputElement).value).toBe('5.0');
    expect((document.getElementById('txtHSCOutOf') as HTMLInputElement).value).toBe('5');
    expect((document.getElementById('txtHSCResYear') as HTMLInputElement).value).toBe('30/01/2021');

    expect((document.getElementById('cboGrad') as HTMLSelectElement).value).toBe('B.Sc. Eng.');
    expect((document.getElementById('Gradnoyear') as HTMLSelectElement).value).toBe('4');
    expect((document.getElementById('cboGradGroupSubject') as HTMLSelectElement).value).toBe('Computer Science & Engineering');
    expect((document.getElementById('cboGradResult') as HTMLSelectElement).value).toBe('Grade');
    expect((document.getElementById('txtGradGPA') as HTMLInputElement).value).toBe('3.51');
    expect((document.getElementById('txtGradOutOf') as HTMLInputElement).value).toBe('4');
    expect((document.getElementById('txtGradResYear') as HTMLInputElement).value).toBe('22/09/2026');

    expect((document.getElementById('cboPG') as HTMLSelectElement).value).toBe('M.Sc. Eng.');
    expect((document.getElementById('cboPGGroupSubject') as HTMLSelectElement).value).toBe('Computer Science & Engineering');
    expect((document.getElementById('cboPGResult') as HTMLSelectElement).value).toBe('Grade');
    expect((document.getElementById('txtPGGPA') as HTMLInputElement).value).toBe('3.85');
    expect((document.getElementById('txtPGOutOf') as HTMLInputElement).value).toBe('4');
    expect((document.getElementById('txtPGYear') as HTMLInputElement).value).toBe('2025');
    expect((document.getElementById('txtPGResYear') as HTMLInputElement).value).toBe('15/11/2025');
  });
});
