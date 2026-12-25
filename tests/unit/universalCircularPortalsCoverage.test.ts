// @vitest-environment jsdom
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach } from 'vitest';
import { UniversalPageScanner } from '../../src/content/scanner/page-scanner';
import { FormDetector } from '../../src/content/form-detector';
import { FormDetector as ScannerFormDetector } from '../../src/content/scanner/form-detector';
import { resolveSiteAdapter } from '../../src/adapters/adapter-registry';
import { VerificationEngine } from '../../src/validation/verification-engine';
import { DocumentFieldDetector } from '../../src/documents/document-field-detector';
import { isSupportedJobPortalUrl } from '../../src/security/site-policy';
import { sampleDemoProfile } from '../../src/types/defaults';

function setUrl(url: string) {
  window.history.replaceState({}, '', '/');
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: new URL(url),
  });
}

describe('Universal Bangladesh Circular Coverage (Govt, Bank, PSC, IBA)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    setUrl('https://alljobs.teletalk.com.bd/application.php');
  });

  it('includes IBA, university edu.bd, and BB portals in manifest and site-policy without <all_urls>', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../manifest.json'), 'utf8')
    );
    expect(manifest.host_permissions).toContain('https://*.edu.bd/*');
    expect(manifest.host_permissions).toContain('https://*.iba-du.edu/*');
    expect(manifest.host_permissions).toContain('https://*.bb.org.bd/*');
    expect(manifest.host_permissions).not.toContain('<all_urls>');
    expect(isSupportedJobPortalUrl('https://iba-du.edu/recruitment/apply')).toBe(true);
    expect(isSupportedJobPortalUrl('https://career.du.edu.bd/apply')).toBe(true);
    expect(isSupportedJobPortalUrl('https://erecruitment.bb.org.bd/onlineapp/appform.php')).toBe(true);
    expect(isSupportedJobPortalUrl('https://bpsc.teletalk.com.bd/bcs/apply.php')).toBe(true);
  });

  it('detects and fills IBA / University Bootstrap form (.form-group labels + First/Last Name + Education Table + CV)', async () => {
    setUrl('https://career.iba-du.edu/recruitment/officer-2026');

    const profile = structuredClone(sampleDemoProfile);
    profile.personal.applicantNameEn = 'MD. DEMO APPLICANT';
    profile.personal.fatherNameEn = 'MD. DEMO FATHER';
    profile.personal.motherNameEn = 'DEMO MOTHER';
    profile.personal.email = 'applicant@example.com';
    profile.personal.mobile = '01700000001';
    profile.ssc = {
      ...profile.ssc,
      examination: 'Dakhil',
      board: 'Madrasah',
      groupSubject: 'Science',
      gpa: '5.00',
      passingYear: '2018',
      resultPublishDate: '2018-05-06',
    };
    profile.hsc = {
      ...profile.hsc,
      examination: 'Alim',
      board: 'Madrasah',
      groupSubject: 'Science',
      gpa: '5.00',
      passingYear: '2020',
      resultPublishDate: '2021-01-30',
    };
    profile.hasGraduation = true;
    profile.graduation = {
      ...profile.graduation!,
      examination: 'B.Sc Engineering',
      subjectDegree: 'Computer Science and Engineering',
      universityInstitute: 'Rajshahi University',
      gpa: '3.51',
      passingYear: '2024',
      resultPublishDate: '2026-09-22',
    };

    document.body.innerHTML = `
      <form id="iba-app-form">
        <h2>Institute of Business Administration (IBA), University of Dhaka - Officer Recruitment</h2>
        <div class="form-group">
          <label>First Name</label>
          <div><input type="text" name="applicant_first" id="applicant_first" /></div>
        </div>
        <div class="form-group">
          <label>Last Name</label>
          <div><input type="text" name="applicant_last" id="applicant_last" /></div>
        </div>
        <div class="form-group">
          <label>Email</label>
          <div><input type="email" name="candidate_email" id="candidate_email" /></div>
        </div>
        <div class="form-group">
          <label>Mobile Number</label>
          <div><input type="text" name="candidate_mobile" id="candidate_mobile" /></div>
        </div>
        <table>
          <caption>Educational Qualification</caption>
          <thead>
            <tr>
              <th>Level</th>
              <th>Examination</th>
              <th>Board / University</th>
              <th>Group / Subject</th>
              <th>GPA / CGPA</th>
              <th>Passing Year</th>
              <th>Result Publish Date</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>SSC</td>
              <td><input type="text" id="r1_exam" /></td>
              <td><input type="text" id="r1_board" /></td>
              <td><input type="text" id="r1_group" /></td>
              <td><input type="text" id="r1_gpa" /></td>
              <td><input type="text" id="r1_year" /></td>
              <td><input type="date" id="r1_date" /></td>
            </tr>
            <tr>
              <td>HSC</td>
              <td><input type="text" id="r2_exam" /></td>
              <td><input type="text" id="r2_board" /></td>
              <td><input type="text" id="r2_group" /></td>
              <td><input type="text" id="r2_gpa" /></td>
              <td><input type="text" id="r2_year" /></td>
              <td><input type="date" id="r2_date" /></td>
            </tr>
            <tr>
              <td>Graduation</td>
              <td><input type="text" id="r3_deg" /></td>
              <td><input type="text" id="r3_uni" /></td>
              <td><input type="text" id="r3_sub" /></td>
              <td><input type="text" id="r3_gpa" /></td>
              <td><input type="text" id="r3_year" /></td>
              <td><input type="date" id="r3_date" /></td>
            </tr>
          </tbody>
        </table>
        <div class="form-group">
          <label>Resume / CV</label>
          <input type="file" name="cv_file" id="cv_file" />
        </div>
      </form>
    `;

    expect(FormDetector.detectApplicationForms(document).some((f) => f.isGovernmentApplication)).toBe(true);
    expect(ScannerFormDetector.analyze(document).platformName).toBe('IBA / University Recruitment Portal');
    expect(DocumentFieldDetector.scanDocumentFields(document).some((d) => d.documentType === 'cv')).toBe(true);

    const scan = await UniversalPageScanner.scanPage(profile, document);
    const approved = scan.planItems.filter((i) => i.status === 'Matched' && i.isApproved);
    const report = await VerificationEngine.executePlan('iba_universal_test', approved);
    expect(
      report.items
        .filter((i) => i.status === 'Fill Failed')
        .map((i) => ({ sel: i.selector, cid: i.canonicalId, val: i.proposedValue, msg: i.verificationMessage }))
    ).toEqual([]);

    expect((document.getElementById('applicant_first') as HTMLInputElement).value).toBe('MD. DEMO');
    expect((document.getElementById('applicant_last') as HTMLInputElement).value).toBe('APPLICANT');
    expect((document.getElementById('candidate_email') as HTMLInputElement).value).toBe('applicant@example.com');
    expect((document.getElementById('candidate_mobile') as HTMLInputElement).value).toBe('01700000001');
    expect((document.getElementById('r1_exam') as HTMLInputElement).value).toBe('Dakhil');
    expect((document.getElementById('r1_board') as HTMLInputElement).value).toBe('Madrasah');
    expect((document.getElementById('r1_year') as HTMLInputElement).value).toBe('2018');
    expect((document.getElementById('r1_date') as HTMLInputElement).value).toBe('2018-05-06');
    expect((document.getElementById('r2_exam') as HTMLInputElement).value).toBe('Alim');
    expect((document.getElementById('r2_year') as HTMLInputElement).value).toBe('2020');
    expect((document.getElementById('r3_deg') as HTMLInputElement).value).toBe('B.Sc Engineering');
    expect((document.getElementById('r3_uni') as HTMLInputElement).value).toBe('Rajshahi University');
    expect((document.getElementById('r3_gpa') as HTMLInputElement).value).toBe('3.51');
    expect((document.getElementById('r3_year') as HTMLInputElement).value).toBe('2024');
  });

  it('fills BPSC / PSC Form-1 fields, Exam Centre, and detects State Bank BSC clones even on non-bb.org.bd origins', async () => {
    setUrl('https://bpsc.teletalk.com.bd/bcs/apply.php');
    const profile = structuredClone(sampleDemoProfile);
    profile.special = { ...profile.special, examCentre: 'Rajshahi', heightCm: '170', weightKg: '65' };

    document.body.innerHTML = `
      <form id="bcs_form">
        <h2>Bangladesh Public Service Commission - BCS Application Form</h2>
        <label for="name">Applicant's Name</label><input id="name" name="name" type="text" />
        <label for="father">Father's Name</label><input id="father" name="father" type="text" />
        <label for="exam_centre">Preferred Exam Centre</label>
        <select id="exam_centre" name="exam_centre">
          <option value="">--Select--</option>
          <option value="Dhaka">Dhaka</option>
          <option value="Rajshahi">Rajshahi</option>
        </select>
        <label for="dep_status">Departmental Status</label>
        <select id="dep_status" name="dep_status">
          <option value="">Select</option>
          <option value="Not Applicable">Not Applicable</option>
          <option value="Yes">Yes</option>
        </select>
        <input id="height_cm" name="height" type="text" />
        <input id="weight_kg" name="weight" type="text" />
        <input type="file" id="photo_file" name="photo_file" />
      </form>
    `;

    const adapter = resolveSiteAdapter(window.location.href, document);
    expect(adapter.id).toBe('bpsc');

    const scan = await UniversalPageScanner.scanPage(profile, document);
    const approved = scan.planItems.filter((i) => i.status === 'Matched' && i.isApproved);
    await VerificationEngine.executePlan('bpsc_test', approved);
    adapter.postFill?.(document, profile);

    expect((document.getElementById('exam_centre') as HTMLSelectElement).value).toBe('Rajshahi');
    expect((document.getElementById('dep_status') as HTMLSelectElement).value).toBe('Not Applicable');
    expect((document.getElementById('height_cm') as HTMLInputElement).value).toBe('170');
    expect((document.getElementById('weight_kg') as HTMLInputElement).value).toBe('65');

    // Non-BB bank portal using BB/BSC cboSSC/cboGrad/setCGPA markup still routes to bangladesh_bank adapter
    setUrl('https://erecruitment.sonalibank.com.bd/apply.php');
    document.body.innerHTML = `
      <form id="bankForm">
        <select id="cboSSC"><option value="-1">--Select--</option><option value="SSC">SSC</option></select>
        <select id="cboSSCResult" onchange="setCGPA('SSC');"><option value="-1">--Select--</option><option value="Grade">Grade</option></select>
        <select id="cboGrad"><option value="-1">--Select--</option><option value="B.Sc.">B.Sc.</option></select>
      </form>
    `;
    expect(resolveSiteAdapter(window.location.href, document).id).toBe('bangladesh_bank');
  });

  it('never misclassifies short password login forms as job application forms', () => {
    setUrl('https://career.bracbank.com/login');
    document.body.innerHTML = `
      <form id="loginForm">
        <label for="email">Email</label><input id="email" type="email" />
        <label for="password">Password</label><input id="password" type="password" />
        <label><input type="checkbox" /> Remember me on bank portal</label>
        <button type="submit">Login</button>
      </form>
    `;
    expect(FormDetector.detectApplicationForms(document).some((f) => f.isGovernmentApplication)).toBe(false);
    expect(ScannerFormDetector.analyze(document).hasJobForm).toBe(false);
  });
});
