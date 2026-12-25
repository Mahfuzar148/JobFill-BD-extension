// JobFill BD - BPSC (Bangladesh Public Service Commission) Adapter
import { SiteAdapter } from './types';
import { UserProfile } from '../types/profile';

export const BPSCAdapter: SiteAdapter = {
  id: 'bpsc',
  name: 'BPSC (BCS Form-1 & Non-Cadre)',
  description: 'Specialized for bpsc.teletalk.com.bd and bpsc.gov.bd recruitment applications',

  matchesUrl(url: string): boolean {
    const u = url.toLowerCase();
    return u.includes('bpsc.teletalk.com.bd') || u.includes('bpsc.gov.bd');
  },

  detectSite(document: Document): boolean {
    const text = document.body?.textContent || '';
    return (
      text.includes('Bangladesh Public Service Commission') ||
      /\bBPSC\b/i.test(text) ||
      /\bBCS\s*(?:Examination|Cadre|Form)/i.test(text)
    );
  },

  preProcessForm(document: Document) {
    const collapsibles = document.querySelectorAll<HTMLElement>('.collapse:not(.show), .panel-collapse:not(.in)');
    collapsibles.forEach((el) => {
      el.classList.add('show', 'in');
    });
  },

  postFill(document: Document, profile: UserProfile) {
    // Fill special BCS measurements if requested
    if (profile.special.heightCm) {
      const hInput = document.querySelector<HTMLInputElement>('input[name*="height" i]');
      if (hInput && !hInput.value) {
        hInput.value = profile.special.heightCm;
        hInput.dispatchEvent(new Event('input', { bubbles: true }));
        hInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    if (profile.special.weightKg) {
      const wInput = document.querySelector<HTMLInputElement>('input[name*="weight" i]');
      if (wInput && !wInput.value) {
        wInput.value = profile.special.weightKg;
        wInput.dispatchEvent(new Event('input', { bubbles: true }));
        wInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  },

  documentMappings: [
    {
      canonicalKey: 'profile.documents.photo',
      documentType: 'photo',
      fieldNames: ['photo', 'photo_file', 'applicant_photo', 'pic'],
      fieldIds: ['photo', 'photo_file', 'applicant_photo', 'pic'],
      labelKeywords: ['Photo', 'Photograph', 'ছবি'],
      previewSelectors: ['#photo_preview', '#img_photo'],
      errorSelectors: ['#photo_error'],
    },
    {
      canonicalKey: 'profile.documents.signature',
      documentType: 'signature',
      fieldNames: ['signature', 'sign', 'sig', 'sign_file'],
      fieldIds: ['signature', 'sign', 'sig', 'sign_file'],
      labelKeywords: ['Signature', 'স্বাক্ষর'],
      previewSelectors: ['#sig_preview', '#signature_preview', '#img_sig'],
      errorSelectors: ['#sig_error', '#signature_error'],
    },
  ],
};
