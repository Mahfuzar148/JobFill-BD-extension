// JobFill BD - Normalized Job Circular & Notification System Types
// Local-first, Asia/Dhaka timezone aware, zero fabricated deadlines.

import type { EmployerType, WorkMode, ExperienceLevel } from '../taxonomy/job-taxonomy';
export type { EmployerType, WorkMode, ExperienceLevel } from '../taxonomy/job-taxonomy';

export type JobCategory =
  | 'Government'
  | 'Private'
  | 'Bank'
  | 'NGO'
  | 'University'
  | 'Autonomous Organization'
  | 'Defence / Security'
  | 'Defence'
  | 'Education'
  | 'Teaching'
  | 'IT / Technology'
  | 'Healthcare'
  | 'Remote Jobs'
  | 'International Jobs'
  | 'Other';

export type EducationRequirement =
  | 'SSC'
  | 'HSC'
  | 'Diploma'
  | 'Bachelor'
  | 'Honours'
  | 'Masters'
  | 'PhD'
  | 'Any Qualification';

export type JobEmploymentType =
  | 'Full Time'
  | 'Part Time'
  | 'Contractual'
  | 'Internship'
  | 'Temporary';

export type JobLocation =
  | 'All Bangladesh'
  | 'Dhaka'
  | 'Rajshahi'
  | 'Chattogram'
  | 'Khulna'
  | 'Rangpur'
  | 'Barishal'
  | 'Sylhet'
  | 'Mymensingh'
  | 'Other';

export type SourceVerificationStatus =
  | 'official_verified'
  | 'official_partial'
  | 'discovery_only'
  | 'user_submitted'
  | 'unverified';

export type OfficialSourceVerificationStatus =
  | 'OFFICIAL_VERIFIED'
  | 'SECONDARY_SOURCE_ONLY'
  | 'PARTIALLY_VERIFIED'
  | 'CONFLICT_DETECTED'
  | 'UNVERIFIED';

export type GovernmentJobGrade =
  | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
  | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20;

export type GradeVerificationStatus =
  | 'OFFICIAL_MATCH'
  | 'TEXT_EXTRACTED_UNVERIFIED'
  | 'AMBIGUOUS'
  | 'NOT_SPECIFIED'
  | 'NOT_APPLICABLE';

export type JobGradeCategory =
  | 'All'
  | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10'
  | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20'
  | 'Non-Grade'
  | 'Contractual'
  | 'Not Specified'
  | 'Needs Verification'
  | 'Private Salary-Based';

export type JobCircularStatus = 'active' | 'closing_soon' | 'expired';

export type FieldVerificationState = 'verified' | 'partial' | 'unverified';

export interface JobFieldVerificationMap {
  title: FieldVerificationState;
  organization: FieldVerificationState;
  deadline: FieldVerificationState;
  vacancy: FieldVerificationState;
  salary: FieldVerificationState;
  qualification: FieldVerificationState;
  applicationUrl: FieldVerificationState;
  circularUrl: FieldVerificationState;
}

export interface JobOriginalValues {
  title?: string;
  titleBn?: string | null;
  organization?: string;
  organizationBn?: string | null;
  deadlineText?: string;
  publishedDateText?: string;
  applicationStartText?: string;
  location?: string;
}

export interface AlternateSourceLink {
  sourceId: string;
  sourceName: string;
  circularUrl?: string;
  applicationUrl?: string | null;
  organizationUrl?: string;
  sourceUrl?: string | null;
  verificationStatus: SourceVerificationStatus;
}

