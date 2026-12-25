// JobFill BD - Layer 2: Hierarchical Context Analyzer
// Implements Part F of Master Engineering Specification:
// Disambiguates identical labels (Roll, Result, Name, Board, Year, District)
// by inspecting surrounding section hierarchy and ancestor headings.

import { FieldEvidence } from '../content/field-extractor';

export type SectionCategory =
  | 'applicant'
  | 'father'
  | 'mother'
  | 'spouse'
  | 'present_address'
  | 'permanent_address'
  | 'ssc'
  | 'hsc'
  | 'graduation'
  | 'masters'
  | 'experience'
  | 'special'
  | 'unknown';

export interface ContextAnalysisResult {
  sectionCategory: SectionCategory;
  academicLevel?: 'ssc' | 'hsc' | 'graduation' | 'masters';
  addressType?: 'present' | 'permanent';
  personType?: 'applicant' | 'father' | 'mother' | 'spouse';
  confidence: number; // 0 - 100
  hierarchyPath: string;
}

export class ContextAnalyzer {
  public static analyze(evidence: FieldEvidence): ContextAnalysisResult {
    const immediateContext = `${evidence.tableHeader} ${evidence.legend}`.toLowerCase();
    const rawContext = `${evidence.tableHeader} ${evidence.legend} ${evidence.parentContextText}`.toLowerCase();
    const nameId = `${evidence.name} ${evidence.id}`.toLowerCase();

    // 0. Explicit HTML Name / ID Prefix Signals (e.g. ssc_roll, hsc_roll, grad_exam, board1, board2, exam3, exam4)
    const isSscIndexed = /\b(exam1|board1|ins1|roll1|group1|subject1|result1|gpa1|year1|pass1)\b|^(exam1|board1|ins1|roll1|group1|gpa1|year1)$/i.test(evidence.name) ||
      /\b(exam1|board1|ins1|roll1|group1|subject1|result1|gpa1|year1|pass1)\b|^(exam1|board1|ins1|roll1|group1|gpa1|year1)$/i.test(evidence.id);

    if (nameId.includes('ssc_') || nameId.startsWith('ssc') || nameId.includes('_ssc') || isSscIndexed) {
      return {
        sectionCategory: 'ssc',
        academicLevel: 'ssc',
        confidence: 100,
        hierarchyPath: 'Education > SSC (Field Signal)',
      };
    }

    const isHscIndexed = /\b(exam2|board2|ins2|roll2|group2|subject2|result2|gpa2|year2|pass2)\b|^(exam2|board2|ins2|roll2|group2|gpa2|year2)$/i.test(evidence.name) ||
      /\b(exam2|board2|ins2|roll2|group2|subject2|result2|gpa2|year2|pass2)\b|^(exam2|board2|ins2|roll2|group2|gpa2|year2)$/i.test(evidence.id);

    if (nameId.includes('hsc_') || nameId.startsWith('hsc') || nameId.includes('_hsc') || isHscIndexed) {
      return {
        sectionCategory: 'hsc',
        academicLevel: 'hsc',
        confidence: 100,
        hierarchyPath: 'Education > HSC (Field Signal)',
      };
    }

    const isGradIndexed = /\b(exam3|board3|ins3|roll3|group3|subject3|result3|gpa3|year3|pass3|duration3)\b|^(exam3|board3|ins3|roll3|group3|subject3|gpa3|year3|duration3)$/i.test(evidence.name) ||
      /\b(exam3|board3|ins3|roll3|group3|subject3|result3|gpa3|year3|pass3|duration3)\b|^(exam3|board3|ins3|roll3|group3|subject3|gpa3|year3|duration3)$/i.test(evidence.id);
    if (nameId.includes('grad_') || nameId.startsWith('grad') || nameId.includes('gra_') || nameId.includes('_grad') || isGradIndexed) {
      return {
        sectionCategory: 'graduation',
        academicLevel: 'graduation',
        confidence: 100,
        hierarchyPath: 'Education > Graduation (Field Signal)',
      };
    }

    const isMastersIndexed = /\b(exam4|board4|ins4|roll4|group4|subject4|result4|gpa4|year4|pass4|duration4)\b|^(exam4|board4|ins4|roll4|group4|subject4|gpa4|year4|duration4)$/i.test(evidence.name) ||
      /\b(exam4|board4|ins4|roll4|group4|subject4|result4|gpa4|year4|pass4|duration4)\b|^(exam4|board4|ins4|roll4|group4|subject4|gpa4|year4|duration4)$/i.test(evidence.id) ||
      nameId.includes('pg_');
    if (nameId.includes('mast_') || nameId.startsWith('mast') || nameId.includes('mas_') || nameId.includes('_mast') || isMastersIndexed) {
      return {
        sectionCategory: 'masters',
        academicLevel: 'masters',
        confidence: 100,
        hierarchyPath: 'Education > Masters (Field Signal)',
      };
    }

    // Check immediate row/legend context before outer container headings (e.g. an outer heading listing "SSC/HSC/Graduation")
    const classifyAcademic = (txt: string): ContextAnalysisResult | null => {
      if (
        txt.includes('masters') ||
        txt.includes('post graduation') ||
        txt.includes('post-graduation') ||
        txt.includes('post graduate') ||
        txt.includes('post-graduate') ||
        txt.includes('postgraduate') ||
        txt.includes('মাস্টার্স') ||
        txt.includes('স্নাতকোত্তর')
      ) {
        return { sectionCategory: 'masters', academicLevel: 'masters', confidence: 95, hierarchyPath: 'Education > Masters' };
      }
      if (
        txt.includes('graduation') ||
        txt.includes('bachelor') ||
        txt.includes('honours') ||
        txt.includes('undergraduate') ||
        txt.includes('স্নাতক')
      ) {
        return { sectionCategory: 'graduation', academicLevel: 'graduation', confidence: 95, hierarchyPath: 'Education > Graduation' };
      }
      if (
        txt.includes('hsc') ||
        txt.includes('h s c') ||
        txt.includes('higher secondary') ||
        txt.includes('diploma') ||
        txt.includes('alim') ||
        txt.includes('উচ্চ মাধ্যমিক') ||
        txt.includes('এইচএসসি')
      ) {
        return { sectionCategory: 'hsc', academicLevel: 'hsc', confidence: 95, hierarchyPath: 'Education > HSC' };
      }
      if (
        txt.includes('ssc') ||
        txt.includes('s s c') ||
        txt.includes('secondary school') ||
        txt.includes('dakhil') ||
        txt.includes('o level') ||
        txt.includes('মাধ্যমিক') ||
        txt.includes('এসএসসি')
      ) {
        return { sectionCategory: 'ssc', academicLevel: 'ssc', confidence: 95, hierarchyPath: 'Education > SSC' };
      }
      return null;
    };

    const immediateAcademic = classifyAcademic(immediateContext);
    if (immediateAcademic) return immediateAcademic;

    // 1. Academic Qualification Hierarchy (including outer heading fallback)
    const fallbackAcademic = classifyAcademic(rawContext);
    if (fallbackAcademic) return fallbackAcademic;

    // 2. Address Hierarchy (Present vs Permanent)
    if (
      rawContext.includes('permanent address') ||
      rawContext.includes('স্থায়ী ঠিকানা') ||
      evidence.name.toLowerCase().includes('permanent') ||
      evidence.id.toLowerCase().includes('permanent') ||
      evidence.name.toLowerCase().startsWith('perm_')
    ) {
      return {
        sectionCategory: 'permanent_address',
        addressType: 'permanent',
        confidence: 95,
        hierarchyPath: 'Address > Permanent',
      };
    }

    if (
      rawContext.includes('present address') ||
      rawContext.includes('mailing address') ||
      rawContext.includes('বর্তমান ঠিকানা') ||
      evidence.name.toLowerCase().includes('present') ||
      evidence.id.toLowerCase().includes('present') ||
      evidence.name.toLowerCase().startsWith('p_')
    ) {
      return {
        sectionCategory: 'present_address',
        addressType: 'present',
        confidence: 95,
        hierarchyPath: 'Address > Present',
      };
    }

    // 3. Job Experience Hierarchy
    if (
      rawContext.includes('job experiences') ||
      rawContext.includes('employment') ||
      rawContext.includes('service') ||
      rawContext.includes('অভিজ্ঞতা') ||
      rawContext.includes('চাকরি')
    ) {
      return {
        sectionCategory: 'experience',
        confidence: 90,
        hierarchyPath: 'Experience > Employment History',
      };
    }

    // 4. Special / Organization Choice
    if (
      rawContext.includes('organization choice') ||
      rawContext.includes('choice') ||
      rawContext.includes('preference') ||
      rawContext.includes('পছন্দক্রম')
    ) {
      return {
        sectionCategory: 'special',
        confidence: 90,
        hierarchyPath: 'Preferences > Organization Choice',
      };
    }

    // 5. Personal / Family Hierarchy Disambiguation
    const labelLower = evidence.label.toLowerCase();
    const nameLower = evidence.name.toLowerCase();

    if (labelLower.includes('father') || nameLower.includes('father') || labelLower.includes('পিতা')) {
      return {
        sectionCategory: 'father',
        personType: 'father',
        confidence: 95,
        hierarchyPath: 'Personal > Father',
      };
    }

    if (labelLower.includes('mother') || nameLower.includes('mother') || labelLower.includes('মাতা')) {
      return {
        sectionCategory: 'mother',
        personType: 'mother',
        confidence: 95,
        hierarchyPath: 'Personal > Mother',
      };
    }

    if (labelLower.includes('spouse') || nameLower.includes('spouse') || labelLower.includes('স্বামী') || labelLower.includes('স্ত্রী')) {
      return {
        sectionCategory: 'spouse',
        personType: 'spouse',
        confidence: 95,
        hierarchyPath: 'Personal > Spouse',
      };
    }

    if (
      rawContext.includes('basic information') ||
      rawContext.includes('personal') ||
      rawContext.includes('applicant') ||
      rawContext.includes('ব্যক্তিগত তথ্য')
    ) {
      return {
        sectionCategory: 'applicant',
        personType: 'applicant',
        confidence: 85,
        hierarchyPath: 'Personal > Applicant Info',
      };
    }

    return {
      sectionCategory: 'unknown',
      confidence: 30,
      hierarchyPath: 'Unknown',
    };
  }
}
