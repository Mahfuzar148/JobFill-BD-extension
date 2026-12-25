import { useState } from 'react';
import { ArrowUpRight, Bell, BriefcaseBusiness } from 'lucide-react';
import type { CandidateAction, Recommendation } from '../../jobs/services/candidate-actions';
import type { DashboardTab } from './Sidebar';

type Props = {
  bn: boolean;
  actions: CandidateAction[];
  recommendations: Recommendation[];
  open: (tab: DashboardTab, job?: string) => void;
};

const panel = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:bg-slate-900 dark:border-slate-800';
const link = 'text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline';
const row = 'space-y-1.5 border-b border-slate-100 py-3 text-xs last:border-0 dark:border-slate-800';

export function CandidateJobs({ bn, actions, recommendations, open }: Props) {
  const [expanded, setExpanded] = useState(false);
  const labels = bn
    ? { application: 'আবেদন', fee: 'ফি জমা', exam: 'পরীক্ষা', event: 'ক্যালেন্ডার', admit: 'প্রবেশপত্র', result: 'ফলাফল' }
    : { application: 'Apply by', fee: 'Fee due', exam: 'Exam', event: 'Calendar', admit: 'Admit card', result: 'Result' };
  const format = (ms: number, dateOnly = false) => new Date(ms).toLocaleString(bn ? 'bn-BD' : 'en-GB',
    { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric', ...(dateOnly ? {} : { hour: '2-digit', minute: '2-digit' }) });
  return <div className="grid gap-4 lg:grid-cols-2">
    <section className={panel}>
      <h3 className="flex items-center gap-2 text-sm font-bold"><Bell size={17} className="text-amber-600"/>{bn ? 'সময় ও নোটিশ' : 'Deadlines & notices'}</h3>
      {!actions.length && <p className="my-4 text-xs text-slate-500 dark:text-slate-400">{bn ? 'ট্র্যাকারে আবেদন, ফি বা পরীক্ষার তারিখ যোগ করলে এখানে দেখাবে।' : 'Add deadlines or exam dates in the tracker to see them here.'}</p>}
      {(expanded ? actions : actions.slice(0, 3)).map(item => {
        const notice = item.kind === 'result' || item.kind === 'admit';
        return <div className={row} key={item.kind + item.id}>
          <p className="font-semibold text-amber-800 dark:text-amber-300">{labels[item.kind]} · {format(notice ? item.alertAt : item.when, item.kind === 'exam' || notice)}</p>
          <p className="break-words">{item.title}</p>
          {item.url && <a className={link} href={item.url} target="_blank" rel="noopener noreferrer">{bn ? 'অফিসিয়াল নোটিশ' : 'Official notice'} ↗</a>}
        </div>;
      })}
      <div className="mt-2 flex flex-wrap gap-4">
        {actions.length > 3 && <button type="button" aria-expanded={expanded} className={link} onClick={() => setExpanded(!expanded)}>{expanded ? (bn ? 'কম দেখুন' : 'Less') : (bn ? 'সব দেখুন' : 'Show all')}</button>}
        <button type="button" className={link} onClick={() => open('tracker')}>{bn ? 'আবেদন ট্র্যাকার' : 'Applications'}</button>
        <button type="button" className={link} onClick={() => open('calendar')}>{bn ? 'ক্যালেন্ডার' : 'Calendar'}</button>
      </div>
    </section>
    <section className={panel}>
      <h3 className="flex items-center gap-2 text-sm font-bold"><BriefcaseBusiness size={17} className="text-emerald-600" />{bn ? 'আপনার পড়াশোনার সঙ্গে মিলেছে' : 'Matches your education'}</h3>
      {!recommendations.length && <div className="mt-4 space-y-3 text-xs">
        <p>{bn ? 'বর্তমান বিজ্ঞপ্তিগুলো থেকে শিক্ষাগত যোগ্যতার মিল নিশ্চিত করা যায়নি।' : 'No education matches found in the available circulars.'}</p>
        <button type="button" className={link} onClick={() => open('circulars')}>{bn ? 'বিজ্ঞপ্তি দেখুন' : 'Browse circulars'}</button>
      </div>}
      {recommendations.map(({ job, matched, confirmed }) => <div className={row} key={job.id}>
        <button type="button" className="flex items-center gap-1 text-left font-bold hover:underline" onClick={() => open('circulars', job.id)}>{job.jobTitle}<ArrowUpRight size={13}/></button>
        <p>{job.organization}{job.deadlineVerified && job.deadlineAt ? ' · ' + format(job.deadlineAt) : ''}</p>
        <p className="text-slate-500 dark:text-slate-400">{matched.join(' · ')}{!confirmed && (bn ? ' · অন্য শর্ত যাচাই করুন' : ' · Review other criteria')}</p>
        <div className="flex gap-4">
          <button type="button" className={link} onClick={() => open('readiness', job.id)}>{bn ? 'আবেদন যাচাই' : 'Review application'}</button>
          <button type="button" className={link} onClick={() => open('cv_builder', job.id)}>{bn ? 'এই পদের সিভি' : 'Tailor CV'}</button>
        </div>
      </div>)}
    </section>
  </div>;
}