export interface NormalizedJobCircular {
  id: string;
  sourceId: string;
  sourceName: string;
  sourceJobId?: string | null;
  organizationId?: number;
  organizationShortName?: string;
  organization: string;
  organizationBn?: string | null;
  organizationLogo?: string;
  jobTitle: string;
  titleBn?: string | null;
  position: string;
  circularNumber?: string;
  category: JobCategory;
  taxonomyCategoryId?: string;
  taxonomyCategoryNameEn?: string;
  taxonomyCategoryNameBn?: string;
  taxonomyCategoryIds?: string[];
  primaryCategoryId?: string;
  secondaryCategoryIds?: string[];
  taxonomySubcategoryId?: string;
  taxonomySubcategoryNameEn?: string;
  taxonomySubcategoryNameBn?: string;
  industry?: string;
  employerType?: EmployerType;
  workMode?: WorkMode;
  experienceLevel?: ExperienceLevel;
  classificationConfidence?: number;
  classificationMethod?: 'RULE_BASED' | 'ORGANIZATION_MAPPING' | 'SOURCE_DEFAULT' | 'UNCLASSIFIED' | 'MULTI_LABEL';
  classificationEvidence?: string[];
  verificationState?: 'VERIFIED' | 'HIGH_CONFIDENCE_UNVERIFIED' | 'AMBIGUOUS' | 'UNCLASSIFIED' | 'NOT_APPLICABLE';
  isUnclassified?: boolean;
  employmentType: JobEmploymentType;
  vacancies?: number | null;
  salary?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  gradeNumber?: GovernmentJobGrade | null;
  gradeLabel?: string;
  gradeOriginalText?: string;
  gradeVerificationStatus?: GradeVerificationStatus;
  cadreStatus?: 'Cadre' | 'Non-Cadre' | 'Unspecified';
  gazettedStatus?: 'Gazetted' | 'Non-Gazetted' | 'Unspecified';
  qualification: EducationRequirement | string;
  minGpa?: number | null;
  minCgpa?: number | null;
  experience?: string;
  ageRequirement?: string;
  location: JobLocation | string;
  publishedAt: number | null;
  publishedDateText?: string;
  applicationStartAt: number | null;
  applicationStartText?: string;
  deadlineAt: number | null;
  deadlineText?: string;
  deadlineTimezone: 'Asia/Dhaka';
  timezone?: 'Asia/Dhaka' | 'UTC';
  deadlineVerified: boolean;
  deadlineNeedsRevalidation?: boolean;
  circularUrl?: string;
  applicationUrl: string | null;
  loginUrl?: string | null;
  organizationUrl?: string;
  sourceUrl?: string | null;
  description: string;
  requirements: string[];
  applicationFee?: string;
  applicationProcedure?: string;
  requiredDocuments?: string[];
  sourceVerification: SourceVerificationStatus;
  fieldVerification?: JobFieldVerificationMap;
  sourceLastCheckedAt: number;
  sourceLastVerifiedAt?: number | null;
  firstDiscoveredAt: number;
  lastUpdatedAt: number;
  status: JobCircularStatus;
  fingerprintHash?: string;
  alternateSources?: AlternateSourceLink[];
  originalValues?: JobOriginalValues;
  possibleDuplicateOfId?: string | null;
  duplicateConfidence?: number | null;
  governmentGroup?: string;
  isGovernmentJob?: boolean;
  noticeClassification?: string;
  subType?: string;
  relatedCanonicalJobId?: string;
  isManual?: boolean;
  notes?: string;
  secondarySourceUrl?: string | null;
  officialSourceUrl?: string | null;
  circularDocumentUrl?: string | null;
  circularImages?: string[];
  verificationStatus?: OfficialSourceVerificationStatus;
  lastVerifiedAt?: number | null;
  hasConflict?: boolean;
  conflictNotes?: string[];
  recruitmentType?: string;
  memorandumNumber?: string;
  applicationStartTime?: string;
  applicationDeadlineTime?: string;
  verificationHistory?: Array<{
    timestamp: number;
    status: SourceVerificationStatus;
    action: string;
    sourceUrl?: string | null;
    note?: string;
  }>;
}

export type DeadlineFilterOption =
  | 'all'
  | 'closing_soon'
  | 'more_than_7_days'
  | '3_to_7_days'
  | '1_to_2_days'
  | 'closing_today'
  | 'expired';

export type DashboardStatFilter =
  | 'total'
  | 'new_this_week'
  | 'closing_soon'
  | 'expired'
  | 'bookmarked'
  | 'in_progress';

export type JobSortOption =
  | 'latest_published'
  | 'deadline_soonest'
  | 'recently_expired'
  | 'organization_name'
  | 'recently_updated';

export type JobSourceFilterGroup =
  | 'All'
  | 'government_portals'
  | 'teletalk'
  | 'bdjobs'
  | 'private_company'
  | 'bank_recruitment'
  | 'ngo_ingo'
  | 'international_jobs'
  | 'bdgovtjob';

export interface JobSearchFilters {
  query: string;
  category: JobCategory | 'All';
  education: EducationRequirement | 'All';
  employmentType: JobEmploymentType | 'All';
  deadline: DeadlineFilterOption;
  location: JobLocation | 'All';
  sortBy: JobSortOption;
  bookmarkedOnly?: boolean;
  statFilter?: DashboardStatFilter;
  selectedGrades?: string[]; // e.g. ['9', '10', '11'] or ['Not Specified']
  minGpa?: number | null;
  minSalary?: number | null;
  maxSalary?: number | null;
  statusTab?: 'all' | 'active' | 'newly_discovered' | 'closing_soon' | 'expired' | 'visited' | 'bookmarked' | 'applied';
  taxonomyCategory?: string | 'All';
  taxonomySubcategory?: string | 'All';
  industry?: string | 'All';
  employerType?: EmployerType | 'All';
  workMode?: WorkMode | 'All';
  experienceLevel?: ExperienceLevel | 'All';
  searchMode?: 'all_categories' | 'smart_filter' | 'saved_jobs' | 'online_federated' | 'local_saved';
  includeUnclassified?: boolean;
  sourceGroup?: JobSourceFilterGroup;
  governmentGroup?: string;
  academicDiscipline?: string | 'All';
  academicSubject?: string | 'All';
  eligibilityStatus?: 'All' | 'Eligible' | 'Review' | 'Not Eligible';
  maxAgeLimit?: number | null;
  sourceVerificationLevel?: 'All' | 'Official' | 'Secondary';
}

