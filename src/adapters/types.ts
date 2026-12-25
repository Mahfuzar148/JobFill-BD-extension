// JobFill BD - Site Adapter Interface
import type { FieldEvidence } from '../content/field-extractor';
import { UserProfile, FormScanReport, DocumentCategory } from '../types/profile';

export interface DocumentFieldMappingRule {
  canonicalKey: string; // e.g. 'profile.documents.photo' or 'profile.documents.signature'
  documentType: DocumentCategory;
  fieldNames: string[];
  fieldIds: string[];
  labelKeywords: string[];
  previewSelectors?: string[];
  errorSelectors?: string[];
}

export interface AdapterFieldRule {
  canonicalKey: string;
  fieldNames: string[];
  fieldIds: string[];
  labelKeywords: string[];
  sectionHint?: 'personal' | 'address_present' | 'address_permanent' | 'ssc' | 'hsc' | 'graduation' | 'masters' | 'experience' | 'choice';
  inputType?: 'text' | 'select' | 'radio' | 'checkbox' | 'textarea' | 'file';
}

export interface CascadingResolutionResult {
  addressResolved: boolean;
  educationResolved: boolean;
}

export interface SiteAdapter {
  id: string;
  name: string;
  description: string;
  matchesUrl(url: string): boolean;
  detectSite(document: Document): boolean;
  preProcessForm?(document: Document): void;
  customScan?(profile: UserProfile): FormScanReport | null;
  postFill?(document: Document, profile: UserProfile): void;
  fieldMappings?: AdapterFieldRule[];
  resolveFieldKey?(evidence: FieldEvidence): string | null;
  resolveFieldValue?(canonicalId: string, profile: UserProfile, evidence: FieldEvidence): string | undefined;
  transformProposedValue?(canonicalId: string, proposedValue: string, element: HTMLElement, evidence: FieldEvidence): string;
  resolveCascadingFields?(doc: Document, profile: UserProfile): Promise<CascadingResolutionResult>;
  documentMappings?: DocumentFieldMappingRule[];
}
