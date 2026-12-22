import type { HigherEducation, SecondaryEducation } from '../types/profile';

export function educationResult(record: SecondaryEducation | HigherEducation) {
  const type = record.resultType?.trim();
  const value = String(record.gpa ?? '').trim();
  if (type === 'Appeared' || ('appearedStatus' in record && record.appearedStatus)) {
    return { state: 'pending', label: 'Appeared' } as const;
  }
  if (type && !/GPA/i.test(type)) return { state: 'recorded', label: type } as const;
  const scale = type?.match(/out of (\d+)/i)?.[1] || record.gpaScale || ('board' in record ? '5' : '4');
  if (!value) return { state: 'missing', label: '' } as const;
  if (!/^\d+(\.\d+)?$/.test(value) || Number(value) <= 0 || Number(value) > Number(scale)) {
    return { state: 'invalid', label: '' } as const;
  }
  return { state: 'recorded', label: value + ' / ' + Number(scale) } as const;
}