export interface BookmarkRecord {
  profileId?: string;
  jobId: string;
  savedAt: number;
  note?: string;
}

export type ApplicationStatus =
  | 'Interested'
  | 'Bookmarked'
  | 'Saved'
  | 'Ready to Apply'
  | 'Visited'
  | 'Application Started'
  | 'Submission Pending Verification'
  | 'Applied'
  | 'Submission Failed'
  | 'Needs Manual Confirmation'
  | 'Cancelled'
  | 'Payment Pending'
  | 'Payment Completed'
  | 'Admit Card Available'
  | 'Exam Scheduled'
  | 'Result Published'
  | 'Selected'
  | 'Rejected'
  | 'Expired';

export type FeePaymentStatus = 'unpaid' | 'paid' | 'exempt' | 'expired';
export type AdmitCardStatus = 'Not Published' | 'Available' | 'Downloaded';

export interface ApplicationTrackerRecord {
  profileId?: string;
  jobId: string;
  applicationId?: string;
  jobTitle: string;
  organization: string;
  circularId?: string;
  applicationUrl?: string | null;
  circularUrl?: string;
  loginUrl?: string | null;
  organizationUrl?: string | null;
  loginUrlVerified?: boolean;
  loginUrlProvenance?: 'manual' | 'detected' | 'system';
  previousLoginUrl?: string | null;
  credentialId?: string | null;
  credentialLinkedAt?: number;
  deadlineAt: number | null;
  status: ApplicationStatus;
  applicationDate?: string;
  submissionAttemptedAt?: number;
  submissionConfirmedAt?: number;
  teletalkUserId?: string;
  applicationRefId?: string;
  applicantId?: string;
  userId?: string;
  transactionId?: string;
  applicationFeeAmount?: string;
  paymentDate?: string;
  paymentMethodNote?: string;
  feePaymentStatus?: FeePaymentStatus;
  feeDeadlineAt?: number | null;
  admitCardStatus?: AdmitCardStatus;
  examRoll?: string;
  examVenue?: string;
  notes?: string;
  examDate?: string;
  admitCardUrl?: string;
  resultSummary?: string;
  resultUrl?: string;
  createdAt: number;
  updatedAt: number;
  needsReview?: boolean;
  reviewReason?: string;
}

export interface JobVisitRecord {
  profileId?: string;
  visitId: string;
  jobId?: string | null;
  sourceId: string;
  organization: string;
  jobTitle: string;
  circularUrl: string;
  canonicalUrl: string;
  firstVisitedAt: number;
  lastVisitedAt: number;
  visitCount: number;
  verificationStatus: 'verified' | 'unverified' | 'internal';
  deadlineAt?: number | null;
  circularId?: string;
  applicationUrl?: string | null;
  subStatus?: string;
}

export interface VisitedTrackerItem {
  id: string; // jobId or visitId
  jobId?: string | null;
  visitId?: string | null;
  jobTitle: string;
  organization: string;
  circularId?: string;
  circularUrl?: string;
  applicationUrl?: string | null;
  loginUrl?: string | null;
  deadlineAt: number | null;
  firstVisitedAt: number;
  lastVisitedAt: number;
  visitCount: number;
  subStatus: ApplicationStatus | 'Visited' | 'Viewed';
  needsReview?: boolean;
  reviewReason?: string;
  verificationStatus: 'verified' | 'unverified' | 'internal';
  applicationRecord?: ApplicationTrackerRecord | null;
  visitRecord?: JobVisitRecord | null;
}

export type ReminderStatus =
  | 'scheduled_daily'
  | 'scheduled_urgent_2h'
  | 'final_countdown'
  | 'snoozed'
  | 'dismissed'
  | 'applied_stopped'
  | 'expired'
  | 'needs_revalidation'
  | 'unverified_deadline';

export interface ReminderScheduleRecord {
  jobId: string;
  deadlineAt: number | null;
  lastReminderAt: number | null;
  nextReminderAt: number | null;
  reminderCount: number;
  reminderStatus: ReminderStatus;
  snoozedUntil: number | null;
  dismissed: boolean;
  markedAsApplied: boolean;
  deadlineUpdatedAt?: number | null;
  sentMilestones?: number;
}

export type NotificationCategoryType =
  | 'new_job'
  | 'matching_job'
  | 'daily_digest'
  | 'deadline_reminder'
  | 'deadline_changed'
  | 'urgent_deadline'
  | 'expired_job'
  | 'exam_reminder'
  | 'admit_card_alert'
  | 'result_alert'
  | 'saved_job_update';

export interface JobNotificationRecord {
  profileId?: string;
  id: string;
  type: NotificationCategoryType;
  title: string;
  message: string;
  jobId?: string;
  jobTitle?: string;
  organization?: string;
  deadlineAt?: number | null;
  remainingText?: string;
  circularUrl?: string;
  applicationUrl?: string | null;
  isUrgent: boolean;
  isRead: boolean;
  createdAt: number;
}

export type ExperienceLevelPreference = 'Any' | 'Fresh Graduate' | '1-3 Years' | '3+ Years';

export type WorkModePreference = 'Any' | 'Remote' | 'On-Site';

export interface JobPreferences {
  dailyDigestEnabled: boolean;
  deadlineRemindersEnabled: boolean;
  examRemindersEnabled?: boolean;
  admitResultAlertsEnabled?: boolean;
  reminderLeadHours?: number[];
  customReminderHours?: number | null;
  notificationHour: number; // 0-23 Asia/Dhaka, default 9
  notificationMinute: number; // 0-59 Asia/Dhaka, default 0
  stopRemindersWhenApplied: boolean;
  preferredCategories: JobCategory[];
  preferredOrganizations?: string[];
  preferredEducation: EducationRequirement[];
  preferredLocations: JobLocation[];
  preferredEmploymentTypes: JobEmploymentType[];
  minimumSalary?: number;
  experienceLevel: ExperienceLevelPreference;
  workModePreference?: WorkModePreference;
  includeKeywords?: string[];
  excludeKeywords?: string[];
  enableRemotiveSource?: boolean;
  enableRemoteOkSource?: boolean;
  enableHimalayasSource?: boolean;
  enableArbeitnowSource?: boolean;
  reliefwebAppName?: string;
}

export const DEFAULT_JOB_PREFERENCES: JobPreferences = {
  dailyDigestEnabled: true,
  deadlineRemindersEnabled: true,
  examRemindersEnabled: true,
  admitResultAlertsEnabled: true,
  reminderLeadHours: [168, 48, 24],
  customReminderHours: null,
  notificationHour: 9,
  notificationMinute: 0,
  stopRemindersWhenApplied: true,
  preferredCategories: [],
  preferredOrganizations: [],
  preferredEducation: [],
  preferredLocations: [],
  preferredEmploymentTypes: [],
  minimumSalary: undefined,
  experienceLevel: 'Any',
  workModePreference: 'Any',
  includeKeywords: [],
  excludeKeywords: [],
  enableRemotiveSource: true,
  enableRemoteOkSource: true,
  enableHimalayasSource: true,
  enableArbeitnowSource: true,
  reliefwebAppName: '',
};

export interface SearchIndexEntry {
  jobId: string;
  searchableText: string;
  normalizedTokens: string[];
  category: string;
  updatedAt: number;
}

export interface SavedSearchRecord {
  id: string;
  label: string;
  query: string;
  category: JobCategory | 'All';
  location?: string;
  education?: string;
  createdAt: number;
}

export interface SyncHistoryRecord {
  id: string;
  syncedAt: number;
  totalRetrieved: number;
  newJobsCount: number;
  updatedJobsCount: number;
  duplicatesRemoved: number;
  sourceSummaries: Array<{
    sourceId: string;
    sourceName: string;
    status: string;
    retrieved: number;
    saved: number;
    error?: string;
  }>;
}

export interface GovtOrganizationRecord {
  organizationId: number;
  name: string;
  nameBn: string | null;
  shortName: string;
  shortCode?: string | null;
  logoUrl?: string;
  website?: string;
  openingCount: number;
  expiredCount: number;
  sourceId: 'teletalk';
  sourceUrl: string;
  lastUpdatedAt: number;
}

export interface SchedulerPersistentState {
  lastDailyCheckAt: number | null;
  lastSuccessfulSyncAt?: number | null;
  lastDailyDigestDateKey: string | null; // YYYY-MM-DD in Asia/Dhaka
  lastSchedulerRunAt: number | null;
  nextScheduledAlarmAt: number | null;
  lastAlarmTypeFired?: string;
  lastAlarmFiredAt?: number;
}
